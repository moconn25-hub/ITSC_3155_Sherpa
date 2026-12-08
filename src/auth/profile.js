const { getSession, SigninError } = require("./signin");

const yearClassifications = ["Freshman", "Sophomore", "Junior", "Senior", "Graduate", "Doctoral"];
const maxProfilePictureBytes = 2 * 1024 * 1024;
const profilePictureTypes = new Map([
  ["image/jpeg", (buffer) => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff],
  ["image/png", (buffer) => buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))],
  ["image/webp", (buffer) => buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP"]
]);

class ProfileDetailsValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ProfileDetailsValidationError";
    this.statusCode = 400;
  }
}

class ProfilePictureValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ProfilePictureValidationError";
    this.statusCode = 400;
  }
}

class ProfilePictureNotFoundError extends Error {
  constructor() {
    super("No profile picture has been uploaded.");
    this.name = "ProfilePictureNotFoundError";
    this.statusCode = 404;
  }
}

function parseProfilePicture(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      typeof input.image !== "string") {
    throw new ProfilePictureValidationError("Choose a profile picture to upload.");
  }
  if (input.image.length > Math.ceil(maxProfilePictureBytes * 4 / 3) + 128) {
    throw new ProfilePictureValidationError("Profile pictures must be 2 MB or smaller.");
  }

  const match = input.image.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) {
    throw new ProfilePictureValidationError("Upload a JPEG, PNG, or WebP image.");
  }
  const [, mimeType, encodedImage] = match;
  const image = Buffer.from(encodedImage, "base64");
  if (
    image.length === 0 ||
    image.length > maxProfilePictureBytes ||
    image.toString("base64") !== encodedImage ||
    !profilePictureTypes.get(mimeType)(image)
  ) {
    throw new ProfilePictureValidationError(
      "The selected file is not a valid JPEG, PNG, or WebP image under 2 MB."
    );
  }
  return { image, mimeType };
}

function requiredText(value, label, maxLength) {
  if (typeof value !== "string") {
    throw new ProfileDetailsValidationError(`${label} is required.`);
  }
  const text = value.trim();
  if (!text || text.length > maxLength) {
    throw new ProfileDetailsValidationError(
      `${label} must be between 1 and ${maxLength} characters.`
    );
  }
  return text;
}

function normalizeProfileDetails(role, input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ProfileDetailsValidationError("Submit valid profile details.");
  }

  if (role === "student") {
    const yearClassification = requiredText(
      input.yearClassification,
      "Year classification",
      30
    );
    if (!yearClassifications.includes(yearClassification)) {
      throw new ProfileDetailsValidationError("Choose a valid year classification.");
    }
    return { yearClassification };
  }

  if (role === "teacher") {
    return {
      school: requiredText(input.school, "School", 120),
      concentration: requiredText(input.concentration, "Concentration", 120)
    };
  }

  if (role === "employer") {
    return {
      organization: requiredText(input.organization, "Organization", 120),
      jobTitle: requiredText(input.jobTitle, "Role", 120)
    };
  }

  throw new ProfileDetailsValidationError("This account cannot update profile details.");
}

async function updateProfileDetails(prisma, token, input) {
  const session = await getSession(prisma, token);
  if (!session) {
    throw new SigninError("Please sign in to update your profile.", 401);
  }

  const details = normalizeProfileDetails(session.user.role, input);
  let profileData = details;
  if (session.user.role === "teacher") {
    const concentration = await prisma.program.findUnique({
      where: { name: details.concentration },
      select: { id: true }
    });
    if (!concentration) {
      throw new ProfileDetailsValidationError("Choose a valid teaching concentration.");
    }
    profileData = {
      school: details.school,
      majorProgramId: concentration.id
    };
  }

  return prisma.profile.upsert({
    where: { userId: session.user.id },
    create: { userId: session.user.id, ...profileData },
    update: profileData,
    select: {
      yearClassification: true,
      school: true,
      organization: true,
      jobTitle: true,
      majorProgram: { select: { name: true } },
      desiredCareer: { select: { name: true } }
    }
  });
}

async function saveProfilePicture(prisma, token, input) {
  const session = await getSession(prisma, token);
  if (!session) {
    throw new SigninError("Please sign in to update your profile.", 401);
  }
  const { image, mimeType } = parseProfilePicture(input);
  await prisma.profile.upsert({
    where: { userId: session.user.id },
    create: {
      userId: session.user.id,
      profilePicture: image,
      profilePictureMimeType: mimeType
    },
    update: {
      profilePicture: image,
      profilePictureMimeType: mimeType
    }
  });
}

async function getProfilePicture(prisma, token) {
  const session = await getSession(prisma, token);
  if (!session) {
    throw new SigninError("Please sign in to view your profile picture.", 401);
  }
  const profile = await prisma.profile.findUnique({
    where: { userId: session.user.id },
    select: { profilePicture: true, profilePictureMimeType: true }
  });
  if (!profile?.profilePicture || !profile.profilePictureMimeType) {
    throw new ProfilePictureNotFoundError();
  }
  return {
    image: Buffer.from(profile.profilePicture),
    mimeType: profile.profilePictureMimeType
  };
}

module.exports = {
  ProfileDetailsValidationError,
  ProfilePictureNotFoundError,
  ProfilePictureValidationError,
  getProfilePicture,
  normalizeProfileDetails,
  parseProfilePicture,
  saveProfilePicture,
  updateProfileDetails,
  yearClassifications
};
