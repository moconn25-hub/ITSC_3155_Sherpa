-- CreateTable
CREATE TABLE "NetworkPostLike" (
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("postId", "userId"),
    CONSTRAINT "NetworkPostLike_postId_fkey" FOREIGN KEY ("postId") REFERENCES "NetworkPost" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NetworkPostLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "NetworkPostLike_userId_idx" ON "NetworkPostLike"("userId");
