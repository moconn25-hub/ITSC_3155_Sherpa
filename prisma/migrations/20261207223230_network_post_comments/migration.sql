-- CreateTable
CREATE TABLE "NetworkPostComment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "postId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NetworkPostComment_postId_fkey" FOREIGN KEY ("postId") REFERENCES "NetworkPost" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NetworkPostComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "NetworkPostComment_postId_createdAt_idx" ON "NetworkPostComment"("postId", "createdAt");

-- CreateIndex
CREATE INDEX "NetworkPostComment_authorId_idx" ON "NetworkPostComment"("authorId");
