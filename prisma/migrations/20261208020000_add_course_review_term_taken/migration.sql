-- Record the term and year for each course review.
ALTER TABLE "CourseReview" ADD COLUMN "termTaken" TEXT NOT NULL DEFAULT 'NOT_REPORTED';
