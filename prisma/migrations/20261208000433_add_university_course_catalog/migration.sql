-- CreateTable
CREATE TABLE "Institution" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "emailDomain" TEXT,
    "catalogYear" TEXT,
    "catalogScope" TEXT,
    "catalogUrl" TEXT
);

INSERT INTO "Institution" ("id", "slug", "name")
VALUES ('sample-courses', 'sample-courses', 'Sherpa Sample Courses');

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Course" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "isSample" BOOLEAN NOT NULL DEFAULT false,
    "institutionId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Course_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Course" ("code", "createdAt", "description", "id", "institutionId", "isSample", "title")
SELECT "code", "createdAt", "description", "id", 'sample-courses', "isSample", "title" FROM "Course";
DROP TABLE "Course";
ALTER TABLE "new_Course" RENAME TO "Course";
CREATE INDEX "Course_institutionId_idx" ON "Course"("institutionId");
CREATE UNIQUE INDEX "Course_institutionId_code_key" ON "Course"("institutionId", "code");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Institution_slug_key" ON "Institution"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Institution_emailDomain_key" ON "Institution"("emailDomain");
