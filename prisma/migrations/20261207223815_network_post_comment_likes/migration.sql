-- CreateTable
CREATE TABLE "NetworkPostCommentLike" (
    "commentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("commentId", "userId"),
    CONSTRAINT "NetworkPostCommentLike_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "NetworkPostComment" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NetworkPostCommentLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "NetworkPostCommentLike_userId_idx" ON "NetworkPostCommentLike"("userId");
