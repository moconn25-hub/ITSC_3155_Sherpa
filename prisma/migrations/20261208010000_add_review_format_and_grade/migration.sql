-- Add format and grade metadata to existing and future course reviews.
ALTER TABLE "CourseReview" ADD COLUMN "deliveryFormat" TEXT NOT NULL DEFAULT 'NOT_REPORTED';
ALTER TABLE "CourseReview" ADD COLUMN "deliveryFormatDetails" TEXT;
ALTER TABLE "CourseReview" ADD COLUMN "grade" TEXT NOT NULL DEFAULT 'NOT_REPORTED';
ALTER TABLE "CourseReview" ADD COLUMN "gradeDetails" TEXT;
