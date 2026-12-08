const { getSession, SigninError } = require("../auth/signin");
const { catalogSummary, findInstitutionForUser } = require("./catalog");

const reviewLimit = 100;
const deliveryFormats = new Set([
  "IN_PERSON",
  "ONLINE_SYNCHRONOUS",
  "ONLINE_ASYNCHRONOUS",
  "HYBRID",
  "OTHER"
]);
const grades = new Set([
  "A+",
  "A",
  "A-",
  "B+",
  "B",
  "B-",
  "C+",
  "C",
  "C-",
  "D+",
  "D",
  "D-",
  "F",
  "P",
  "NP",
  "S",
  "U",
  "I",
  "W",
  "OTHER"
]);

class CourseReviewValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "CourseReviewValidationError";
    this.statusCode = 400;
  }
}

class CourseReviewNotFoundError extends Error {
  constructor() {
    super("This course could not be found.");
    this.name = "CourseReviewNotFoundError";
    this.statusCode = 404;
  }
}

function requiredText(value, label, maxLength) {
  if (typeof value !== "string") {
    throw new CourseReviewValidationError(`${label} is required.`);
  }
  const text = value.trim();
  if (!text || text.length > maxLength) {
    throw new CourseReviewValidationError(
      `${label} must be between 1 and ${maxLength} characters.`
    );
  }
  return text;
}

function normalizeCourseReview(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new CourseReviewValidationError("Submit a valid course review.");
  }
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    throw new CourseReviewValidationError("Choose a rating from 1 to 5 stars.");
  }
  if (!deliveryFormats.has(input.deliveryFormat)) {
    throw new CourseReviewValidationError("Choose how you took the course.");
  }
  if (!grades.has(input.grade)) {
    throw new CourseReviewValidationError("Choose the grade you received.");
  }
  return {
    rating: input.rating,
    body: requiredText(input.body, "Review", 1000),
    termTaken: requiredText(input.termTaken, "Term taken", 40),
    deliveryFormat: input.deliveryFormat,
    deliveryFormatDetails: input.deliveryFormat === "OTHER"
      ? requiredText(input.deliveryFormatDetails, "Course format details", 100)
      : null,
    grade: input.grade,
    gradeDetails: input.grade === "OTHER"
      ? requiredText(input.gradeDetails, "Grade details", 30)
      : null
  };
}

function normalizeCourseId(courseId) {
  if (typeof courseId !== "string" || !courseId.trim() || courseId.length > 128) {
    throw new CourseReviewNotFoundError();
  }
  return courseId.trim();
}

async function requireCourseReviewSession(prisma, token) {
  const session = await getSession(prisma, token);
  if (!session) {
    throw new SigninError("Please sign in to use course reviews.", 401);
  }
  if (!["student", "teacher"].includes(session.user.role)) {
    throw new SigninError("Course reviews are available to student and teacher accounts only.", 403);
  }
  return session;
}

function courseSelect(includeDescription = false) {
  return {
    id: true,
    code: true,
    title: true,
    ...(includeDescription ? { description: true, isSample: true } : {}),
    skills: {
      orderBy: { importance: "desc" },
      take: 4,
      select: { skill: { select: { name: true } } }
    },
    _count: { select: { reviews: true } }
  };
}

function courseCard(course, ratingSummary) {
  return {
    id: course.id,
    code: course.code,
    title: course.title,
    skills: course.skills.map(({ skill }) => skill.name),
    averageRating: ratingSummary.averageRating,
    reviewCount: ratingSummary.reviewCount
  };
}

async function listCourseReviews(prisma, token) {
  const session = await requireCourseReviewSession(prisma, token);
  const institution = await findInstitutionForUser(prisma, session.user);
  if (!institution) {
    return { catalog: null, courses: [] };
  }
  const courses = await prisma.course.findMany({
    where: { institutionId: institution.id },
    orderBy: [{ code: "asc" }, { title: "asc" }],
    select: courseSelect()
  });
  if (!courses.length) {
    return { catalog: catalogSummary(institution), courses: [] };
  }

  const ratings = await prisma.courseReview.groupBy({
    by: ["courseId"],
    where: { courseId: { in: courses.map(({ id }) => id) } },
    _avg: { rating: true },
    _count: { _all: true }
  });
  const ratingsByCourse = new Map(ratings.map((rating) => [
    rating.courseId,
    {
      averageRating: rating._avg.rating === null
        ? null
        : Number(rating._avg.rating.toFixed(1)),
      reviewCount: rating._count._all
    }
  ]));

  return {
    catalog: catalogSummary(institution),
    courses: courses.map((course) => courseCard(
      course,
      ratingsByCourse.get(course.id) || { averageRating: null, reviewCount: 0 }
    ))
  };
}

async function getCourseReviewDetails(prisma, token, courseId) {
  const session = await requireCourseReviewSession(prisma, token);
  const id = normalizeCourseId(courseId);
  const institution = await findInstitutionForUser(prisma, session.user);
  if (!institution) {
    throw new CourseReviewNotFoundError();
  }
  const course = await prisma.course.findFirst({
    where: { id, institutionId: institution.id },
    select: {
      ...courseSelect(true),
      description: true,
      isSample: true,
      prerequisites: {
        select: {
          prerequisite: { select: { code: true, title: true } }
        }
      }
    }
  });
  if (!course) {
    throw new CourseReviewNotFoundError();
  }

  const [rating, reviews, userReview, completionVerification] = await Promise.all([
    prisma.courseReview.aggregate({
      where: { courseId: id },
      _avg: { rating: true },
      _count: { _all: true }
    }),
    prisma.courseReview.findMany({
      where: { courseId: id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: reviewLimit,
      select: {
        id: true,
        rating: true,
        body: true,
        termTaken: true,
        deliveryFormat: true,
        deliveryFormatDetails: true,
        grade: true,
        gradeDetails: true,
        createdAt: true,
        author: {
          select: {
            firstName: true,
            lastName: true,
            role: true,
            profile: { select: { yearClassification: true } }
          }
        }
      }
    }),
    prisma.courseReview.findUnique({
      where: { courseId_userId: { courseId: id, userId: session.user.id } },
      select: {
        rating: true,
        body: true,
        termTaken: true,
        deliveryFormat: true,
        deliveryFormatDetails: true,
        grade: true,
        gradeDetails: true
      }
    }),
    session.user.role === "student"
      ? prisma.courseCompletionVerification.findUnique({
          where: { courseId_userId: { courseId: id, userId: session.user.id } },
          select: { status: true }
        })
      : null
  ]);
  return {
    ...courseCard(course, {
      averageRating: rating._avg.rating === null
        ? null
        : Number(rating._avg.rating.toFixed(1)),
      reviewCount: rating._count._all
    }),
    catalog: catalogSummary(institution),
    description: course.description,
    isSample: course.isSample,
    prerequisites: course.prerequisites.map(({ prerequisite }) => prerequisite),
    reviews: reviews.map((review) => ({
      id: review.id,
      rating: review.rating,
      body: review.body,
      termTaken: review.termTaken,
      deliveryFormat: review.deliveryFormat,
      deliveryFormatDetails: review.deliveryFormatDetails,
      grade: review.grade,
      gradeDetails: review.gradeDetails,
      createdAt: review.createdAt,
      authorName: `${review.author.firstName} ${review.author.lastName}`,
      authorRole: review.author.role,
      authorClassification: review.author.role === "student"
        ? review.author.profile?.yearClassification || null
        : null
    })),
    userReview,
    schoolEmailVerified: Boolean(session.user.emailVerifiedAt),
    completionVerificationStatus: completionVerification?.status || null
  };
}

async function submitCourseReview(prisma, token, courseId, input) {
  const session = await requireCourseReviewSession(prisma, token);
  if (session.user.role !== "student") {
    throw new SigninError("Only verified students can submit course reviews.", 403);
  }
  if (!session.user.emailVerifiedAt) {
    throw new SigninError("Verify your university email before submitting a review.", 403);
  }
  const id = normalizeCourseId(courseId);
  const review = normalizeCourseReview(input);
  const institution = await findInstitutionForUser(prisma, session.user);
  if (!institution) {
    throw new CourseReviewNotFoundError();
  }
  const course = await prisma.course.findFirst({
    where: { id, institutionId: institution.id },
    select: { id: true }
  });
  if (!course) {
    throw new CourseReviewNotFoundError();
  }
  const completionVerification = await prisma.courseCompletionVerification.findUnique({
    where: { courseId_userId: { courseId: id, userId: session.user.id } },
    select: { status: true }
  });
  if (!completionVerification || completionVerification.status !== "APPROVED") {
    throw new SigninError(
      "Upload course-completion proof and wait for an admin to approve it before reviewing.",
      403
    );
  }

  await prisma.courseReview.upsert({
    where: { courseId_userId: { courseId: id, userId: session.user.id } },
    create: { courseId: id, userId: session.user.id, ...review },
    update: review
  });
  return getCourseReviewDetails(prisma, token, id);
}

module.exports = {
  CourseReviewNotFoundError,
  CourseReviewValidationError,
  getCourseReviewDetails,
  listCourseReviews,
  normalizeCourseId,
  normalizeCourseReview,
  submitCourseReview
};
