import { describe, expect, it, vi } from "vitest";
import quizModule from "./quiz.js";

const { getCourseQuiz, startCourseQuiz, submitCourseQuiz } = quizModule;
const now = new Date("2026-01-03T00:00:00Z");

function authSession(userId = "student-id") {
  return {
    id: "session-id",
    expiresAt: new Date("2026-01-10T00:00:00Z"),
    user: {
      id: userId,
      role: "student",
      roadmap: {
        id: "roadmap-id",
        courses: [{ course: { id: "course-id" } }]
      }
    }
  };
}

function makeQuestion(index, skillIndex = Math.floor(index / 2)) {
  return {
    id: `question-${index}`,
    skillId: `skill-${skillIndex}`,
    prompt: `Question ${index}`,
    explanation: `Explanation ${index}`,
    skill: { name: `Skill ${skillIndex}` },
    options: [
      { id: `option-${index}-correct`, text: "Correct answer", isCorrect: true },
      { id: `option-${index}-wrong`, text: "Wrong answer", isCorrect: false }
    ]
  };
}

function makeQuizAttempt(userId = "student-id", count = 5) {
  return {
    id: "attempt-id",
    roadmapId: "roadmap-id",
    courseId: "course-id",
    score: null,
    submittedAt: null,
    roadmapCourse: {
      roadmap: { userId },
      course: { id: "course-id", code: "SAMPLE-101", title: "Sample Course" }
    },
    questions: Array.from({ length: count }, (_, index) => {
      const question = makeQuestion(index);
      return { position: index + 1, selectedOptionId: null, question };
    })
  };
}

function prismaForSession(session = authSession()) {
  return {
    authSession: { findUnique: vi.fn().mockResolvedValue(session) }
  };
}

describe("course mastery quizzes", () => {
  it("creates a five-question course test without exposing answer keys", async () => {
    const questions = Array.from({ length: 8 }, (_, index) => makeQuestion(index));
    const prisma = {
      ...prismaForSession(),
      quizQuestion: { findMany: vi.fn().mockResolvedValue(questions) },
      quizAttempt: { create: vi.fn().mockResolvedValue({ id: "attempt-id" }) },
      course: {
        findUnique: vi.fn().mockResolvedValue({
          id: "course-id",
          code: "SAMPLE-101",
          title: "Sample Course"
        })
      }
    };

    const result = await startCourseQuiz(prisma, "ab".repeat(32), "course-id", now, () => 0);

    expect(result.questions).toHaveLength(5);
    expect(result.questions[0]).not.toHaveProperty("isCorrect");
    expect(result.questions[0].options[0]).not.toHaveProperty("isCorrect");
    expect(prisma.quizAttempt.create.mock.calls[0][0].data.questions.create).toHaveLength(5);
  });

  it("persists 100% as mastery and returns feedback", async () => {
    const attempt = makeQuizAttempt();
    const questionUpdates = { update: vi.fn().mockResolvedValue({}) };
    const roadmapCourse = { updateMany: vi.fn().mockResolvedValue({ count: 1 }) };
    const quizAttempt = { updateMany: vi.fn().mockResolvedValue({ count: 1 }) };
    const prisma = {
      ...prismaForSession(),
      quizAttempt: { findUnique: vi.fn().mockResolvedValue(attempt) },
      $transaction: (callback) => callback({ quizAttempt, roadmapCourse, quizAttemptQuestion: questionUpdates })
    };
    const answers = attempt.questions.map(({ question }) => ({
      questionId: question.id,
      optionId: question.options[0].id
    }));

    const result = await submitCourseQuiz(prisma, "ab".repeat(32), "attempt-id", answers, now);
    expect(result).toMatchObject({ score: 100, mastered: true });
    expect(result.results[0]).toMatchObject({ isCorrect: true });
    expect(roadmapCourse.updateMany).toHaveBeenCalledWith({
      where: { roadmapId: "roadmap-id", courseId: "course-id", completedAt: null },
      data: { completedAt: now }
    });
    expect(quizAttempt.updateMany).toHaveBeenCalledWith({
      where: { id: "attempt-id", submittedAt: null },
      data: { score: 100, submittedAt: now }
    });
  });

  it("does not mark a course mastered when any answer is wrong", async () => {
    const attempt = makeQuizAttempt();
    const roadmapCourse = { updateMany: vi.fn() };
    const prisma = {
      ...prismaForSession(),
      quizAttempt: { findUnique: vi.fn().mockResolvedValue(attempt) },
      $transaction: (callback) => callback({
        quizAttempt: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
        roadmapCourse,
        quizAttemptQuestion: { update: vi.fn().mockResolvedValue({}) }
      })
    };
    const answers = attempt.questions.map(({ question }, index) => ({
      questionId: question.id,
      optionId: question.options[index === 0 ? 1 : 0].id
    }));

    await expect(submitCourseQuiz(prisma, "ab".repeat(32), "attempt-id", answers, now))
      .resolves.toMatchObject({ score: 80, mastered: false });
    expect(roadmapCourse.updateMany).not.toHaveBeenCalled();
  });

  it("rejects incomplete or invalid answers before saving an attempt", async () => {
    const attempt = makeQuizAttempt();
    const prisma = {
      ...prismaForSession(),
      quizAttempt: { findUnique: vi.fn().mockResolvedValue(attempt) },
      $transaction: vi.fn()
    };

    await expect(submitCourseQuiz(prisma, "ab".repeat(32), "attempt-id", [], now))
      .rejects.toMatchObject({ statusCode: 400 });
    const invalidAnswers = attempt.questions.map(({ question }) => ({
      questionId: question.id,
      optionId: "not-an-option"
    }));
    await expect(submitCourseQuiz(prisma, "ab".repeat(32), "attempt-id", invalidAnswers, now))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("does not reveal an attempt to a different student", async () => {
    const prisma = {
      ...prismaForSession(),
      quizAttempt: { findUnique: vi.fn().mockResolvedValue(makeQuizAttempt("another-student")) }
    };

    await expect(getCourseQuiz(prisma, "ab".repeat(32), "attempt-id", now))
      .rejects.toMatchObject({ statusCode: 404 });
  });
});
