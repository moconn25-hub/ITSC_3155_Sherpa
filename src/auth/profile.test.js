import { describe, expect, it, vi } from "vitest";
import profileModule from "./profile.js";

const {
  ProfileDetailsValidationError,
  ProfilePictureValidationError,
  getProfilePicture,
  normalizeProfileDetails,
  parseProfilePicture,
  saveProfilePicture,
  updateProfileDetails
} = profileModule;

describe("normalizeProfileDetails", () => {
  it("normalizes the profile fields required for each role", () => {
    expect(normalizeProfileDetails("student", { yearClassification: " Junior " }))
      .toEqual({ yearClassification: "Junior" });
    expect(normalizeProfileDetails("student", { yearClassification: "Doctoral" }))
      .toEqual({ yearClassification: "Doctoral" });
    expect(normalizeProfileDetails("teacher", {
      school: " UNC Charlotte ",
      concentration: " Computer Science, B.S. "
    })).toEqual({
      school: "UNC Charlotte",
      concentration: "Computer Science, B.S."
    });
    expect(normalizeProfileDetails("employer", {
      organization: " Sherpa Labs ",
      jobTitle: " Talent Partner "
    })).toEqual({
      organization: "Sherpa Labs",
      jobTitle: "Talent Partner"
    });
  });

  it("rejects incomplete or unsupported profile updates", () => {
    expect(() => normalizeProfileDetails("student", { yearClassification: "Alumni" }))
      .toThrow(ProfileDetailsValidationError);
    expect(() => normalizeProfileDetails("teacher", { school: "UNC Charlotte" }))
      .toThrow(ProfileDetailsValidationError);
    expect(() => normalizeProfileDetails("unknown", {}))
      .toThrow(ProfileDetailsValidationError);
  });
});

describe("updateProfileDetails", () => {
  it("saves a teacher's school and catalog-backed concentration", async () => {
    const token = "ab".repeat(32);
    const prisma = {
      authSession: {
        findUnique: vi.fn().mockResolvedValue({
          id: "session-id",
          expiresAt: new Date("2099-01-01T00:00:00Z"),
          user: { id: "teacher-id", role: "teacher" }
        })
      },
      program: { findUnique: vi.fn().mockResolvedValue({ id: "program-id" }) },
      profile: { upsert: vi.fn().mockResolvedValue({ school: "UNC Charlotte" }) }
    };

    await expect(updateProfileDetails(prisma, token, {
      school: "UNC Charlotte",
      concentration: "Computer Science, B.S."
    })).resolves.toEqual({ school: "UNC Charlotte" });
    expect(prisma.profile.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: "teacher-id" },
      create: {
        userId: "teacher-id",
        school: "UNC Charlotte",
        majorProgramId: "program-id"
      },
      update: {
        school: "UNC Charlotte",
        majorProgramId: "program-id"
      }
    }));
  });

  it("rejects updates without an authenticated session", async () => {
    const prisma = {
      authSession: { findUnique: vi.fn().mockResolvedValue(null) },
      profile: { upsert: vi.fn() }
    };
    await expect(updateProfileDetails(prisma, "ab".repeat(32), {
      organization: "Sherpa Labs",
      jobTitle: "Talent Partner"
    })).rejects.toMatchObject({ statusCode: 401 });
    expect(prisma.profile.upsert).not.toHaveBeenCalled();
  });
});

describe("profile pictures", () => {
  const pngDataUrl = `data:image/png;base64,${Buffer.from([
    137, 80, 78, 71, 13, 10, 26, 10
  ]).toString("base64")}`;

  it("accepts supported image signatures and rejects mismatched or oversized uploads", () => {
    expect(parseProfilePicture({ image: pngDataUrl })).toMatchObject({
      mimeType: "image/png",
      image: expect.any(Buffer)
    });
    expect(() => parseProfilePicture({
      image: pngDataUrl.replace("image/png", "image/jpeg")
    })).toThrow(ProfilePictureValidationError);
    expect(() => parseProfilePicture({ image: `data:image/png;base64,${"A".repeat(3000000)}` }))
      .toThrow("2 MB");
  });

  it("persists an authenticated profile picture and returns it for the same account", async () => {
    const token = "cd".repeat(32);
    const savedImage = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const prisma = {
      authSession: {
        findUnique: vi.fn().mockResolvedValue({
          id: "session-id",
          expiresAt: new Date("2099-01-01T00:00:00Z"),
          user: { id: "student-id", role: "student" }
        })
      },
      profile: {
        upsert: vi.fn().mockResolvedValue({}),
        findUnique: vi.fn().mockResolvedValue({
          profilePicture: savedImage,
          profilePictureMimeType: "image/png"
        })
      }
    };

    await saveProfilePicture(prisma, token, { image: pngDataUrl });
    expect(prisma.profile.upsert).toHaveBeenCalledWith({
      where: { userId: "student-id" },
      create: {
        userId: "student-id",
        profilePicture: savedImage,
        profilePictureMimeType: "image/png"
      },
      update: {
        profilePicture: savedImage,
        profilePictureMimeType: "image/png"
      }
    });
    await expect(getProfilePicture(prisma, token)).resolves.toEqual({
      image: savedImage,
      mimeType: "image/png"
    });
  });
});
