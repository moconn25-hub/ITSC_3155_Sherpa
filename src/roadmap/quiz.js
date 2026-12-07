const { getSession, SigninError } = require("../auth/signin");

const quizQuestionCount = 5;

class QuizError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = "QuizError";
    this.statusCode = statusCode;
  }
}

async function requireRoadmapCourse(prisma, token, courseId, now) {
  const session = await getSession(prisma, token, now);
  if (!session) {
    throw new SigninError("Please sign in to take a course mastery test.", 401);
  }
  if (session.user.role !== "student" || !session.user.roadmap) {
    throw new SigninError("Only students with a roadmap can take mastery tests.", 403);
  }

  const entry = session.user.roadmap.courses.find(({ course }) => course.id === courseId);
  if (!entry) {
    throw new SigninError("That course is not on your roadmap.", 404);
  }

  return { session, roadmapId: session.user.roadmap.id };
}

function shuffle(values, random = Math.random) {
  const shuffled = values.slice();
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function chooseQuestions(questions, random = Math.random) {
  const shuffled = shuffle(questions, random);
  const bySkill = new Map();
  for (const question of shuffled) {
    const group = bySkill.get(question.skillId) || [];
    group.push(question);
    bySkill.set(question.skillId, group);
  }

  const selected = [];
  const remaining = [];
  for (const group of shuffle(Array.from(bySkill.values()), random)) {
    const [first, ...rest] = group;
    if (selected.length < quizQuestionCount) {
      selected.push(first);
      remaining.push(...rest);
    } else {
      remaining.push(first, ...rest);
    }
  }
  selected.push(...shuffle(remaining, random).slice(0, quizQuestionCount - selected.length));
  return selected;
}

function formatQuizQuestion(question, position, showAnswers) {
  const correctOption = question.question.options.find(({ isCorrect }) => isCorrect);
  return {
    id: question.question.id,
    position,
    prompt: question.question.prompt,
    skill: question.question.skill.name,
    options: question.question.options.map(({ id, text }) => ({ id, text })),
    ...(showAnswers
      ? {
          selectedOptionId: question.selectedOptionId,
          correctOptionId: correctOption.id,
          isCorrect: question.selectedOptionId === correctOption.id,
          explanation: question.question.explanation
        }
      : {})
  };
}

function formatAttempt(attempt) {
  const showAnswers = Boolean(attempt.submittedAt);
  return {
    id: attempt.id,
    courseId: attempt.roadmapCourse.course.id,
    courseCode: attempt.roadmapCourse.course.code,
    courseTitle: attempt.roadmapCourse.course.title,
    score: attempt.score,
    submittedAt: attempt.submittedAt,
    questions: attempt.questions.map((question, index) =>
      formatQuizQuestion(question, index + 1, showAnswers)
    )
  };
}

async function startCourseQuiz(prisma, token, courseId, now = new Date(), random = Math.random) {
  const { roadmapId } = await requireRoadmapCourse(prisma, token, courseId, now);
  const questions = await prisma.quizQuestion.findMany({
    where: { skill: { courseMappings: { some: { courseId } } } },
    include: {
      skill: { select: { name: true } },
      options: { select: { id: true, text: true, isCorrect: true } }
    }
  });
  if (!questions.length) {
    throw new QuizError("A mastery test is not available for this course yet.", 422);
  }
  if (questions.some(({ options }) =>
    options.length < 2 || options.filter(({ isCorrect }) => isCorrect).length !== 1
  )) {
    throw new Error("The course question bank contains an invalid question.");
  }

  const selected = chooseQuestions(questions, random);
  const attempt = await prisma.quizAttempt.create({
    data: {
      roadmapId,
      courseId,
      startedAt: now,
      questions: {
        create: selected.map((question, index) => ({
          questionId: question.id,
          position: index + 1
        }))
      }
    },
    select: { id: true }
  });
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { id: true, code: true, title: true }
  });

  return {
    id: attempt.id,
    courseId: course.id,
    courseCode: course.code,
    courseTitle: course.title,
    score: null,
    submittedAt: null,
    questions: selected.map((question, index) => ({
      id: question.id,
      position: index + 1,
      prompt: question.prompt,
      skill: question.skill.name,
      options: question.options.map(({ id, text }) => ({ id, text }))
    }))
  };
}

async function findOwnedAttempt(prisma, token, attemptId, now) {
  const session = await getSession(prisma, token, now);
  if (!session) {
    throw new SigninError("Please sign in to view this mastery test.", 401);
  }
  if (session.user.role !== "student" || !session.user.roadmap) {
    throw new SigninError("Only students with a roadmap can view mastery tests.", 403);
  }

  const attempt = await prisma.quizAttempt.findUnique({
    where: { id: attemptId },
    include: {
      roadmapCourse: {
        include: {
          roadmap: { select: { userId: true } },
          course: { select: { id: true, code: true, title: true } }
        }
      },
      questions: {
        orderBy: { position: "asc" },
        include: {
          question: {
            include: {
              skill: { select: { name: true } },
              options: { select: { id: true, text: true, isCorrect: true } }
            }
          }
        }
      }
    }
  });
  if (!attempt || attempt.roadmapCourse.roadmap.userId !== session.user.id) {
    throw new QuizError("That mastery test was not found.", 404);
  }
  return attempt;
}

async function getCourseQuiz(prisma, token, attemptId, now = new Date()) {
  return formatAttempt(await findOwnedAttempt(prisma, token, attemptId, now));
}

async function submitCourseQuiz(prisma, token, attemptId, answers, now = new Date()) {
  const attempt = await findOwnedAttempt(prisma, token, attemptId, now);
  if (attempt.submittedAt) {
    throw new QuizError("This mastery test has already been submitted.", 409);
  }
  if (!Array.isArray(answers) || answers.length !== attempt.questions.length) {
    throw new QuizError("Answer every question before submitting.", 400);
  }

  const answersByQuestion = new Map();
  for (const answer of answers) {
    if (
      !answer ||
      typeof answer.questionId !== "string" ||
      typeof answer.optionId !== "string" ||
      answersByQuestion.has(answer.questionId)
    ) {
      throw new QuizError("Submit one valid answer for each question.", 400);
    }
    answersByQuestion.set(answer.questionId, answer.optionId);
  }

  let correctCount = 0;
  const results = attempt.questions.map(({ question }) => {
    const selectedOptionId = answersByQuestion.get(question.id);
    const selectedOption = question.options.find(({ id }) => id === selectedOptionId);
    if (!selectedOption) {
      throw new QuizError("Choose a valid answer for every question.", 400);
    }
    const correctOption = question.options.find(({ isCorrect }) => isCorrect);
    const isCorrect = selectedOption.id === correctOption.id;
    if (isCorrect) {
      correctCount += 1;
    }
    return {
      questionId: question.id,
      selectedOptionId,
      correctOptionId: correctOption.id,
      isCorrect,
      explanation: question.explanation
    };
  });
  const mastered = correctCount === attempt.questions.length;
  const score = mastered
    ? 100
    : Math.floor((correctCount / attempt.questions.length) * 100);

  await prisma.$transaction(async (transaction) => {
    const updated = await transaction.quizAttempt.updateMany({
      where: { id: attempt.id, submittedAt: null },
      data: { score, submittedAt: now }
    });
    if (updated.count !== 1) {
      throw new QuizError("This mastery test has already been submitted.", 409);
    }
    if (mastered) {
      await transaction.roadmapCourse.updateMany({
        where: {
          roadmapId: attempt.roadmapId,
          courseId: attempt.courseId,
          completedAt: null
        },
        data: { completedAt: now }
      });
    }
    await Promise.all(attempt.questions.map(({ question }) =>
      transaction.quizAttemptQuestion.update({
        where: {
          attemptId_questionId: {
            attemptId: attempt.id,
            questionId: question.id
          }
        },
        data: { selectedOptionId: answersByQuestion.get(question.id) }
      })
    ));
  });

  return { score, mastered, results };
}

module.exports = {
  QuizError,
  getCourseQuiz,
  startCourseQuiz,
  submitCourseQuiz
};
