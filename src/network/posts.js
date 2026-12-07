const { getSession, SigninError } = require("../auth/signin");

const roleIndustries = {
  teacher: "Education",
  employer: "Technology"
};

class NetworkPostValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "NetworkPostValidationError";
    this.statusCode = 400;
  }
}

class NetworkPostNotFoundError extends Error {
  constructor() {
    super("This community post could not be found.");
    this.name = "NetworkPostNotFoundError";
    this.statusCode = 404;
  }
}

class NetworkPostCommentNotFoundError extends Error {
  constructor() {
    super("This comment could not be found.");
    this.name = "NetworkPostCommentNotFoundError";
    this.statusCode = 404;
  }
}

function requiredText(value, label, maxLength) {
  if (typeof value !== "string") {
    throw new NetworkPostValidationError(`${label} is required.`);
  }

  const text = value.trim();
  if (!text || text.length > maxLength) {
    throw new NetworkPostValidationError(
      `${label} must be between 1 and ${maxLength} characters.`
    );
  }
  return text;
}

function normalizeNetworkPost(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new NetworkPostValidationError("Submit valid post details.");
  }

  return {
    subject: requiredText(input.subject, "Subject", 80),
    title: requiredText(input.title, "Title", 140),
    body: requiredText(input.body, "Body", 5000)
  };
}

function normalizeNetworkPostComment(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new NetworkPostValidationError("Submit a valid comment.");
  }

  return { body: requiredText(input.body, "Comment", 2000) };
}

function getIndustry(user) {
  if (user.role === "student") {
    return user.profile?.desiredCareer?.name || "Computer Science";
  }
  return roleIndustries[user.role] || "Computer Science";
}

function getCreatorDetails(user) {
  const profile = user.profile || {};
  const detailsByRole = {
    student: [profile.majorProgram?.name, profile.yearClassification],
    teacher: [profile.school, profile.majorProgram?.name],
    employer: [profile.organization, profile.jobTitle]
  };
  const details = detailsByRole[user.role];
  return details ? details.filter((value) => typeof value === "string" && value.trim()).join(" · ") : "";
}

function hasRequiredCreatorDetails(user) {
  const profile = user.profile || {};
  if (user.role === "student") {
    return Boolean(profile.majorProgram?.name && profile.yearClassification);
  }
  if (user.role === "teacher") {
    return Boolean(profile.school && profile.majorProgram?.name);
  }
  if (user.role === "employer") {
    return Boolean(profile.organization && profile.jobTitle);
  }
  return false;
}

function postPayload(post) {
  return {
    id: post.id,
    subject: post.subject,
    title: post.title,
    body: post.body,
    createdAt: post.createdAt,
    likeCount: post._count?.likes ?? 0,
    likedByCurrentUser: Boolean(post.likes?.length),
    commentCount: post._count?.comments ?? 0,
    creator: {
      name: `${post.author.firstName} ${post.author.lastName}`,
      role: post.author.role,
      details: getCreatorDetails(post.author) || post.industry || "Profile details not provided"
    }
  };
}

function postSelect(userId) {
  return {
    id: true,
    subject: true,
    title: true,
    body: true,
    industry: true,
    createdAt: true,
    _count: { select: { likes: true, comments: true } },
    likes: {
      where: { userId },
      select: { userId: true }
    },
    author: {
      select: {
        firstName: true,
        lastName: true,
        role: true,
        profile: {
          select: {
            yearClassification: true,
            school: true,
            organization: true,
            jobTitle: true,
            majorProgram: { select: { name: true } }
          }
        }
      }
    }
  };
}

function commentPayload(comment, postAuthorId) {
  return {
    id: comment.id,
    body: comment.body,
    createdAt: comment.createdAt,
    authorName: `${comment.author.firstName} ${comment.author.lastName}`,
    isCreator: comment.authorId === postAuthorId,
    likeCount: comment._count?.likes ?? 0,
    likedByCurrentUser: Boolean(comment.likes?.length)
  };
}

function normalizePostId(postId) {
  if (typeof postId !== "string" || !postId.trim() || postId.length > 128) {
    throw new NetworkPostNotFoundError();
  }
  return postId.trim();
}

async function findNetworkPost(prisma, postId) {
  const post = await prisma.networkPost.findUnique({
    where: { id: postId },
    select: { id: true, authorId: true }
  });
  if (!post) {
    throw new NetworkPostNotFoundError();
  }
  return post;
}

function normalizeCommentId(commentId) {
  if (typeof commentId !== "string" || !commentId.trim() || commentId.length > 128) {
    throw new NetworkPostCommentNotFoundError();
  }
  return commentId.trim();
}

async function findNetworkPostComment(prisma, commentId) {
  const comment = await prisma.networkPostComment.findUnique({
    where: { id: commentId },
    select: { id: true }
  });
  if (!comment) {
    throw new NetworkPostCommentNotFoundError();
  }
  return comment;
}

async function requireSession(prisma, token) {
  const session = await getSession(prisma, token);
  if (!session) {
    throw new SigninError("Please sign in to use community posts.", 401);
  }
  return session;
}

async function listNetworkPosts(prisma, token) {
  const session = await requireSession(prisma, token);
  const posts = await prisma.networkPost.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    select: postSelect(session.user.id)
  });
  return posts.map(postPayload);
}

async function createNetworkPost(prisma, token, input) {
  const session = await requireSession(prisma, token);
  if (!hasRequiredCreatorDetails(session.user)) {
    throw new NetworkPostValidationError(
      "Complete the required details in your profile before creating a post."
    );
  }
  const post = normalizeNetworkPost(input);
  const createdPost = await prisma.networkPost.create({
    data: {
      ...post,
      industry: getIndustry(session.user),
      authorId: session.user.id
    },
    select: postSelect(session.user.id)
  });
  return postPayload(createdPost);
}

async function setNetworkPostLike(prisma, token, postId, liked) {
  const session = await requireSession(prisma, token);
  const normalizedPostId = normalizePostId(postId);
  await findNetworkPost(prisma, normalizedPostId);

  const likeWhere = { postId_userId: { postId: normalizedPostId, userId: session.user.id } };
  if (liked) {
    await prisma.networkPostLike.upsert({
      where: likeWhere,
      create: { postId: normalizedPostId, userId: session.user.id },
      update: { userId: session.user.id }
    });
  } else {
    await prisma.networkPostLike.deleteMany({
      where: { postId: normalizedPostId, userId: session.user.id }
    });
  }

  const likeCount = await prisma.networkPostLike.count({
    where: { postId: normalizedPostId }
  });
  return { postId: normalizedPostId, liked, likeCount };
}

async function listNetworkPostComments(prisma, token, postId) {
  const session = await requireSession(prisma, token);
  const normalizedPostId = normalizePostId(postId);
  const post = await findNetworkPost(prisma, normalizedPostId);
  const where = { postId: normalizedPostId };
  const [comments, total] = await Promise.all([
    prisma.networkPostComment.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
      select: {
        id: true,
        authorId: true,
        body: true,
        createdAt: true,
        _count: { select: { likes: true } },
        likes: {
          where: { userId: session.user.id },
          select: { userId: true }
        },
        author: { select: { firstName: true, lastName: true } }
      }
    }),
    prisma.networkPostComment.count({ where })
  ]);
  return {
    comments: comments.reverse().map((comment) => commentPayload(comment, post.authorId)),
    total
  };
}

async function createNetworkPostComment(prisma, token, postId, input) {
  const session = await requireSession(prisma, token);
  const normalizedPostId = normalizePostId(postId);
  const post = await findNetworkPost(prisma, normalizedPostId);
  const comment = normalizeNetworkPostComment(input);
  const createdComment = await prisma.networkPostComment.create({
    data: {
      ...comment,
      postId: normalizedPostId,
      authorId: session.user.id
    },
    select: {
      id: true,
      authorId: true,
      body: true,
      createdAt: true,
      _count: { select: { likes: true } },
      likes: {
        where: { userId: session.user.id },
        select: { userId: true }
      },
      author: { select: { firstName: true, lastName: true } }
    }
  });
  const commentCount = await prisma.networkPostComment.count({
    where: { postId: normalizedPostId }
  });
  return {
    comment: commentPayload(createdComment, post.authorId),
    commentCount
  };
}

async function setNetworkPostCommentLike(prisma, token, commentId, liked) {
  const session = await requireSession(prisma, token);
  const normalizedCommentId = normalizeCommentId(commentId);
  await findNetworkPostComment(prisma, normalizedCommentId);

  if (liked) {
    await prisma.networkPostCommentLike.upsert({
      where: {
        commentId_userId: {
          commentId: normalizedCommentId,
          userId: session.user.id
        }
      },
      create: {
        commentId: normalizedCommentId,
        userId: session.user.id
      },
      update: { userId: session.user.id }
    });
  } else {
    await prisma.networkPostCommentLike.deleteMany({
      where: { commentId: normalizedCommentId, userId: session.user.id }
    });
  }

  const likeCount = await prisma.networkPostCommentLike.count({
    where: { commentId: normalizedCommentId }
  });
  return { commentId: normalizedCommentId, liked, likeCount };
}

module.exports = {
  NetworkPostCommentNotFoundError,
  NetworkPostNotFoundError,
  NetworkPostValidationError,
  createNetworkPost,
  createNetworkPostComment,
  getCreatorDetails,
  getIndustry,
  hasRequiredCreatorDetails,
  listNetworkPostComments,
  listNetworkPosts,
  normalizeNetworkPostComment,
  normalizeNetworkPost,
  setNetworkPostCommentLike,
  setNetworkPostLike
};
