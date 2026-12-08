import { describe, expect, it, vi } from "vitest";
import reviewsModule from "./reviews.js";

const {
  CourseReviewNotFoundError,
  CourseReviewValidationError,
  getCourseReviewDetails,
  listCourseReviews,
  normalizeCourseReview,
  submitCourseReview
} = reviewsModule;

const validReview = {
  rating: 5,
  body: "Great course.",
  termTaken: "Spring 2027",
  deliveryFormat: "ONLINE_SYNCHRONOUS",
  deliveryFormatDetails: "",
  grade: "A",
  gradeDetails: ""
};

const validCourse = {
  id: "course-id",
  institutionId: "unc-charlotte",
  code: "SAMPLE-CS-101",
  title: "Introduction to Programming with Python",
  description: "Foundational programming concepts.",
  isSample: true,
  skills: [{ skill: { name: "Python" } }],
  prerequisites: [],
  _count: { reviews: 2 }
};

function createPrisma(role = "student") {
  return {
    authSession: {
      findUnique: vi.fn().mockResolvedValue({
        id: "session-id",
        expiresAt: new Date("2099-01-01T00:00:00Z"),
        user: {
          id: "reviewer-id",
          email: "sam@charlotte.edu",
          emailVerifiedAt: role === "student" ? new Date("2026-01-01T00:00:00Z") : null,
          role,
          firstName: "Sam",
          lastName: "Student"
        }
      })
    },
    institution: {
      findUnique: vi.fn().mockResolvedValue({
        id: "unc-charlotte",
        name: "University of North Carolina at Charlotte",
        emailDomain: "charlotte.edu",
        catalogYear: "2026-2027 Undergraduate Catalog",
        catalogScope: "Computing courses",
        catalogUrl: "https://catalog.charlotte.edu/content.php?catoid=42&navoid=5390"
      })
    },
    course: {
      findMany: vi.fn(),
      findFirst: vi.fn()
    },
    courseReview: {
      groupBy: vi.fn(),
      aggregate: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn()
    },
    courseCompletionVerification: {
      findUnique: vi.fn().mockResolvedValue(null)
    }
  };
}

describe("normalizeCourseReview", () => {
  it("trims review text and accepts valid rating, format, and grade values", () => {
    expect(normalizeCourseReview({
      ...validReview,
      body: "  Excellent course. "
    })).toEqual({
      rating: 5,
      body: "Excellent course.",
      termTaken: "Spring 2027",
      deliveryFormat: "ONLINE_SYNCHRONOUS",
      deliveryFormatDetails: null,
      grade: "A",
      gradeDetails: null
    });
  });

  it("requires a supported format and grade and details for other values", () => {
    expect(() => normalizeCourseReview({ ...validReview, rating: 0 }))
      .toThrow(CourseReviewValidationError);
    expect(() => normalizeCourseReview({ ...validReview, rating: 4.5 }))
      .toThrow(CourseReviewValidationError);
    expect(() => normalizeCourseReview({ ...validReview, deliveryFormat: "REMOTE" }))
      .toThrow(CourseReviewValidationError);
    expect(() => normalizeCourseReview({ ...validReview, grade: "A++" }))
      .toThrow(CourseReviewValidationError);
    expect(() => normalizeCourseReview({
      ...validReview,
      deliveryFormat: "OTHER",
      deliveryFormatDetails: " "
    })).toThrow(CourseReviewValidationError);
    expect(() => normalizeCourseReview({ ...validReview, termTaken: " " }))
      .toThrow(CourseReviewValidationError);
    expect(() => normalizeCourseReview({
      ...validReview,
      grade: "OTHER",
      gradeDetails: ""
    })).toThrow(CourseReviewValidationError);
    expect(() => normalizeCourseReview({ ...validReview, body: " " }))
      .toThrow(CourseReviewValidationError);
  });

  it("trims and stores details for other formats and grades", () => {
    expect(normalizeCourseReview({
      ...validReview,
      deliveryFormat: "OTHER",
      deliveryFormatDetails: "  In a lab  ",
      grade: "OTHER",
      gradeDetails: "  Credit  "
    })).toMatchObject({
      deliveryFormatDetails: "In a lab",
      gradeDetails: "Credit"
    });
  });
});

describe("course review catalog", () => {
  it("lists courses for the account's school with source and rating metadata", async () => {
    const prisma = createPrisma("teacher");
    prisma.course.findMany.mockResolvedValue([validCourse]);
    prisma.courseReview.groupBy.mockResolvedValue([{
      courseId: "course-id",
      _avg: { rating: 4.5 },
      _count: { _all: 2 }
    }]);

    await expect(listCourseReviews(prisma, "ab".repeat(32))).resolves.toEqual({
      catalog: {
        name: "University of North Carolina at Charlotte",
        emailDomain: "charlotte.edu",
        catalogYear: "2026-2027 Undergraduate Catalog",
        scope: "Computing courses",
        sourceUrl: "https://catalog.charlotte.edu/content.php?catoid=42&navoid=5390"
      },
      courses: [{
        id: "course-id",
        code: "SAMPLE-CS-101",
        title: "Introduction to Programming with Python",
        skills: ["Python"],
        averageRating: 4.5,
        reviewCount: 2
      }]
    });
    expect(prisma.course.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { institutionId: "unc-charlotte" } })
    );
    expect(prisma.institution.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { emailDomain: "charlotte.edu" } })
    );
  });

  it("does not show courses when the account email has no supported school catalog", async () => {
    const prisma = createPrisma();
    prisma.authSession.findUnique.mockResolvedValue({
      id: "session-id",
      expiresAt: new Date("2099-01-01T00:00:00Z"),
      user: {
        id: "reviewer-id",
        email: "sam@other.edu",
        emailVerifiedAt: null,
        role: "student",
        firstName: "Sam",
        lastName: "Student"
      }
    });
    prisma.institution.findUnique.mockResolvedValue(null);

    await expect(listCourseReviews(prisma, "ab".repeat(32)))
      .resolves.toEqual({ catalog: null, courses: [] });
    expect(prisma.course.findMany).not.toHaveBeenCalled();
  });

  it("uses a teacher's profile school when their email is not a school address", async () => {
    const prisma = createPrisma("teacher");
    const institution = {
      id: "unc-charlotte",
      name: "University of North Carolina at Charlotte",
      emailDomain: "charlotte.edu",
      catalogYear: "2026-2027 Undergraduate Catalog",
      catalogScope: "Computing courses",
      catalogUrl: "https://catalog.charlotte.edu/content.php?catoid=42&navoid=5390"
    };
    prisma.authSession.findUnique.mockResolvedValue({
      id: "session-id",
      expiresAt: new Date("2099-01-01T00:00:00Z"),
      user: {
        id: "teacher-id",
        email: "teacher@example.com",
        role: "teacher",
        profile: { school: "UNC Charlotte" }
      }
    });
    prisma.institution.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(institution);
    prisma.course.findMany.mockResolvedValue([]);

    await expect(listCourseReviews(prisma, "ab".repeat(32)))
      .resolves.toMatchObject({
        catalog: { emailDomain: "charlotte.edu" },
        courses: []
      });
    expect(prisma.institution.findUnique).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { slug: "unc-charlotte" } })
    );
  });

  it("rejects employer access to course reviews", async () => {
    const prisma = createPrisma("employer");
    await expect(listCourseReviews(prisma, "ab".repeat(32)))
      .rejects.toMatchObject({ statusCode: 403 });
    expect(prisma.course.findMany).not.toHaveBeenCalled();
  });

  it("returns course details, recent reviews, and the current user's review", async () => {
    const prisma = createPrisma();
    prisma.course.findFirst.mockResolvedValue(validCourse);
    prisma.courseReview.aggregate.mockResolvedValue({
      _avg: { rating: 4.5 },
      _count: { _all: 2 }
    });
    prisma.courseReview.findMany.mockResolvedValue([{
      id: "review-id",
      rating: 5,
      body: "Excellent course.",
      termTaken: "Fall 2025",
      deliveryFormat: "HYBRID",
      deliveryFormatDetails: null,
      grade: "B+",
      gradeDetails: null,
      createdAt: new Date("2026-12-01T12:00:00Z"),
      author: {
        firstName: "Alex",
        lastName: "Learner",
        role: "student",
        profile: { yearClassification: "Sophomore" }
      }
    }]);
    prisma.courseReview.findUnique.mockResolvedValue({
      rating: 5,
      body: "Excellent course.",
      termTaken: "Spring 2027",
      deliveryFormat: "HYBRID",
      deliveryFormatDetails: null,
      grade: "B+",
      gradeDetails: null
    });

    await expect(getCourseReviewDetails(prisma, "ab".repeat(32), "course-id"))
      .resolves.toMatchObject({
        code: "SAMPLE-CS-101",
        catalog: { emailDomain: "charlotte.edu" },
        averageRating: 4.5,
        reviewCount: 2,
        skills: ["Python"],
        reviews: [{
          authorName: "Alex Learner",
          authorRole: "student",
          authorClassification: "Sophomore",
          rating: 5,
          body: "Excellent course.",
          termTaken: "Fall 2025",
          deliveryFormat: "HYBRID",
          grade: "B+"
        }],
        userReview: {
          rating: 5,
          body: "Excellent course.",
          termTaken: "Spring 2027",
          deliveryFormat: "HYBRID",
          grade: "B+"
        }
      });
    expect(prisma.course.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "course-id", institutionId: "unc-charlotte" }
      })
    );
  });

  it("does not expose course details from another institution", async () => {
    const prisma = createPrisma();
    prisma.course.findFirst.mockResolvedValue(null);

    await expect(getCourseReviewDetails(prisma, "ab".repeat(32), "foreign-course-id"))
      .rejects.toBeInstanceOf(CourseReviewNotFoundError);
    expect(prisma.courseReview.findMany).not.toHaveBeenCalled();
  });
});

describe("submitCourseReview", () => {
  it("upserts one review per user and returns refreshed course details", async () => {
    const prisma = createPrisma();
    prisma.course.findFirst.mockResolvedValue(validCourse);
    prisma.courseReview.upsert.mockResolvedValue({});
    prisma.courseReview.aggregate.mockResolvedValue({
      _avg: { rating: 5 },
      _count: { _all: 1 }
    });
    prisma.courseReview.findMany.mockResolvedValue([]);
    prisma.courseReview.findUnique.mockResolvedValue(validReview);
    prisma.courseCompletionVerification.findUnique.mockResolvedValue({ status: "APPROVED" });

    await expect(submitCourseReview(
      prisma,
      "ab".repeat(32),
      "course-id",
      validReview
    )).resolves.toMatchObject({
      averageRating: 5,
      reviewCount: 1,
      userReview: { rating: 5, body: "Great course.", deliveryFormat: "ONLINE_SYNCHRONOUS", grade: "A" }
    });
    expect(prisma.courseReview.upsert).toHaveBeenCalledWith({
      where: { courseId_userId: { courseId: "course-id", userId: "reviewer-id" } },
      create: {
        courseId: "course-id",
        userId: "reviewer-id",
        rating: 5,
        body: "Great course.",
        termTaken: "Spring 2027",
        deliveryFormat: "ONLINE_SYNCHRONOUS",
        deliveryFormatDetails: null,
        grade: "A",
        gradeDetails: null
      },
      update: {
        rating: 5,
        body: "Great course.",
        termTaken: "Spring 2027",
        deliveryFormat: "ONLINE_SYNCHRONOUS",
        deliveryFormatDetails: null,
        grade: "A",
        gradeDetails: null
      }
    });
    expect(prisma.course.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "course-id", institutionId: "unc-charlotte" }
      })
    );
  });

  it("only lets verified students with approved course proof submit reviews", async () => {
    const teacherPrisma = createPrisma("teacher");
    await expect(submitCourseReview(
      teacherPrisma,
      "ab".repeat(32),
      "course-id",
      validReview
    )).rejects.toMatchObject({ statusCode: 403 });

    const unverifiedPrisma = createPrisma();
    unverifiedPrisma.authSession.findUnique.mockResolvedValue({
      id: "session-id",
      expiresAt: new Date("2099-01-01T00:00:00Z"),
      user: {
        id: "reviewer-id",
        role: "student",
        emailVerifiedAt: null
      }
    });
    await expect(submitCourseReview(
      unverifiedPrisma,
      "ab".repeat(32),
      "course-id",
      validReview
    )).rejects.toMatchObject({ statusCode: 403 });

    const unapprovedPrisma = createPrisma();
    unapprovedPrisma.course.findFirst.mockResolvedValue({ id: "course-id" });
    await expect(submitCourseReview(
      unapprovedPrisma,
      "ab".repeat(32),
      "course-id",
      validReview
    )).rejects.toMatchObject({ statusCode: 403 });
    expect(unapprovedPrisma.courseReview.upsert).not.toHaveBeenCalled();
  });

  it("does not submit a review for a missing course", async () => {
    const prisma = createPrisma();
    prisma.course.findFirst.mockResolvedValue(null);
    await expect(submitCourseReview(
      prisma,
      "ab".repeat(32),
      "missing-course",
      validReview
    )).rejects.toBeInstanceOf(CourseReviewNotFoundError);
    expect(prisma.courseReview.upsert).not.toHaveBeenCalled();
  });
});
