import { describe, expect, it, vi } from "vitest";
import verificationModule from "./verification.js";

const {
  CourseVerificationError,
  decideCourseCompletionVerification,
  getPendingCourseVerificationEvidence,
  isCourseVerificationAdmin,
  listPendingCourseVerifications,
  normalizeEvidence,
  submitCourseCompletionProof
} = verificationModule;

const token = "cd".repeat(32);
const encryptionKey = "a4".repeat(32);
const pdf = Buffer.from("%PDF-1.4\nCourse completion proof\n%%EOF");
const input = { mimeType: "application/pdf", data: pdf.toString("base64") };

function createPrisma(user = {
  id: "student-id",
  email: "student@charlotte.edu",
  emailVerifiedAt: new Date("2026-01-01T00:00:00Z"),
  role: "student"
}) {
  const transaction = {
    courseCompletionVerification: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 })
    }
  };
  return {
    authSession: {
      findUnique: vi.fn().mockResolvedValue({
        id: "session-id",
        expiresAt: new Date("2099-01-01T00:00:00Z"),
        user
      })
    },
    institution: {
      findUnique: vi.fn().mockResolvedValue({ id: "unc-charlotte" })
    },
    course: {
      findFirst: vi.fn().mockResolvedValue({ id: "course-id" })
    },
    courseCompletionVerification: {
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn().mockResolvedValue({ count: 1 })
    },
    $transaction: vi.fn(async (callback) => callback(transaction)),
    transaction
  };
}

describe("course-completion proof verification", () => {
  it("accepts only bounded PDF evidence", () => {
    expect(normalizeEvidence(input)).toEqual(pdf);
    expect(() => normalizeEvidence({ mimeType: "image/png", data: input.data }))
      .toThrow(CourseVerificationError);
    expect(() => normalizeEvidence({
      mimeType: "application/pdf",
      data: Buffer.from("not a PDF").toString("base64")
    })).toThrow(CourseVerificationError);
  });

  it("stores proof encrypted and allows review only to configured admins", async () => {
    const prisma = createPrisma();
    await expect(submitCourseCompletionProof(
      prisma,
      token,
      "course-id",
      input,
      encryptionKey
    )).resolves.toEqual({ status: "PENDING" });
    expect(prisma.course.findFirst).toHaveBeenCalledWith({
      where: { id: "course-id", institutionId: "unc-charlotte" },
      select: { id: true }
    });

    const stored = prisma.transaction.courseCompletionVerification.create.mock.calls[0][0].data;
    expect(stored.evidence).not.toEqual(pdf);
    expect(stored.evidenceIv).toMatch(/^[0-9a-f]{24}$/);
    expect(stored.evidenceAuthTag).toMatch(/^[0-9a-f]{32}$/);

    const adminPrisma = createPrisma({
      id: "admin-id",
      email: "reviewer@university.edu",
      role: "teacher"
    });
    expect(isCourseVerificationAdmin("REVIEWER@university.edu", "reviewer@university.edu"))
      .toBe(true);
    expect(isCourseVerificationAdmin("student@university.edu", "reviewer@university.edu"))
      .toBe(false);
    await expect(listPendingCourseVerifications(
      adminPrisma,
      token,
      "reviewer@university.edu"
    )).resolves.toEqual([]);

    adminPrisma.courseCompletionVerification.findUnique.mockResolvedValue({
      status: "PENDING",
      evidence: stored.evidence,
      evidenceIv: stored.evidenceIv,
      evidenceAuthTag: stored.evidenceAuthTag
    });
    await expect(getPendingCourseVerificationEvidence(
      adminPrisma,
      token,
      "verification-id",
      "reviewer@university.edu",
      encryptionKey
    )).resolves.toEqual(pdf);
  });

  it("rejects unverified student uploads and denies review access to non-admins", async () => {
    const unverifiedPrisma = createPrisma({
      id: "student-id",
      email: "student@charlotte.edu",
      emailVerifiedAt: null,
      role: "student"
    });
    await expect(submitCourseCompletionProof(
      unverifiedPrisma,
      token,
      "course-id",
      input,
      encryptionKey
    )).rejects.toMatchObject({ statusCode: 403 });
    expect(unverifiedPrisma.course.findFirst).not.toHaveBeenCalled();

    const studentPrisma = createPrisma();
    await expect(listPendingCourseVerifications(
      studentPrisma,
      token,
      "reviewer@university.edu"
    )).rejects.toMatchObject({ statusCode: 403 });
    expect(studentPrisma.courseCompletionVerification.findMany).not.toHaveBeenCalled();
  });

  it("rejects proof uploads for a different school's course", async () => {
    const prisma = createPrisma();
    prisma.course.findFirst.mockResolvedValue(null);

    await expect(submitCourseCompletionProof(
      prisma,
      token,
      "foreign-course-id",
      input,
      encryptionKey
    )).rejects.toMatchObject({ statusCode: 404 });
    expect(prisma.transaction.courseCompletionVerification.create).not.toHaveBeenCalled();
  });

  it("deletes encrypted evidence when an admin decides a request", async () => {
    const prisma = createPrisma({
      id: "admin-id",
      email: "reviewer@university.edu",
      role: "teacher"
    });
    prisma.courseCompletionVerification.findUnique.mockResolvedValue({
      userId: "student-id",
      status: "PENDING"
    });
    await expect(decideCourseCompletionVerification(
      prisma,
      token,
      "verification-id",
      "APPROVED",
      "reviewer@university.edu"
    )).resolves.toEqual({ status: "APPROVED" });
    expect(prisma.courseCompletionVerification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "verification-id", status: "PENDING" },
        data: expect.objectContaining({
          status: "APPROVED",
          reviewerId: "admin-id",
          evidence: null,
          evidenceIv: null,
          evidenceAuthTag: null
        })
      })
    );
  });

  it("prevents an admin from reviewing their own proof", async () => {
    const prisma = createPrisma({
      id: "admin-id",
      email: "reviewer@university.edu",
      role: "student"
    });
    prisma.courseCompletionVerification.findUnique.mockResolvedValue({
      userId: "admin-id",
      status: "PENDING"
    });
    await expect(decideCourseCompletionVerification(
      prisma,
      token,
      "verification-id",
      "APPROVED",
      "reviewer@university.edu"
    )).rejects.toMatchObject({ statusCode: 403 });
    expect(prisma.courseCompletionVerification.updateMany).not.toHaveBeenCalled();
  });
});
