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

function getIndustry(user) {
  if (user.role === "student") {
    return user.profile?.desiredCareer?.name || "Computer Science";
  }
  return roleIndustries[user.role] || "Computer Science";
}

function postPayload(post) {
  return {
    id: post.id,
    subject: post.subject,
    title: post.title,
    body: post.body,
    createdAt: post.createdAt,
    creator: {
      name: `${post.author.firstName} ${post.author.lastName}`,
      role: post.author.role,
      industry: post.industry
    }
  };
}

async function requireSession(prisma, token) {
  const session = await getSession(prisma, token);
  if (!session) {
    throw new SigninError("Please sign in to use community posts.", 401);
  }
  return session;
}

async function listNetworkPosts(prisma, token) {
  await requireSession(prisma, token);
  const posts = await prisma.networkPost.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      subject: true,
      title: true,
      body: true,
      industry: true,
      createdAt: true,
      author: {
        select: { firstName: true, lastName: true, role: true }
      }
    }
  });
  return posts.map(postPayload);
}

async function createNetworkPost(prisma, token, input) {
  const session = await requireSession(prisma, token);
  const post = normalizeNetworkPost(input);
  const createdPost = await prisma.networkPost.create({
    data: {
      ...post,
      industry: getIndustry(session.user),
      authorId: session.user.id
    },
    select: {
      id: true,
      subject: true,
      title: true,
      body: true,
      industry: true,
      createdAt: true,
      author: {
        select: { firstName: true, lastName: true, role: true }
      }
    }
  });
  return postPayload(createdPost);
}

module.exports = {
  NetworkPostValidationError,
  createNetworkPost,
  getIndustry,
  listNetworkPosts,
  normalizeNetworkPost
};
