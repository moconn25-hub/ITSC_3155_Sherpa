const { createCipheriv, createDecipheriv, randomBytes } = require("node:crypto");
const { getSession, SigninError } = require("../auth/signin");
const { findInstitutionForUser } = require("./catalog");

const maxEvidenceBytes = 5 * 1024 * 1024;
const allowedDecisions = ["APPROVED", "REJECTED"];

class CourseVerificationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "CourseVerificationError";
    this.statusCode = statusCode;
  }
}

function isCourseVerificationAdmin(email, configuredEmails = process.env.COURSE_REVIEW_ADMIN_EMAILS) {
  if (typeof email !== "string" || typeof configuredEmails !== "string") {
    return false;
  }
  const allowedEmails = configuredEmails
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return allowedEmails.includes(email.toLowerCase());
}

function getEncryptionKey(value = process.env.COURSE_PROOF_ENCRYPTION_KEY) {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/i.test(value)) {
    throw new CourseVerificationError(
      "Course-proof encryption is not configured. Set COURSE_PROOF_ENCRYPTION_KEY to a 32-byte hexadecimal key.",
      503
    );
  }
  return Buffer.from(value, "hex");
}

function encryptEvidence(buffer, configuredKey) {
  const key = getEncryptionKey(configuredKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const evidence = Buffer.concat([cipher.update(buffer), cipher.final()]);
  return {
    evidence,
    evidenceIv: iv.toString("hex"),
    evidenceAuthTag: cipher.getAuthTag().toString("hex")
  };
}

function decryptEvidence(record, configuredKey) {
  if (!record.evidence || !record.evidenceIv || !record.evidenceAuthTag) {
    throw new CourseVerificationError("The course-completion document is no longer available.", 404);
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(configuredKey),
    Buffer.from(record.evidenceIv, "hex")
  );
  decipher.setAuthTag(Buffer.from(record.evidenceAuthTag, "hex"));
  return Buffer.concat([decipher.update(record.evidence), decipher.final()]);
}

function normalizeEvidence(input) {
  if (
    !input ||
    typeof input !== "object" ||
    input.mimeType !== "application/pdf" ||
    typeof input.data !== "string" ||
    !input.data ||
    input.data.length > Math.ceil(maxEvidenceBytes * 4 / 3) + 8 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.data)
  ) {
    throw new CourseVerificationError("Upload a PDF transcript or course-completion document under 5 MB.");
  }
  const evidence = Buffer.from(input.data, "base64");
  if (
    !evidence.length ||
    evidence.length > maxEvidenceBytes ||
    evidence.subarray(0, 5).toString("ascii") !== "%PDF-" ||
    !evidence.subarray(Math.max(0, evidence.length - 1024)).includes(Buffer.from("%%EOF"))
  ) {
    throw new CourseVerificationError("The uploaded file is not a valid PDF under 5 MB.");
  }
  return evidence;
}

async function requireStudentSession(prisma, token) {
  const session = await getSession(prisma, token);
  if (!session) {
    throw new SigninError("Please sign in to verify course completion.", 401);
  }
  if (session.user.role !== "student") {
    throw new SigninError("Only students can submit course-completion proof.", 403);
  }
  if (!session.user.emailVerifiedAt) {
    throw new SigninError("Verify your university email before submitting course proof.", 403);
  }
  return session;
}

async function requireVerificationAdmin(prisma, token, configuredEmails) {
  const session = await getSession(prisma, token);
  if (!session) {
    throw new SigninError("Please sign in to review course-completion proof.", 401);
  }
  if (!isCourseVerificationAdmin(session.user.email, configuredEmails)) {
    throw new SigninError("You are not authorized to review course-completion proof.", 403);
  }
  return session;
}

async function submitCourseCompletionProof(
  prisma,
  token,
  courseId,
  input,
  configuredKey
) {
  const session = await requireStudentSession(prisma, token);
  if (typeof courseId !== "string" || !courseId.trim() || courseId.length > 128) {
    throw new CourseVerificationError("This course could not be found.", 404);
  }
  const evidence = normalizeEvidence(input);
  const institution = await findInstitutionForUser(prisma, session.user);
  if (!institution) {
    throw new CourseVerificationError(
      "A course catalog is not configured for your school email.",
      403
    );
  }
  const course = await prisma.course.findFirst({
    where: { id: courseId.trim(), institutionId: institution.id },
    select: { id: true }
  });
  if (!course) {
    throw new CourseVerificationError("This course could not be found.", 404);
  }
  const encrypted = encryptEvidence(evidence, configuredKey);

  try {
    return await prisma.$transaction(async (transaction) => {
      const where = {
        courseId_userId: { courseId: course.id, userId: session.user.id }
      };
      const existing = await transaction.courseCompletionVerification.findUnique({
        where,
        select: { id: true, status: true }
      });
      if (existing && existing.status !== "REJECTED") {
        throw new CourseVerificationError(
          existing.status === "APPROVED"
            ? "Course completion is already approved."
            : "Your course-completion proof is awaiting review.",
          409
        );
      }

      const data = {
        status: "PENDING",
        ...encrypted,
        evidenceMimeType: "application/pdf",
        reviewerId: null,
        reviewedAt: null
      };
      if (existing) {
        const updated = await transaction.courseCompletionVerification.updateMany({
          where: { id: existing.id, status: "REJECTED" },
          data
        });
        if (!updated.count) {
          throw new CourseVerificationError(
            "The verification status changed. Refresh and try again.",
            409
          );
        }
        return { status: "PENDING" };
      }

      await transaction.courseCompletionVerification.create({
        data: { courseId: course.id, userId: session.user.id, ...data }
      });
      return { status: "PENDING" };
    });
  } catch (error) {
    if (error && error.code === "P2002") {
      throw new CourseVerificationError(
        "A course-completion proof was submitted at the same time. Refresh the course and try again.",
        409
      );
    }
    throw error;
  }
}

async function listPendingCourseVerifications(prisma, token, configuredEmails) {
  const admin = await requireVerificationAdmin(prisma, token, configuredEmails);
  return prisma.courseCompletionVerification.findMany({
    where: { status: "PENDING", userId: { not: admin.user.id } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      createdAt: true,
      course: { select: { code: true, title: true } },
      student: { select: { email: true, firstName: true, lastName: true } }
    }
  });
}

async function getPendingCourseVerificationEvidence(
  prisma,
  token,
  verificationId,
  configuredEmails,
  configuredKey
) {
  const admin = await requireVerificationAdmin(prisma, token, configuredEmails);
  if (typeof verificationId !== "string" || !verificationId.trim()) {
    throw new CourseVerificationError("The proof request could not be found.", 404);
  }
  const record = await prisma.courseCompletionVerification.findUnique({
    where: { id: verificationId },
    select: {
      status: true,
      userId: true,
      evidence: true,
      evidenceIv: true,
      evidenceAuthTag: true
    }
  });
  if (!record || record.status !== "PENDING") {
    throw new CourseVerificationError("The proof request is no longer pending.", 404);
  }
  if (record.userId === admin.user.id) {
    throw new SigninError("You cannot review your own course-completion proof.", 403);
  }
  return decryptEvidence(record, configuredKey);
}

async function decideCourseCompletionVerification(
  prisma,
  token,
  verificationId,
  decision,
  configuredEmails
) {
  const reviewer = await requireVerificationAdmin(prisma, token, configuredEmails);
  if (!allowedDecisions.includes(decision)) {
    throw new CourseVerificationError("Choose approve or reject for this proof.");
  }
  if (typeof verificationId !== "string" || !verificationId.trim()) {
    throw new CourseVerificationError("The proof request could not be found.", 404);
  }
  const pending = await prisma.courseCompletionVerification.findUnique({
    where: { id: verificationId },
    select: { userId: true, status: true }
  });
  if (!pending || pending.status !== "PENDING") {
    throw new CourseVerificationError("The proof request is no longer pending.", 404);
  }
  if (pending.userId === reviewer.user.id) {
    throw new SigninError("You cannot approve or reject your own course-completion proof.", 403);
  }
  const result = await prisma.courseCompletionVerification.updateMany({
    where: { id: verificationId, status: "PENDING" },
    data: {
      status: decision,
      reviewerId: reviewer.user.id,
      reviewedAt: new Date(),
      evidence: null,
      evidenceIv: null,
      evidenceAuthTag: null
    }
  });
  if (!result.count) {
    throw new CourseVerificationError("The proof request is no longer pending.", 404);
  }
  return { status: decision };
}

module.exports = {
  CourseVerificationError,
  decideCourseCompletionVerification,
  getPendingCourseVerificationEvidence,
  isCourseVerificationAdmin,
  listPendingCourseVerifications,
  normalizeEvidence,
  submitCourseCompletionProof
};
