CREATE TABLE "QuizQuestion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    CONSTRAINT "QuizQuestion_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "QuizOption" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "QuizOption_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "QuizQuestion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "QuizAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roadmapId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "score" INTEGER,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" DATETIME,
    CONSTRAINT "QuizAttempt_roadmapId_courseId_fkey" FOREIGN KEY ("roadmapId", "courseId") REFERENCES "RoadmapCourse" ("roadmapId", "courseId") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "QuizAttemptQuestion" (
    "attemptId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "selectedOptionId" TEXT,
    PRIMARY KEY ("attemptId", "questionId"),
    CONSTRAINT "QuizAttemptQuestion_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "QuizAttempt" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "QuizAttemptQuestion_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "QuizQuestion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "QuizQuestion_code_key" ON "QuizQuestion"("code");
CREATE INDEX "QuizQuestion_skillId_idx" ON "QuizQuestion"("skillId");
CREATE UNIQUE INDEX "QuizOption_code_key" ON "QuizOption"("code");
CREATE INDEX "QuizOption_questionId_idx" ON "QuizOption"("questionId");
CREATE INDEX "QuizAttempt_roadmapId_courseId_idx" ON "QuizAttempt"("roadmapId", "courseId");
CREATE UNIQUE INDEX "QuizAttemptQuestion_attemptId_position_key" ON "QuizAttemptQuestion"("attemptId", "position");
CREATE INDEX "QuizAttemptQuestion_questionId_idx" ON "QuizAttemptQuestion"("questionId");
