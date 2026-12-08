const { promisify } = require("node:util");
const {
  randomBytes,
  randomInt,
  scrypt: scryptCallback,
  timingSafeEqual
} = require("node:crypto");
const { createSession, getSession, SigninError } = require("./signin");

const scrypt = promisify(scryptCallback);
const codeLifetimeMs = 10 * 60 * 1000;
const resendDelayMs = 60 * 1000;
const requestWindowMs = 60 * 60 * 1000;
const maxRequestsPerWindow = 5;
const maxCodeAttempts = 5;

class SchoolEmailVerificationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "SchoolEmailVerificationError";
    this.statusCode = statusCode;
  }
}

function isUniversityEmail(email, configuredDomains = process.env.UNIVERSITY_EMAIL_DOMAINS) {
  if (typeof email !== "string" || !email.includes("@")) {
    return false;
  }
  const domain = email.trim().toLowerCase().split("@").pop();
  if (domain.endsWith(".edu")) {
    return true;
  }

  const allowedDomains = typeof configuredDomains === "string"
    ? configuredDomains.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean)
    : [];
  return allowedDomains.includes(domain);
}

async function requireStudentSession(prisma, token) {
  const session = await getSession(prisma, token);
  if (!session) {
    throw new SigninError("Please sign in to verify your university email.", 401);
  }
  if (session.user.role !== "student") {
    throw new SigninError("Only students can verify a university email for course reviews.", 403);
  }
  return session;
}

async function requestSchoolEmailVerification(prisma, token, sendCode, now = new Date()) {
  const session = await requireStudentSession(prisma, token);
  const { user } = session;
  if (user.emailVerifiedAt) {
    throw new SchoolEmailVerificationError("Your university email is already verified.", 409);
  }
  if (!isUniversityEmail(user.email)) {
    throw new SchoolEmailVerificationError(
      "Use a university-issued .edu address. For other school domains, Sherpa must be configured to trust that domain.",
      403
    );
  }
  await issueSchoolEmailCode(prisma, user, sendCode, now, "verification");
  return { sent: true };
}

function normalizeSchoolEmail(email) {
  if (typeof email !== "string") {
    throw new SchoolEmailVerificationError("Enter a valid university email address.");
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (
    !normalizedEmail ||
    normalizedEmail.length > 254 ||
    !/^[^\s@]+@[^\s@]+$/.test(normalizedEmail)
  ) {
    throw new SchoolEmailVerificationError("Enter a valid university email address.");
  }
  return normalizedEmail;
}

async function issueSchoolEmailCode(prisma, user, sendCode, now, purpose) {
  if (typeof sendCode !== "function") {
    throw new SchoolEmailVerificationError("Email delivery is not configured.", 503);
  }

  const isSignIn = purpose === "sign-in";
  const codeType = isSignIn ? "sign-in code" : "verification code";
  const requestType = isSignIn ? "sign-in code emails" : "verification emails";
  const existing = await prisma.schoolEmailChallenge.findUnique({
    where: { userId: user.id }
  });
  const inWindow = existing &&
    now.getTime() - existing.requestWindowStartedAt.getTime() < requestWindowMs;
  if (existing && now.getTime() - existing.sentAt.getTime() < resendDelayMs) {
    throw new SchoolEmailVerificationError(
      `Wait a minute before requesting another ${codeType}.`,
      429
    );
  }
  const requestsInWindow = inWindow ? existing.requestsInWindow : 0;
  if (requestsInWindow >= maxRequestsPerWindow) {
    throw new SchoolEmailVerificationError(
      `Too many ${requestType} were requested. Try again in an hour.`,
      429
    );
  }

  const code = String(randomInt(100000, 1000000));
  const salt = randomBytes(16).toString("hex");
  const codeHash = (await scrypt(code, salt, 64)).toString("hex");
  const challenge = {
    codeHash,
    salt,
    expiresAt: new Date(now.getTime() + codeLifetimeMs),
    sentAt: now,
    attempts: 0,
    requestWindowStartedAt: inWindow ? existing.requestWindowStartedAt : now,
    requestsInWindow: requestsInWindow + 1
  };

  if (existing) {
    const updated = await prisma.schoolEmailChallenge.updateMany({
      where: {
        userId: user.id,
        codeHash: existing.codeHash,
        sentAt: existing.sentAt,
        requestsInWindow: existing.requestsInWindow
      },
      data: challenge
    });
    if (!updated.count) {
      throw new SchoolEmailVerificationError(
        `A ${codeType} was just requested. Wait a minute before trying again.`,
        429
      );
    }
  } else {
    try {
      await prisma.schoolEmailChallenge.create({
        data: { userId: user.id, ...challenge }
      });
    } catch (error) {
      if (error && error.code === "P2002") {
        throw new SchoolEmailVerificationError(
          `A ${codeType} was just requested. Wait a minute before trying again.`,
          429
        );
      }
      throw error;
    }
  }

  try {
    await sendCode({ email: user.email, firstName: user.firstName, code, purpose });
  } catch {
    await prisma.schoolEmailChallenge.deleteMany({
      where: { userId: user.id, codeHash }
    });
    throw new SchoolEmailVerificationError(
      `We could not send a ${codeType}. Check the email service configuration and try again.`,
      503
    );
  }
}

async function requestSchoolEmailSignInCode(prisma, email, sendCode, now = new Date()) {
  const normalizedEmail = normalizeSchoolEmail(email);
  if (!isUniversityEmail(normalizedEmail)) {
    throw new SchoolEmailVerificationError(
      "Use a university-issued .edu address. For other school domains, Sherpa must be configured to trust that domain.",
      403
    );
  }
  if (typeof sendCode !== "function") {
    throw new SchoolEmailVerificationError("Email delivery is not configured.", 503);
  }

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, email: true, firstName: true, role: true }
  });
  if (user && user.role === "student") {
    await issueSchoolEmailCode(prisma, user, sendCode, now, "sign-in");
  }
  return { sent: true };
}

async function verifySchoolEmailCode(prisma, token, input, now = new Date()) {
  const session = await requireStudentSession(prisma, token);
  const { user } = session;
  if (user.emailVerifiedAt) {
    return { verified: true };
  }
  const challenge = await prisma.schoolEmailChallenge.findUnique({
    where: { userId: user.id }
  });
  if (!challenge || challenge.expiresAt <= now) {
    throw new SchoolEmailVerificationError(
      "That verification code expired. Request a new one.",
      410
    );
  }
  if (challenge.attempts >= maxCodeAttempts) {
    throw new SchoolEmailVerificationError(
      "Too many incorrect codes. Request a new verification code.",
      429
    );
  }

  const code = input && typeof input.code === "string" ? input.code.trim() : "";
  const validFormat = /^\d{6}$/.test(code);
  const candidate = await scrypt(validFormat ? code : "invalid-code", challenge.salt, 64);
  const expected = Buffer.from(challenge.codeHash, "hex");
  const matches = validFormat &&
    expected.length === candidate.length &&
    timingSafeEqual(expected, candidate);

  if (!matches) {
    const updated = await prisma.schoolEmailChallenge.updateMany({
      where: {
        userId: user.id,
        codeHash: challenge.codeHash,
        expiresAt: { gt: now },
        attempts: { lt: maxCodeAttempts }
      },
      data: { attempts: { increment: 1 } }
    });
    if (!updated.count) {
      throw new SchoolEmailVerificationError(
        "Too many incorrect codes. Request a new verification code.",
        429
      );
    }
    throw new SchoolEmailVerificationError("That verification code is incorrect.");
  }

  await prisma.$transaction(async (transaction) => {
    const consumed = await transaction.schoolEmailChallenge.updateMany({
      where: {
        userId: user.id,
        codeHash: challenge.codeHash,
        expiresAt: { gt: now },
        attempts: { lt: maxCodeAttempts }
      },
      data: { attempts: maxCodeAttempts }
    });
    if (!consumed.count) {
      throw new SchoolEmailVerificationError(
        "That verification code has expired or was already used.",
        409
      );
    }
    await transaction.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: now }
    });
    await transaction.schoolEmailChallenge.delete({ where: { userId: user.id } });
  });
  return { verified: true };
}

async function verifySchoolEmailSignInCode(prisma, input, now = new Date()) {
  const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  const code = typeof input?.code === "string" ? input.code.trim() : "";
  const validEmail = email.length <= 254 &&
    /^[^\s@]+@[^\s@]+$/.test(email) &&
    isUniversityEmail(email);
  const user = validEmail
    ? await prisma.user.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          emailVerifiedAt: true
        }
      })
    : null;
  const eligibleUser = user?.role === "student" ? user : null;
  const challenge = eligibleUser
    ? await prisma.schoolEmailChallenge.findUnique({
        where: { userId: eligibleUser.id }
      })
    : null;

  if (!eligibleUser || !challenge) {
    await scrypt(code || "invalid-code", randomBytes(16).toString("hex"), 64);
    throw new SchoolEmailVerificationError(
      "The email or sign-in code is incorrect or expired.",
      401
    );
  }
  if (challenge.expiresAt <= now) {
    await scrypt(code || "invalid-code", challenge.salt, 64);
    throw new SchoolEmailVerificationError(
      "The email or sign-in code is incorrect or expired.",
      401
    );
  }
  if (challenge.attempts >= maxCodeAttempts) {
    throw new SchoolEmailVerificationError(
      "Too many incorrect codes. Request a new sign-in code.",
      429
    );
  }

  const validFormat = /^\d{6}$/.test(code);
  const candidate = await scrypt(validFormat ? code : "invalid-code", challenge.salt, 64);
  const expected = Buffer.from(challenge.codeHash, "hex");
  const matches = validFormat &&
    expected.length === candidate.length &&
    timingSafeEqual(expected, candidate);

  if (!matches) {
    await prisma.schoolEmailChallenge.updateMany({
      where: {
        userId: eligibleUser.id,
        codeHash: challenge.codeHash,
        expiresAt: { gt: now },
        attempts: { lt: maxCodeAttempts }
      },
      data: { attempts: { increment: 1 } }
    });
    throw new SchoolEmailVerificationError(
      "The email or sign-in code is incorrect or expired.",
      401
    );
  }

  let token;
  await prisma.$transaction(async (transaction) => {
    const currentUser = await transaction.user.findUnique({
      where: { id: eligibleUser.id },
      select: { id: true, email: true, role: true, emailVerifiedAt: true }
    });
    if (
      !currentUser ||
      currentUser.role !== "student" ||
      currentUser.email.toLowerCase() !== email
    ) {
      throw new SchoolEmailVerificationError(
        "The email or sign-in code is incorrect or expired.",
        401
      );
    }
    const consumed = await transaction.schoolEmailChallenge.updateMany({
      where: {
        userId: eligibleUser.id,
        codeHash: challenge.codeHash,
        expiresAt: { gt: now },
        attempts: { lt: maxCodeAttempts }
      },
      data: { attempts: maxCodeAttempts }
    });
    if (!consumed.count) {
      throw new SchoolEmailVerificationError(
        "The email or sign-in code is incorrect or expired.",
        401
      );
    }
    if (!currentUser.emailVerifiedAt) {
      await transaction.user.update({
        where: { id: eligibleUser.id },
        data: { emailVerifiedAt: now }
      });
    }
    await transaction.schoolEmailChallenge.delete({
      where: { userId: eligibleUser.id }
    });
    token = await createSession(transaction, eligibleUser.id, now);
  });
  return { token };
}

module.exports = {
  SchoolEmailVerificationError,
  isUniversityEmail,
  requestSchoolEmailVerification,
  requestSchoolEmailSignInCode,
  verifySchoolEmailCode,
  verifySchoolEmailSignInCode
};
