import { describe, expect, it, vi } from "vitest";
import verificationModule from "./school-email-verification.js";

const {
  isUniversityEmail,
  requestSchoolEmailSignInCode,
  requestSchoolEmailVerification,
  verifySchoolEmailCode,
  verifySchoolEmailSignInCode
} = verificationModule;

const token = "ab".repeat(32);
const now = new Date("2026-12-07T18:00:00Z");

function createPrisma(email = "student@university.edu") {
  let challenge = null;
  const prisma = {
    authSession: {
      findUnique: vi.fn().mockResolvedValue({
        id: "session-id",
        expiresAt: new Date("2099-01-01T00:00:00Z"),
        user: {
          id: "student-id",
          email,
          emailVerifiedAt: null,
          firstName: "Sam",
          role: "student"
        }
      })
    },
    schoolEmailChallenge: {
      findUnique: vi.fn(async () => challenge),
      create: vi.fn(async ({ data }) => {
        challenge = data;
        return challenge;
      }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      delete: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 })
    },
    user: {
      update: vi.fn().mockResolvedValue({})
    },
    $transaction: vi.fn(async (callback) => callback(prisma))
  };
  return prisma;
}

function createSignInPrisma(user = {
  id: "student-id",
  email: "student@university.edu",
  firstName: "Sam",
  lastName: "Student",
  role: "student",
  emailVerifiedAt: null
}) {
  let challenge = null;
  const prisma = {
    user: {
      findUnique: vi.fn().mockImplementation(async ({ where }) => (
        where.id || where.email === user.email ? user : null
      )),
      update: vi.fn().mockResolvedValue({})
    },
    authSession: {
      create: vi.fn().mockResolvedValue({ id: "session-id" })
    },
    schoolEmailChallenge: {
      findUnique: vi.fn(async () => challenge),
      create: vi.fn(async ({ data }) => {
        challenge = data;
        return challenge;
      }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      delete: vi.fn(async () => {
        challenge = null;
        return {};
      })
    },
    $transaction: vi.fn(async (callback) => callback(prisma))
  };
  return prisma;
}

describe("university email verification", () => {
  it("accepts .edu and explicitly configured university domains only", () => {
    expect(isUniversityEmail("student@school.edu")).toBe(true);
    expect(isUniversityEmail("student@school.ac.uk", "school.ac.uk,other.edu"))
      .toBe(true);
    expect(isUniversityEmail("student@school.ac.uk")).toBe(false);
    expect(isUniversityEmail("student@fake.edu.example")).toBe(false);
  });

  it("sends a short-lived code and verifies it once", async () => {
    const prisma = createPrisma();
    let sentCode;
    await expect(requestSchoolEmailVerification(
      prisma,
      token,
      async ({ code }) => { sentCode = code; },
      now
    )).resolves.toEqual({ sent: true });

    expect(sentCode).toMatch(/^\d{6}$/);
    const challenge = prisma.schoolEmailChallenge.create.mock.calls[0][0].data;
    prisma.schoolEmailChallenge.findUnique.mockResolvedValue(challenge);

    await expect(verifySchoolEmailCode(prisma, token, { code: sentCode }, now))
      .resolves.toEqual({ verified: true });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "student-id" },
      data: { emailVerifiedAt: now }
    });
    expect(prisma.schoolEmailChallenge.delete).toHaveBeenCalledWith({
      where: { userId: "student-id" }
    });
  });

  it("rejects incorrect sign-in codes and records an attempt", async () => {
    const prisma = createSignInPrisma();
    let sentCode;
    await requestSchoolEmailSignInCode(
      prisma,
      "student@university.edu",
      async ({ code }) => { sentCode = code; },
      now
    );

    await expect(verifySchoolEmailSignInCode(
      prisma,
      {
        email: "student@university.edu",
        code: sentCode === "000000" ? "000001" : "000000"
      },
      now
    )).rejects.toMatchObject({ statusCode: 401 });
    expect(prisma.schoolEmailChallenge.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { attempts: { increment: 1 } }
    }));
    expect(prisma.authSession.create).not.toHaveBeenCalled();
  });

  it("rejects personal email addresses and rate-limits resend attempts", async () => {
    const personalEmailPrisma = createPrisma("student@gmail.com");
    const sendCode = vi.fn();
    await expect(requestSchoolEmailVerification(
      personalEmailPrisma,
      token,
      sendCode,
      now
    )).rejects.toMatchObject({ statusCode: 403 });
    expect(sendCode).not.toHaveBeenCalled();

    const rateLimitedPrisma = createPrisma();
    rateLimitedPrisma.schoolEmailChallenge.findUnique.mockResolvedValue({
      sentAt: new Date(now.getTime() - 10_000),
      requestWindowStartedAt: now,
      requestsInWindow: 1
    });
    await expect(requestSchoolEmailVerification(
      rateLimitedPrisma,
      token,
      sendCode,
      now
    )).rejects.toMatchObject({ statusCode: 429 });
  });

  it("does not accept an incorrect verification code", async () => {
    const prisma = createPrisma();
    let sentCode;
    await requestSchoolEmailVerification(
      prisma,
      token,
      async ({ code }) => { sentCode = code; },
      now
    );
    const challenge = prisma.schoolEmailChallenge.create.mock.calls[0][0].data;
    prisma.schoolEmailChallenge.findUnique.mockResolvedValue(challenge);

    await expect(verifySchoolEmailCode(
      prisma,
      token,
      { code: sentCode === "000000" ? "000001" : "000000" },
      now
    )).rejects.toMatchObject({ statusCode: 400 });
    expect(prisma.schoolEmailChallenge.updateMany).toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("sends a sign-in code to an existing student and creates a session after verification", async () => {
    const prisma = createSignInPrisma();
    let sentCode;
    const sendCode = vi.fn(async ({ code, purpose }) => {
      sentCode = code;
      expect(purpose).toBe("sign-in");
    });

    await expect(requestSchoolEmailSignInCode(
      prisma,
      "STUDENT@UNIVERSITY.EDU",
      sendCode,
      now
    )).resolves.toEqual({ sent: true });
    expect(sendCode).toHaveBeenCalledWith(expect.objectContaining({
      email: "student@university.edu",
      firstName: "Sam"
    }));

    await expect(verifySchoolEmailSignInCode(
      prisma,
      { email: "student@university.edu", code: sentCode },
      now
    )).resolves.toMatchObject({ token: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "student-id" },
      data: { emailVerifiedAt: now }
    });
    expect(prisma.authSession.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: "student-id" })
    });
    expect(prisma.schoolEmailChallenge.delete).toHaveBeenCalledWith({
      where: { userId: "student-id" }
    });
    await expect(verifySchoolEmailSignInCode(
      prisma,
      { email: "student@university.edu", code: sentCode },
      now
    )).rejects.toMatchObject({ statusCode: 401 });
    expect(prisma.authSession.create).toHaveBeenCalledTimes(1);
  });

  it("does not reveal whether a university email has an existing student account", async () => {
    const prisma = createSignInPrisma();
    prisma.user.findUnique.mockResolvedValue(null);
    const sendCode = vi.fn();

    await expect(requestSchoolEmailSignInCode(
      prisma,
      "unknown@university.edu",
      sendCode,
      now
    )).resolves.toEqual({ sent: true });
    expect(sendCode).not.toHaveBeenCalled();
    await expect(verifySchoolEmailSignInCode(
      prisma,
      { email: "unknown@university.edu", code: "123456" },
      now
    )).rejects.toMatchObject({ statusCode: 401 });
    expect(prisma.authSession.create).not.toHaveBeenCalled();
  });

  it("does not permit a non-student to use school-email sign-in", async () => {
    const prisma = createSignInPrisma({
      id: "teacher-id",
      email: "teacher@university.edu",
      firstName: "Taylor",
      lastName: "Teacher",
      role: "teacher",
      emailVerifiedAt: null
    });
    const sendCode = vi.fn();

    await expect(requestSchoolEmailSignInCode(
      prisma,
      "teacher@university.edu",
      sendCode,
      now
    )).resolves.toEqual({ sent: true });
    expect(sendCode).not.toHaveBeenCalled();
  });
});
