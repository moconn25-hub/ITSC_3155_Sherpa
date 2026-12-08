const { promisify } = require("node:util");
const { randomBytes, scrypt: scryptCallback } = require("node:crypto");
const { generateStudentRoadmap } = require("../roadmap/generate");
const { createSession } = require("./signin");
const { isUniversityEmail } = require("./school-email-verification");

const scrypt = promisify(scryptCallback);

const studentSkills = [
  "Python",
  "Algorithms",
  "Data Structures",
  "Object-Oriented Programming",
  "Computer Systems",
  "Databases"
];
const yearClassifications = ["Freshman", "Sophomore", "Junior", "Senior", "Graduate", "Doctoral"];

class SignupValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "SignupValidationError";
    this.statusCode = 400;
  }
}

class DuplicateEmailError extends Error {
  constructor() {
    super("An account with this email already exists.");
    this.name = "DuplicateEmailError";
    this.statusCode = 409;
  }
}

function requiredText(value, label, maxLength) {
  if (typeof value !== "string") {
    throw new SignupValidationError(`${label} is required.`);
  }
  const text = value.trim();
  if (!text || text.length > maxLength) {
    throw new SignupValidationError(`${label} must be between 1 and ${maxLength} characters.`);
  }
  return text;
}

function normalizeSignup(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new SignupValidationError("Submit valid sign-up details.");
  }

  const firstName = requiredText(input.firstName, "First name", 80);
  const lastName = requiredText(input.lastName, "Last name", 80);
  const email = requiredText(input.email, "Email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new SignupValidationError("Enter a valid email address.");
  }

  if (typeof input.password !== "string" || input.password.length < 12 || input.password.length > 128) {
    throw new SignupValidationError("Password must be between 12 and 128 characters.");
  }

  const role = input.role;
  if (!["student", "teacher", "employer"].includes(role)) {
    throw new SignupValidationError("Choose Student, Teacher, or Employer.");
  }
  if (role === "student" && !isUniversityEmail(email)) {
    throw new SignupValidationError(
      "Students must use a university .edu email address. Configure trusted school domains for other addresses."
    );
  }

  const signup = { firstName, lastName, email, password: input.password, role };
  if (role === "student") {
    signup.major = requiredText(input.major, "Major", 120);
    signup.career = requiredText(input.career, "Career field", 120);
    signup.yearClassification = requiredText(input.yearClassification, "Year classification", 30);
    if (!yearClassifications.includes(signup.yearClassification)) {
      throw new SignupValidationError("Choose a valid year classification.");
    }

    if (!Array.isArray(input.skills) || input.skills.length !== studentSkills.length) {
      throw new SignupValidationError("Answer every skill question to continue.");
    }

    const answers = new Map();
    for (const answer of input.skills) {
      if (
        !answer ||
        typeof answer !== "object" ||
        !studentSkills.includes(answer.name) ||
        !["yes", "no"].includes(answer.answer) ||
        answers.has(answer.name)
      ) {
        throw new SignupValidationError("Provide one Yes or No answer for each listed skill.");
      }
      answers.set(answer.name, answer.answer === "yes");
    }

    if (answers.size !== studentSkills.length) {
      throw new SignupValidationError("Answer every skill question to continue.");
    }
    signup.skills = Array.from(answers, ([name, knowsSkill]) => ({ name, knowsSkill }));
  } else if (role === "teacher") {
    signup.school = requiredText(input.school, "School", 120);
    signup.concentration = requiredText(input.concentration, "Concentration", 120);
  } else {
    signup.organization = requiredText(input.organization, "Organization", 120);
    signup.jobTitle = requiredText(input.jobTitle, "Role", 120);
  }

  return signup;
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${derivedKey.toString("hex")}`;
}

async function createSignup(prisma, input) {
  const signup = normalizeSignup(input);
  const passwordHash = await hashPassword(signup.password);

  try {
    return await prisma.$transaction(async (transaction) => {
      const user = await transaction.user.create({
        data: {
          email: signup.email,
          passwordHash,
          firstName: signup.firstName,
          lastName: signup.lastName,
          role: signup.role
        },
        select: { id: true, email: true, firstName: true, lastName: true, role: true }
      });
      const token = await createSession(transaction, user.id);

      if (signup.role === "teacher") {
        const concentration = await transaction.program.findUnique({
          where: { name: signup.concentration },
          select: { id: true }
        });
        if (!concentration) {
          throw new SignupValidationError("Choose a valid teaching concentration.");
        }
        await transaction.profile.create({
          data: {
            userId: user.id,
            school: signup.school,
            majorProgramId: concentration.id
          }
        });
        return { user: { ...user, roadmapCourseCount: 0 }, token };
      }

      if (signup.role === "employer") {
        await transaction.profile.create({
          data: {
            userId: user.id,
            organization: signup.organization,
            jobTitle: signup.jobTitle
          }
        });
        return { user: { ...user, roadmapCourseCount: 0 }, token };
      }

      const [major, career, skills] = await Promise.all([
        transaction.program.findUnique({ where: { name: signup.major }, select: { id: true } }),
        transaction.careerField.findUnique({ where: { name: signup.career }, select: { id: true } }),
        transaction.skill.findMany({
          where: { name: { in: signup.skills.map(({ name }) => name) } },
          select: { id: true, name: true }
        })
      ]);

      if (!major || !career || skills.length !== studentSkills.length) {
        throw new SignupValidationError(
          "Sign-up options are not available yet. Please try again after the catalog is initialized."
        );
      }

      const skillIds = new Map(skills.map(({ id, name }) => [name, id]));
      await transaction.profile.create({
        data: {
          userId: user.id,
          majorProgramId: major.id,
          desiredCareerId: career.id,
          yearClassification: signup.yearClassification
        }
      });

      for (const { name, knowsSkill } of signup.skills) {
        await transaction.studentSkill.create({
          data: {
            profileUserId: user.id,
            skillId: skillIds.get(name),
            knowsSkill
          }
        });
      }

      const roadmapCourseCount = await generateStudentRoadmap(transaction, {
        userId: user.id,
        programId: major.id,
        careerFieldId: career.id,
        skills: signup.skills.map(({ name, knowsSkill }) => ({
          id: skillIds.get(name),
          knowsSkill
        }))
      });

      return { user: { ...user, roadmapCourseCount }, token };
    });
  } catch (error) {
    if (error && error.code === "P2002") {
      throw new DuplicateEmailError();
    }
    throw error;
  }
}

module.exports = {
  createSignup,
  normalizeSignup,
  SignupValidationError,
  DuplicateEmailError
};
