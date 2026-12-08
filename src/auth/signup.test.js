import { describe, expect, it, vi } from "vitest";
import signup from "./signup.js";

const { createSignup, normalizeSignup, SignupValidationError, DuplicateEmailError } = signup;

const studentSkillAnswers = [
  "Python",
  "Algorithms",
  "Data Structures",
  "Object-Oriented Programming",
  "Computer Systems",
  "Databases"
].map((name, index) => ({ name, answer: index % 2 === 0 ? "yes" : "no" }));

describe("normalizeSignup", () => {
  it("normalizes names and email for a teacher without student-only details", () => {
    const result = normalizeSignup({
      firstName: "  Alex ",
      lastName: " Rivera ",
      email: "  ALEX@EXAMPLE.EDU ",
      password: "A-long-demo-password",
      role: "teacher",
      school: "UNC Charlotte",
      concentration: "Computer Science, B.S."
    });

    expect(result).toMatchObject({
      firstName: "Alex",
      lastName: "Rivera",
      email: "alex@example.edu",
      role: "teacher",
      school: "UNC Charlotte",
      concentration: "Computer Science, B.S."
    });
    expect(result).not.toHaveProperty("skills");
  });

  it("normalizes student skill answers for persistence", () => {
    const result = normalizeSignup({
      firstName: "Sam",
      lastName: "Student",
      email: "sam@example.edu",
      password: "A-long-demo-password",
      role: "student",
      major: "Computer Science, B.S.",
      yearClassification: "Junior",
      career: "Software Developer / Engineer",
      skills: studentSkillAnswers
    });

    expect(result.skills).toHaveLength(6);
    expect(result.skills[0]).toEqual({ name: "Python", knowsSkill: true });
    expect(result.skills[1]).toEqual({ name: "Algorithms", knowsSkill: false });
  });

  it("accepts doctoral students", () => {
    const result = normalizeSignup({
      firstName: "Sam",
      lastName: "Student",
      email: "sam@example.edu",
      password: "A-long-demo-password",
      role: "student",
      major: "Computer Science, B.S.",
      yearClassification: "Doctoral",
      career: "Software Developer / Engineer",
      skills: studentSkillAnswers
    });

    expect(result.yearClassification).toBe("Doctoral");
  });

  it("rejects incomplete student assessments and short passwords", () => {
    const signupDetails = {
      firstName: "Sam",
      lastName: "Student",
      email: "sam@example.edu",
      password: "A-long-demo-password",
      role: "student",
      major: "Computer Science, B.S.",
      yearClassification: "Junior",
      career: "Software Developer / Engineer",
      skills: studentSkillAnswers.slice(0, 5)
    };

    expect(() => normalizeSignup(signupDetails)).toThrow(SignupValidationError);
    expect(() => normalizeSignup({
      ...signupDetails,
      password: "short",
      skills: studentSkillAnswers
    })).toThrow(SignupValidationError);
    expect(() => normalizeSignup({
      ...signupDetails,
      yearClassification: "Alumni",
      skills: studentSkillAnswers
    })).toThrow(SignupValidationError);
  });

  it("requires a school email for student accounts", () => {
    expect(() => normalizeSignup({
      firstName: "Sam",
      lastName: "Student",
      email: "sam@example.com",
      password: "A-long-demo-password",
      role: "student",
      major: "Computer Science, B.S.",
      yearClassification: "Junior",
      career: "Software Developer / Engineer",
      skills: studentSkillAnswers
    })).toThrow(/university .edu email address/);
  });
});

describe("createSignup", () => {
  it("saves a student account, profile, and skill answers in one transaction", async () => {
    const savedSkills = [];
    const transaction = {
      user: {
        create: vi.fn().mockResolvedValue({
          id: "student-id",
          email: "sam@example.edu",
          role: "student"
        })
      },
      authSession: { create: vi.fn().mockResolvedValue({ id: "session-id" }) },
      program: { findUnique: vi.fn().mockResolvedValue({ id: "program-id" }) },
      careerField: { findUnique: vi.fn().mockResolvedValue({ id: "career-id" }) },
      skill: {
        findMany: vi.fn().mockResolvedValue(studentSkillAnswers.map(({ name }, index) => ({
          id: `skill-${index}`,
          name
        })))
      },
      profile: { create: vi.fn().mockResolvedValue({}) },
      studentSkill: {
        create: vi.fn().mockImplementation(({ data }) => {
          savedSkills.push(data);
          return Promise.resolve(data);
        })
      },
      course: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "course-1",
            code: "SAMPLE-101",
            programMappings: [{ programId: "program-id" }],
            careerMappings: [{ careerFieldId: "career-id" }],
            prerequisites: [],
            skills: [{ skillId: "skill-0", importance: 1 }]
          },
          {
            id: "course-2",
            code: "SAMPLE-201",
            programMappings: [{ programId: "program-id" }],
            careerMappings: [{ careerFieldId: "career-id" }],
            prerequisites: [{ prerequisiteId: "course-1" }],
            skills: [{ skillId: "skill-1", importance: 1 }]
          }
        ])
      },
      roadmap: { create: vi.fn().mockResolvedValue({ id: "roadmap-id" }) },
      roadmapCourse: {
        create: vi.fn().mockResolvedValue({})
      }
    };
    const prisma = {
      $transaction: vi.fn((callback) => callback(transaction))
    };

    const result = await createSignup(prisma, {
      firstName: "Sam",
      lastName: "Student",
      email: "sam@example.edu",
      password: "A-long-demo-password",
      role: "student",
      major: "Computer Science, B.S.",
      yearClassification: "Junior",
      career: "Software Developer / Engineer",
      skills: studentSkillAnswers
    });

    expect(result).toMatchObject({
      user: { id: "student-id", roadmapCourseCount: 2 },
      token: expect.stringMatching(/^[0-9a-f]{64}$/)
    });
    const sessionData = transaction.authSession.create.mock.calls[0][0].data;
    expect(sessionData.userId).toBe("student-id");
    expect(sessionData.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(sessionData.tokenHash).not.toBe(result.token);

    expect(transaction.user.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        passwordHash: expect.stringMatching(/^scrypt\$[0-9a-f]+\$[0-9a-f]+$/)
      })
    }));
    expect(transaction.profile.create).toHaveBeenCalledWith({
      data: {
        userId: "student-id",
        majorProgramId: "program-id",
        desiredCareerId: "career-id",
        yearClassification: "Junior"
      }
    });
    expect(savedSkills).toHaveLength(6);
    expect(transaction.roadmapCourse.create).toHaveBeenNthCalledWith(1, {
      data: { roadmapId: "roadmap-id", courseId: "course-1", position: 1 }
    });
    expect(transaction.roadmapCourse.create).toHaveBeenNthCalledWith(2, {
      data: { roadmapId: "roadmap-id", courseId: "course-2", position: 2 }
    });
  });

  it("saves employer profile details", async () => {
    const transaction = {
      user: {
        create: vi.fn().mockResolvedValue({
          id: "employer-id",
          email: "employer@example.edu",
          role: "employer"
        })
      },
      authSession: { create: vi.fn().mockResolvedValue({ id: "session-id" }) },
      profile: { create: vi.fn().mockResolvedValue({}) }
    };
    const prisma = { $transaction: vi.fn((callback) => callback(transaction)) };

    const result = await createSignup(prisma, {
      firstName: "Ari",
      lastName: "Employer",
      email: "employer@example.edu",
      password: "A-long-demo-password",
      role: "employer",
      organization: "Sherpa Labs",
      jobTitle: "Talent Partner"
    });

    expect(transaction.user.create).toHaveBeenCalledOnce();
    expect(transaction.authSession.create).toHaveBeenCalledOnce();
    expect(result.token).toMatch(/^[0-9a-f]{64}$/);
    expect(transaction.profile.create).toHaveBeenCalledWith({
      data: {
        userId: "employer-id",
        organization: "Sherpa Labs",
        jobTitle: "Talent Partner"
      }
    });
  });

  it("saves a teacher profile with a catalog-backed concentration", async () => {
    const transaction = {
      user: {
        create: vi.fn().mockResolvedValue({
          id: "teacher-id",
          email: "teacher@example.edu",
          role: "teacher"
        })
      },
      authSession: { create: vi.fn().mockResolvedValue({ id: "session-id" }) },
      program: { findUnique: vi.fn().mockResolvedValue({ id: "program-id" }) },
      profile: { create: vi.fn().mockResolvedValue({}) }
    };
    const prisma = { $transaction: vi.fn((callback) => callback(transaction)) };

    await createSignup(prisma, {
      firstName: "Renee",
      lastName: "Teacher",
      email: "teacher@example.edu",
      password: "A-long-demo-password",
      role: "teacher",
      school: "UNC Charlotte",
      concentration: "Computer Science, B.S."
    });

    expect(transaction.program.findUnique).toHaveBeenCalledWith({
      where: { name: "Computer Science, B.S." },
      select: { id: true }
    });
    expect(transaction.profile.create).toHaveBeenCalledWith({
      data: {
        userId: "teacher-id",
        school: "UNC Charlotte",
        majorProgramId: "program-id"
      }
    });
  });

  it("returns a clear conflict for duplicate email addresses", async () => {
    const prisma = {
      $transaction: vi.fn(async () => {
        const error = new Error("Unique constraint failed");
        error.code = "P2002";
        throw error;
      })
    };

    await expect(createSignup(prisma, {
      firstName: "Sam",
      lastName: "Student",
      email: "sam@example.edu",
      password: "A-long-demo-password",
      role: "teacher",
      school: "UNC Charlotte",
      concentration: "Computer Science, B.S."
    })).rejects.toBeInstanceOf(DuplicateEmailError);
  });
});
