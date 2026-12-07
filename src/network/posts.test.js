import { describe, expect, it, vi } from "vitest";
import postsModule from "./posts.js";

const {
  NetworkPostCommentNotFoundError,
  NetworkPostValidationError,
  createNetworkPost,
  createNetworkPostComment,
  getCreatorDetails,
  getIndustry,
  listNetworkPostComments,
  listNetworkPosts,
  normalizeNetworkPostComment,
  normalizeNetworkPost,
  setNetworkPostCommentLike,
  setNetworkPostLike
} = postsModule;

const validPost = {
  subject: "Career advice",
  title: "Preparing for a software internship",
  body: "What projects helped you stand out?"
};

function createPrisma(sessionUser) {
  const session = sessionUser
    ? {
        id: "session-id",
        expiresAt: new Date("2099-01-01T00:00:00Z"),
        user: sessionUser
      }
    : null;

  return {
    authSession: {
      findUnique: vi.fn().mockResolvedValue(session)
    },
    networkPost: {
      create: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn()
    },
    networkPostLike: {
      upsert: vi.fn(),
      deleteMany: vi.fn(),
      count: vi.fn()
    },
    networkPostComment: {
      create: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      count: vi.fn()
    },
    networkPostCommentLike: {
      upsert: vi.fn(),
      deleteMany: vi.fn(),
      count: vi.fn()
    }
  };
}

describe("normalizeNetworkPost", () => {
  it("trims post fields and rejects blank or oversized content", () => {
    expect(normalizeNetworkPost({
      subject: " Career advice ",
      title: " Internship tips ",
      body: "  Share your experience. "
    })).toEqual({
      subject: "Career advice",
      title: "Internship tips",
      body: "Share your experience."
    });

    expect(() => normalizeNetworkPost({ ...validPost, body: " " }))
      .toThrow(NetworkPostValidationError);
    expect(() => normalizeNetworkPost({ ...validPost, title: "t".repeat(141) }))
      .toThrow(NetworkPostValidationError);
  });

  it("trims comments and rejects blank or oversized content", () => {
    expect(normalizeNetworkPostComment({ body: "  Helpful answer. " }))
      .toEqual({ body: "Helpful answer." });
    expect(() => normalizeNetworkPostComment({ body: " " }))
      .toThrow(NetworkPostValidationError);
    expect(() => normalizeNetworkPostComment({ body: "c".repeat(2001) }))
      .toThrow(NetworkPostValidationError);
  });
});

describe("network post persistence", () => {
  it("stores the authenticated author and derives industry from the user profile", async () => {
    const user = {
      id: "student-id",
      firstName: "Sam",
      lastName: "Student",
      role: "student",
      profile: {
        majorProgram: { name: "Computer Science, B.S." },
        desiredCareer: { name: "Software Developer / Engineer" },
        yearClassification: "Junior"
      }
    };
    const prisma = createPrisma(user);
    prisma.networkPost.create.mockImplementation(async ({ data }) => ({
      ...data,
      id: "post-id",
      createdAt: new Date("2026-12-07T21:00:00Z"),
      _count: { likes: 0 },
      likes: [],
      author: {
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        profile: user.profile
      }
    }));

    const result = await createNetworkPost(prisma, "ab".repeat(32), {
      ...validPost,
      industry: "client supplied value"
    });

    expect(prisma.networkPost.create.mock.calls[0][0].data).toMatchObject({
      ...validPost,
      authorId: "student-id",
      industry: "Software Developer / Engineer"
    });
    expect(result.creator).toEqual({
      name: "Sam Student",
      role: "student",
      details: "Computer Science, B.S. · Junior"
    });
    expect(result).toMatchObject({ likeCount: 0, likedByCurrentUser: false });
  });

  it("lists recent posts with creator details and rejects signed-out visitors", async () => {
    const user = {
      id: "teacher-id",
      firstName: "Renee",
      lastName: "Lee",
      role: "teacher"
    };
    const prisma = createPrisma(user);
    prisma.networkPost.findMany.mockResolvedValue([{
      id: "post-id",
      ...validPost,
      industry: "Education",
      createdAt: new Date("2026-12-07T21:00:00Z"),
      _count: { likes: 3, comments: 2 },
      likes: [{ userId: "teacher-id" }],
      author: {
        firstName: "Renee",
        lastName: "Lee",
        role: "teacher",
        profile: {
          school: "UNC Charlotte",
          majorProgram: { name: "Computer Science, B.S." }
        }
      }
    }]);

    await expect(listNetworkPosts(prisma, "cd".repeat(32))).resolves.toMatchObject([{
      id: "post-id",
      creator: {
        name: "Renee Lee",
        role: "teacher",
        details: "UNC Charlotte · Computer Science, B.S."
      },
      likeCount: 3,
      likedByCurrentUser: true,
      commentCount: 2
    }]);
    expect(prisma.networkPost.findMany.mock.calls[0][0].select.likes.where)
      .toEqual({ userId: "teacher-id" });
    await expect(listNetworkPosts(prisma, null))
      .rejects.toMatchObject({ statusCode: 401 });
  });

  it("uses the selected role-based industry labels for teachers and employers", () => {
    expect(getIndustry({ role: "teacher" })).toBe("Education");
    expect(getIndustry({ role: "employer" })).toBe("Technology");
    expect(getCreatorDetails({
      role: "employer",
      profile: { organization: "Sherpa Labs", jobTitle: "Talent Partner" }
    })).toBe("Sherpa Labs · Talent Partner");
  });

  it("blocks posts until the required role-specific profile details are saved", async () => {
    const prisma = createPrisma({
      id: "employer-id",
      role: "employer",
      profile: { organization: "Sherpa Labs" }
    });

    await expect(createNetworkPost(prisma, "ab".repeat(32), validPost))
      .rejects.toMatchObject({
        statusCode: 400,
        message: "Complete the required details in your profile before creating a post."
      });
    expect(prisma.networkPost.create).not.toHaveBeenCalled();
  });
});

describe("community post comments", () => {
  const creatorComment = {
    id: "creator-comment",
    authorId: "creator-id",
    body: "I created this post.",
    createdAt: new Date("2026-12-07T21:00:00Z"),
    _count: { likes: 0 },
    likes: [],
    author: { firstName: "Post", lastName: "Creator" }
  };
  const memberComment = {
    id: "member-comment",
    authorId: "member-id",
    body: "Here is an answer.",
    createdAt: new Date("2026-12-07T21:01:00Z"),
    _count: { likes: 2 },
    likes: [{ userId: "member-id" }],
    author: { firstName: "Community", lastName: "Member" }
  };

  it("lists comments in chronological order and labels only the post creator", async () => {
    const prisma = createPrisma({ id: "member-id" });
    prisma.networkPost.findUnique.mockResolvedValue({
      id: "post-id",
      authorId: "creator-id"
    });
    prisma.networkPostComment.findMany.mockResolvedValue([memberComment, creatorComment]);
    prisma.networkPostComment.count.mockResolvedValue(2);

    await expect(listNetworkPostComments(prisma, "ab".repeat(32), "post-id"))
      .resolves.toEqual({
        comments: [
          {
            id: "creator-comment",
            body: "I created this post.",
            createdAt: creatorComment.createdAt,
            authorName: "Post Creator",
            isCreator: true,
            likeCount: 0,
            likedByCurrentUser: false
          },
          {
            id: "member-comment",
            body: "Here is an answer.",
            createdAt: memberComment.createdAt,
            authorName: "Community Member",
            isCreator: false,
            likeCount: 2,
            likedByCurrentUser: true
          }
        ],
        total: 2
      });
    expect(prisma.networkPostComment.findMany.mock.calls[0][0].take).toBe(100);
  });

  it("creates comments with server-bound authorship and rejects missing posts or sessions", async () => {
    const creator = {
      id: "creator-id",
      firstName: "Post",
      lastName: "Creator"
    };
    const prisma = createPrisma(creator);
    prisma.networkPost.findUnique.mockResolvedValue({
      id: "post-id",
      authorId: "creator-id"
    });
    prisma.networkPostComment.create.mockImplementation(async ({ data }) => ({
      id: "new-comment",
      ...data,
      createdAt: new Date("2026-12-07T21:02:00Z"),
      _count: { likes: 0 },
      likes: [],
      author: { firstName: creator.firstName, lastName: creator.lastName }
    }));
    prisma.networkPostComment.count.mockResolvedValue(1);

    await expect(createNetworkPostComment(
      prisma,
      "ab".repeat(32),
      "post-id",
      { body: "  A creator reply. ", authorId: "forged-author" }
    )).resolves.toMatchObject({
      comment: {
        id: "new-comment",
        body: "A creator reply.",
        authorName: "Post Creator",
        isCreator: true,
        likeCount: 0,
        likedByCurrentUser: false
      },
      commentCount: 1
    });
    expect(prisma.networkPostComment.create.mock.calls[0][0].data).toEqual({
      body: "A creator reply.",
      postId: "post-id",
      authorId: "creator-id"
    });

    prisma.networkPost.findUnique.mockResolvedValue(null);
    await expect(createNetworkPostComment(prisma, "ab".repeat(32), "missing", {
      body: "A reply."
    })).rejects.toMatchObject({ statusCode: 404 });
    await expect(createNetworkPostComment(prisma, null, "post-id", {
      body: "A reply."
    })).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe("community comment likes", () => {
  it("adds and removes a per-user like and returns the count", async () => {
    const user = { id: "member-id" };
    const prisma = createPrisma(user);
    prisma.networkPostComment.findUnique.mockResolvedValue({ id: "comment-id" });
    prisma.networkPostCommentLike.count.mockResolvedValueOnce(2).mockResolvedValueOnce(1);

    await expect(setNetworkPostCommentLike(prisma, "ab".repeat(32), "comment-id", true))
      .resolves.toEqual({ commentId: "comment-id", liked: true, likeCount: 2 });
    expect(prisma.networkPostCommentLike.upsert).toHaveBeenCalledWith({
      where: { commentId_userId: { commentId: "comment-id", userId: "member-id" } },
      create: { commentId: "comment-id", userId: "member-id" },
      update: { userId: "member-id" }
    });

    await expect(setNetworkPostCommentLike(prisma, "ab".repeat(32), "comment-id", false))
      .resolves.toEqual({ commentId: "comment-id", liked: false, likeCount: 1 });
    expect(prisma.networkPostCommentLike.deleteMany).toHaveBeenCalledWith({
      where: { commentId: "comment-id", userId: "member-id" }
    });

    prisma.networkPostComment.findUnique.mockResolvedValue(null);
    await expect(setNetworkPostCommentLike(prisma, "ab".repeat(32), "missing", true))
      .rejects.toBeInstanceOf(NetworkPostCommentNotFoundError);
    await expect(setNetworkPostCommentLike(prisma, null, "comment-id", true))
      .rejects.toMatchObject({ statusCode: 401 });
  });
});

describe("community post likes", () => {
  it("adds a like once per signed-in user and returns the total count", async () => {
    const user = { id: "student-id" };
    const prisma = createPrisma(user);
    prisma.networkPost.findUnique.mockResolvedValue({ id: "post-id" });
    prisma.networkPostLike.count.mockResolvedValue(2);

    await expect(setNetworkPostLike(prisma, "ab".repeat(32), "post-id", true))
      .resolves.toEqual({ postId: "post-id", liked: true, likeCount: 2 });
    expect(prisma.networkPostLike.upsert).toHaveBeenCalledWith({
      where: { postId_userId: { postId: "post-id", userId: "student-id" } },
      create: { postId: "post-id", userId: "student-id" },
      update: { userId: "student-id" }
    });
  });

  it("removes the current user's like and rejects missing posts or signed-out users", async () => {
    const user = { id: "student-id" };
    const prisma = createPrisma(user);
    prisma.networkPost.findUnique.mockResolvedValue({ id: "post-id" });
    prisma.networkPostLike.count.mockResolvedValue(1);

    await expect(setNetworkPostLike(prisma, "ab".repeat(32), "post-id", false))
      .resolves.toEqual({ postId: "post-id", liked: false, likeCount: 1 });
    expect(prisma.networkPostLike.deleteMany).toHaveBeenCalledWith({
      where: { postId: "post-id", userId: "student-id" }
    });

    prisma.networkPost.findUnique.mockResolvedValue(null);
    await expect(setNetworkPostLike(prisma, "ab".repeat(32), "missing-post", true))
      .rejects.toMatchObject({ statusCode: 404 });
    await expect(setNetworkPostLike(prisma, null, "post-id", true))
      .rejects.toMatchObject({ statusCode: 401 });
  });
});
