import { describe, expect, it, vi } from "vitest";
import postsModule from "./posts.js";

const {
  NetworkPostValidationError,
  createNetworkPost,
  getIndustry,
  listNetworkPosts,
  normalizeNetworkPost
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
      findMany: vi.fn()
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
});

describe("network post persistence", () => {
  it("stores the authenticated author and derives industry from the user profile", async () => {
    const user = {
      id: "student-id",
      firstName: "Sam",
      lastName: "Student",
      role: "student",
      profile: { desiredCareer: { name: "Software Developer / Engineer" } }
    };
    const prisma = createPrisma(user);
    prisma.networkPost.create.mockImplementation(async ({ data }) => ({
      ...data,
      id: "post-id",
      createdAt: new Date("2026-12-07T21:00:00Z"),
      author: { firstName: user.firstName, lastName: user.lastName, role: user.role }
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
      industry: "Software Developer / Engineer"
    });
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
      author: { firstName: "Renee", lastName: "Lee", role: "teacher" }
    }]);

    await expect(listNetworkPosts(prisma, "cd".repeat(32))).resolves.toMatchObject([{
      id: "post-id",
      creator: { name: "Renee Lee", role: "teacher", industry: "Education" }
    }]);
    await expect(listNetworkPosts(prisma, null))
      .rejects.toMatchObject({ statusCode: 401 });
  });

  it("uses the selected role-based industry labels for teachers and employers", () => {
    expect(getIndustry({ role: "teacher" })).toBe("Education");
    expect(getIndustry({ role: "employer" })).toBe("Technology");
  });
});
