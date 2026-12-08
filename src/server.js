require("dotenv").config();

const http = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const prisma = require("./data/prisma");
const { createSignup, SignupValidationError, DuplicateEmailError } = require("./auth/signup");
const {
  ProfileDetailsValidationError,
  ProfilePictureNotFoundError,
  ProfilePictureValidationError,
  getProfilePicture,
  saveProfilePicture,
  updateProfileDetails
} = require("./auth/profile");
const {
  getSession,
  setCourseCompletion,
  signIn,
  signOut,
  SigninError
} = require("./auth/signin");
const {
  SchoolEmailVerificationError,
  requestSchoolEmailSignInCode,
  requestSchoolEmailVerification,
  verifySchoolEmailSignInCode,
  verifySchoolEmailCode
} = require("./auth/school-email-verification");
const { sendSchoolEmailCode } = require("./email");
const {
  getCourseQuiz,
  QuizError,
  startCourseQuiz,
  submitCourseQuiz
} = require("./roadmap/quiz");
const {
  CourseReviewNotFoundError,
  CourseReviewValidationError,
  getCourseReviewDetails,
  listCourseReviews,
  submitCourseReview
} = require("./courses/reviews");
const {
  CourseVerificationError,
  decideCourseCompletionVerification,
  getPendingCourseVerificationEvidence,
  isCourseVerificationAdmin,
  listPendingCourseVerifications,
  submitCourseCompletionProof
} = require("./courses/verification");
const {
  NetworkPostCommentNotFoundError,
  NetworkPostNotFoundError,
  NetworkPostValidationError,
  createNetworkPost,
  createNetworkPostComment,
  listNetworkPostComments,
  listNetworkPosts,
  setNetworkPostCommentLike,
  setNetworkPostLike
} = require("./network/posts");

const root = path.resolve(__dirname, "..");
const port = Number(process.env.PORT) || 3000;
const maxRequestBytes = 16 * 1024;
const maxProfilePictureRequestBytes = 3 * 1024 * 1024;
const maxCourseProofRequestBytes = 7 * 1024 * 1024;
const publicFiles = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/Course.html": ["Course.html", "text/html; charset=utf-8"],
  "/Quiz.html": ["Quiz.html", "text/html; charset=utf-8"],
  "/Signin.html": ["Signin.html", "text/html; charset=utf-8"],
  "/course-verifications.html": ["course-verifications.html", "text/html; charset=utf-8"],
  "/course-verifications.js": ["course-verifications.js", "text/javascript; charset=utf-8"],
  "/course-verifications.css": ["course-verifications.css", "text/css; charset=utf-8"],
  "/course.js": ["course.js", "text/javascript; charset=utf-8"],
  "/quiz.js": ["quiz.js", "text/javascript; charset=utf-8"],
  "/course-detail.css": ["course-detail.css", "text/css; charset=utf-8"],
  "/quiz.css": ["quiz.css", "text/css; charset=utf-8"],
  "/quiz-assets/ios-signal.svg": ["quiz-assets/ios-signal.svg", "image/svg+xml; charset=utf-8"],
  "/quiz-assets/ios-wifi.svg": ["quiz-assets/ios-wifi.svg", "image/svg+xml; charset=utf-8"],
  "/quiz-assets/ios-battery.svg": ["quiz-assets/ios-battery.svg", "image/svg+xml; charset=utf-8"],
  "/quiz-assets/close.svg": ["quiz-assets/close.svg", "image/svg+xml; charset=utf-8"],
  "/quiz-assets/course.svg": ["quiz-assets/course.svg", "image/svg+xml; charset=utf-8"],
  "/quiz-assets/selected-answer.svg": ["quiz-assets/selected-answer.svg", "image/svg+xml; charset=utf-8"],
  "/quiz-assets/chevron-left.svg": ["quiz-assets/chevron-left.svg", "image/svg+xml; charset=utf-8"],
  "/quiz-assets/chevron-right.svg": ["quiz-assets/chevron-right.svg", "image/svg+xml; charset=utf-8"],
  "/signin.css": ["signin.css", "text/css; charset=utf-8"],
  "/signin.js": ["signin.js", "text/javascript; charset=utf-8"],
  "/school-email-signin.js": ["school-email-signin.js", "text/javascript; charset=utf-8"],
  "/course-reviews.css": ["course-reviews.css", "text/css; charset=utf-8"],
  "/course-reviews.js": ["course-reviews.js", "text/javascript; charset=utf-8"],
  "/course-reviews.js": ["course-reviews.js", "text/javascript; charset=utf-8"],
  "/course-reviews.css": ["course-reviews.css", "text/css; charset=utf-8"],
  "/network.js": ["network.js", "text/javascript; charset=utf-8"],
  "/network.css": ["network.css", "text/css; charset=utf-8"],
  "/scroll-drag.js": ["scroll-drag.js", "text/javascript; charset=utf-8"],
  "/signup.js": ["signup.js", "text/javascript; charset=utf-8"]
};

function sendJson(response, statusCode, body, headers = {}) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    ...headers
  });
  response.end(JSON.stringify(body));
}

function getCookie(request, name) {
  const cookies = request.headers.cookie || "";
  for (const part of cookies.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) {
      continue;
    }
    return part.slice(separator + 1).trim();
  }
  return null;
}

function sessionCookie(token, maxAge) {
  const cookie = `sherpa_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
  return process.env.NODE_ENV === "production" ? `${cookie}; Secure` : cookie;
}

function sessionPayload(session) {
  if (!session) {
    return { error: "You are not signed in." };
  }
  const { user } = session;
  const result = {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    schoolEmailVerified: Boolean(user.emailVerifiedAt),
    isCourseVerificationAdmin: isCourseVerificationAdmin(
      user.email,
      process.env.COURSE_REVIEW_ADMIN_EMAILS
    )
  };
  result.profile = user.profile
    ? {
        ...user.profile,
        hasProfilePicture: Boolean(user.profile.profilePictureMimeType)
      }
    : null;
  if (result.profile) {
    delete result.profile.profilePictureMimeType;
  }
  if (user.role === "student") {
    result.roadmap = user.roadmap;
  }
  return { user: result };
}

async function readJson(request, maxBytes = maxRequestBytes) {
  if (!request.headers["content-type"]?.startsWith("application/json")) {
    const error = new Error("Send request details as JSON.");
    error.statusCode = 415;
    throw error;
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) {
      const error = new Error("Request body is too large.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Send valid JSON request details.");
    error.statusCode = 400;
    throw error;
  }
}

async function handleSignup(request, response) {
  try {
    const { user, token } = await createSignup(prisma, await readJson(request));
    sendJson(response, 201, { user }, {
      "Set-Cookie": sessionCookie(token, 7 * 24 * 60 * 60)
    });
  } catch (error) {
    if (error instanceof SignupValidationError || error instanceof DuplicateEmailError) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    if (error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Sign-up failed:", error);
    sendJson(response, 500, { error: "We could not create your account. Please try again later." });
  }
}

async function handleSignin(request, response) {
  try {
    const { token } = await signIn(prisma, await readJson(request));
    const session = await getSession(prisma, token);
    sendJson(response, 200, sessionPayload(session), {
      "Set-Cookie": sessionCookie(token, 7 * 24 * 60 * 60)
    });
  } catch (error) {
    if (error instanceof SigninError) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    if (error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Sign-in failed:", error);
    sendJson(response, 500, { error: "We could not sign you in. Please try again later." });
  }
}

async function handleSession(request, response) {
  const session = await getSession(prisma, getCookie(request, "sherpa_session"));
  if (!session) {
    sendJson(response, 401, { error: "You are not signed in." }, {
      "Set-Cookie": sessionCookie("", 0)
    });
    return;
  }
  sendJson(response, 200, sessionPayload(session));
}

async function handleSchoolEmailVerification(request, response, verifyCode) {
  try {
    const token = getCookie(request, "sherpa_session");
    const result = verifyCode
      ? await verifySchoolEmailCode(prisma, token, await readJson(request))
      : await requestSchoolEmailVerification(prisma, token, sendSchoolEmailCode);
    sendJson(response, 200, result);
  } catch (error) {
    if (
      error instanceof SigninError ||
      error instanceof SchoolEmailVerificationError ||
      error.statusCode
    ) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("School email verification failed:", error);
    sendJson(response, 500, { error: "We could not verify your university email." });
  }
}

async function handleSchoolEmailSignIn(request, response, verifyCode) {
  try {
    const input = await readJson(request);
    if (!verifyCode) {
      const result = await requestSchoolEmailSignInCode(
        prisma,
        input.email,
        sendSchoolEmailCode
      );
      sendJson(response, 200, result);
      return;
    }

    const { token } = await verifySchoolEmailSignInCode(prisma, input);
    const session = await getSession(prisma, token);
    if (!session) {
      throw new SigninError("We could not establish your sign-in session. Please try again.", 500);
    }
    sendJson(response, 200, sessionPayload(session), {
      "Set-Cookie": sessionCookie(token, 7 * 24 * 60 * 60)
    });
  } catch (error) {
    if (
      error instanceof SchoolEmailVerificationError ||
      error instanceof SigninError ||
      error.statusCode
    ) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("School email sign-in failed:", error);
    sendJson(response, 500, { error: "We could not sign you in with your school email." });
  }
}

async function handleProfileUpdate(request, response) {
  try {
    const profile = await updateProfileDetails(
      prisma,
      getCookie(request, "sherpa_session"),
      await readJson(request)
    );
    sendJson(response, 200, { profile });
  } catch (error) {
    if (error instanceof SigninError || error instanceof ProfileDetailsValidationError) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    if (error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Profile update failed:", error);
    sendJson(response, 500, { error: "We could not update your profile. Please try again later." });
  }
}

async function handleProfilePicture(request, response) {
  try {
    const token = getCookie(request, "sherpa_session");
    if (request.method === "GET") {
      const { image, mimeType } = await getProfilePicture(prisma, token);
      response.writeHead(200, {
        "Content-Type": mimeType,
        "Content-Length": image.length,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store"
      });
      response.end(image);
      return;
    }

    await saveProfilePicture(
      prisma,
      token,
      await readJson(request, maxProfilePictureRequestBytes)
    );
    sendJson(response, 200, { ok: true });
  } catch (error) {
    if (
      error instanceof SigninError ||
      error instanceof ProfilePictureNotFoundError ||
      error instanceof ProfilePictureValidationError ||
      error.statusCode
    ) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Profile picture request failed:", error);
    sendJson(response, 500, { error: "We could not load or save your profile picture." });
  }
}

async function handleNetworkPosts(request, response) {
  try {
    const token = getCookie(request, "sherpa_session");
    if (request.method === "GET") {
      const posts = await listNetworkPosts(prisma, token);
      sendJson(response, 200, { posts });
      return;
    }

    const post = await createNetworkPost(prisma, token, await readJson(request));
    sendJson(response, 201, { post });
  } catch (error) {
    if (
      error instanceof SigninError ||
      error instanceof NetworkPostValidationError ||
      error.statusCode
    ) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Network post request failed:", error);
    sendJson(response, 500, { error: "We could not load community posts." });
  }
}

async function handleCourseReviewCourses(request, response) {
  try {
    const result = await listCourseReviews(
      prisma,
      getCookie(request, "sherpa_session")
    );
    sendJson(response, 200, result);
  } catch (error) {
    if (error instanceof SigninError || error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Could not load course reviews:", error);
    sendJson(response, 500, { error: "We could not load course reviews." });
  }
}

async function handleCourseReviewDetails(request, response, courseId) {
  try {
    const course = await getCourseReviewDetails(
      prisma,
      getCookie(request, "sherpa_session"),
      courseId
    );
    sendJson(response, 200, { course });
  } catch (error) {
    if (
      error instanceof SigninError ||
      error instanceof CourseReviewNotFoundError ||
      error instanceof CourseReviewValidationError ||
      error.statusCode
    ) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Could not load course review details:", error);
    sendJson(response, 500, { error: "We could not load this course." });
  }
}

async function handleCourseReviewSubmit(request, response, courseId) {
  try {
    const course = await submitCourseReview(
      prisma,
      getCookie(request, "sherpa_session"),
      courseId,
      await readJson(request)
    );
    sendJson(response, 200, { course });
  } catch (error) {
    if (
      error instanceof SigninError ||
      error instanceof CourseReviewNotFoundError ||
      error instanceof CourseReviewValidationError ||
      error.statusCode
    ) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Could not save course review:", error);
    sendJson(response, 500, { error: "We could not save your course review." });
  }
}

async function handleCourseCompletionProof(request, response, courseId) {
  try {
    const result = await submitCourseCompletionProof(
      prisma,
      getCookie(request, "sherpa_session"),
      courseId,
      await readJson(request, maxCourseProofRequestBytes),
      process.env.COURSE_PROOF_ENCRYPTION_KEY
    );
    sendJson(response, 201, result);
  } catch (error) {
    if (
      error instanceof SigninError ||
      error instanceof CourseVerificationError ||
      error.statusCode
    ) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Course-completion proof submission failed:", error);
    sendJson(response, 500, { error: "We could not submit your course-completion proof." });
  }
}

async function handlePendingCourseVerifications(request, response) {
  try {
    const verifications = await listPendingCourseVerifications(
      prisma,
      getCookie(request, "sherpa_session"),
      process.env.COURSE_REVIEW_ADMIN_EMAILS
    );
    sendJson(response, 200, { verifications });
  } catch (error) {
    if (error instanceof SigninError || error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Could not load course-completion proofs:", error);
    sendJson(response, 500, { error: "We could not load course-completion proofs." });
  }
}

async function handleCourseVerificationEvidence(request, response, verificationId) {
  try {
    const evidence = await getPendingCourseVerificationEvidence(
      prisma,
      getCookie(request, "sherpa_session"),
      verificationId,
      process.env.COURSE_REVIEW_ADMIN_EMAILS,
      process.env.COURSE_PROOF_ENCRYPTION_KEY
    );
    response.writeHead(200, {
      "Content-Type": "application/pdf",
      "Content-Length": evidence.length,
      "Content-Disposition": "attachment; filename=\"course-completion-proof.pdf\"",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store"
    });
    response.end(evidence);
  } catch (error) {
    if (error instanceof SigninError || error instanceof CourseVerificationError || error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Could not load course-completion proof:", error);
    sendJson(response, 500, { error: "We could not load this course-completion proof." });
  }
}

async function handleCourseVerificationDecision(request, response, verificationId) {
  try {
    const body = await readJson(request);
    const result = await decideCourseCompletionVerification(
      prisma,
      getCookie(request, "sherpa_session"),
      verificationId,
      body && body.decision,
      process.env.COURSE_REVIEW_ADMIN_EMAILS
    );
    sendJson(response, 200, result);
  } catch (error) {
    if (error instanceof SigninError || error instanceof CourseVerificationError || error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Could not decide course-completion proof:", error);
    sendJson(response, 500, { error: "We could not update this course-completion proof." });
  }
}

async function handleNetworkPostLike(request, response, postId) {
  try {
    const liked = request.method === "PUT";
    const like = await setNetworkPostLike(
      prisma,
      getCookie(request, "sherpa_session"),
      postId,
      liked
    );
    sendJson(response, 200, { like });
  } catch (error) {
    if (
      error instanceof SigninError ||
      error instanceof NetworkPostNotFoundError ||
      error.statusCode
    ) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Network post like request failed:", error);
    sendJson(response, 500, { error: "We could not update this post's like." });
  }
}

async function handleNetworkPostComments(request, response, postId) {
  try {
    const token = getCookie(request, "sherpa_session");
    if (request.method === "GET") {
      const result = await listNetworkPostComments(prisma, token, postId);
      sendJson(response, 200, result);
      return;
    }

    const result = await createNetworkPostComment(
      prisma,
      token,
      postId,
      await readJson(request)
    );
    sendJson(response, 201, result);
  } catch (error) {
    if (
      error instanceof SigninError ||
      error instanceof NetworkPostNotFoundError ||
      error instanceof NetworkPostValidationError ||
      error.statusCode
    ) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Network post comments request failed:", error);
    sendJson(response, 500, { error: "We could not load community comments." });
  }
}

async function handleNetworkPostCommentLike(request, response, commentId) {
  try {
    const liked = request.method === "PUT";
    const like = await setNetworkPostCommentLike(
      prisma,
      getCookie(request, "sherpa_session"),
      commentId,
      liked
    );
    sendJson(response, 200, { like });
  } catch (error) {
    if (
      error instanceof SigninError ||
      error instanceof NetworkPostCommentNotFoundError ||
      error.statusCode
    ) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Network post comment like request failed:", error);
    sendJson(response, 500, { error: "We could not update this comment's like." });
  }
}

async function handleSignout(request, response) {
  await signOut(prisma, getCookie(request, "sherpa_session"));
  sendJson(response, 200, { ok: true }, {
    "Set-Cookie": sessionCookie("", 0)
  });
}

async function handleCourseCompletion(request, response, courseId) {
  try {
    const body = await readJson(request);
    await setCourseCompletion(
      prisma,
      getCookie(request, "sherpa_session"),
      courseId,
      body && typeof body === "object" ? body.completed : undefined
    );
    sendJson(response, 200, { ok: true });
  } catch (error) {
    if (error instanceof SigninError) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    if (error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }

    console.error("Could not update roadmap progress:", error);
    sendJson(response, 500, { error: "We could not update your course progress." });
  }
}

async function handleQuizStart(request, response, courseId) {
  try {
    const quiz = await startCourseQuiz(
      prisma,
      getCookie(request, "sherpa_session"),
      courseId
    );
    sendJson(response, 201, { quiz });
  } catch (error) {
    if (error instanceof SigninError || error instanceof QuizError) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    console.error("Could not start course mastery test:", error);
    sendJson(response, 500, { error: "We could not start this course mastery test." });
  }
}

async function handleQuizAttempt(request, response, attemptId, submit) {
  try {
    const quiz = submit
      ? await submitCourseQuiz(
          prisma,
          getCookie(request, "sherpa_session"),
          attemptId,
          (await readJson(request)).answers
        )
      : await getCourseQuiz(prisma, getCookie(request, "sherpa_session"), attemptId);
    sendJson(response, 200, { quiz });
  } catch (error) {
    if (error instanceof SigninError || error instanceof QuizError) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    if (error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    console.error("Could not process course mastery test:", error);
    sendJson(response, 500, { error: "We could not process this course mastery test." });
  }
}

async function handleRequest(request, response) {
  const pathname = new URL(request.url, "http://localhost").pathname;
  const courseVerificationEvidenceMatch = pathname.match(
    /^\/api\/course-verifications\/([^/]+)\/evidence$/
  );
  if (courseVerificationEvidenceMatch) {
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      sendJson(response, 405, { error: "Use GET to download course-completion proof." });
      return;
    }
    await handleCourseVerificationEvidence(
      request,
      response,
      decodeURIComponent(courseVerificationEvidenceMatch[1])
    );
    return;
  }

  if (pathname === "/api/course-verifications/pending") {
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      sendJson(response, 405, { error: "Use GET to list pending course-completion proof." });
      return;
    }
    await handlePendingCourseVerifications(request, response);
    return;
  }

  const courseVerificationDecisionMatch = pathname.match(
    /^\/api\/course-verifications\/([^/]+)$/
  );
  if (courseVerificationDecisionMatch) {
    if (request.method !== "PATCH") {
      response.setHeader("Allow", "PATCH");
      sendJson(response, 405, { error: "Use PATCH to approve or reject course-completion proof." });
      return;
    }
    await handleCourseVerificationDecision(
      request,
      response,
      decodeURIComponent(courseVerificationDecisionMatch[1])
    );
    return;
  }

  if (pathname === "/api/auth/school-email/signin/request-code") {
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      sendJson(response, 405, { error: "Use POST to request a school email sign-in code." });
      return;
    }
    await handleSchoolEmailSignIn(request, response, false);
    return;
  }

  if (pathname === "/api/auth/school-email/signin/verify-code") {
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      sendJson(response, 405, { error: "Use POST to verify a school email sign-in code." });
      return;
    }
    await handleSchoolEmailSignIn(request, response, true);
    return;
  }

  if (pathname === "/api/auth/school-email/request-code") {
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      sendJson(response, 405, { error: "Use POST to request a school email verification code." });
      return;
    }
    await handleSchoolEmailVerification(request, response, false);
    return;
  }

  if (pathname === "/api/auth/school-email/verify-code") {
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      sendJson(response, 405, { error: "Use POST to verify a school email code." });
      return;
    }
    await handleSchoolEmailVerification(request, response, true);
    return;
  }

  const networkCommentLikeMatch = pathname.match(/^\/api\/network\/comments\/([^/]+)\/like$/);
  if (networkCommentLikeMatch) {
    if (!["PUT", "DELETE"].includes(request.method)) {
      response.setHeader("Allow", "PUT, DELETE");
      sendJson(response, 405, { error: "Use PUT or DELETE to like a comment." });
      return;
    }
    await handleNetworkPostCommentLike(
      request,
      response,
      decodeURIComponent(networkCommentLikeMatch[1])
    );
    return;
  }

  const networkPostCommentsMatch = pathname.match(/^\/api\/network\/posts\/([^/]+)\/comments$/);
  if (networkPostCommentsMatch) {
    if (!["GET", "POST"].includes(request.method)) {
      response.setHeader("Allow", "GET, POST");
      sendJson(response, 405, { error: "Use GET or POST to access post comments." });
      return;
    }
    await handleNetworkPostComments(
      request,
      response,
      decodeURIComponent(networkPostCommentsMatch[1])
    );
    return;
  }

  const networkPostLikeMatch = pathname.match(/^\/api\/network\/posts\/([^/]+)\/like$/);
  if (networkPostLikeMatch) {
    if (!["PUT", "DELETE"].includes(request.method)) {
      response.setHeader("Allow", "PUT, DELETE");
      sendJson(response, 405, { error: "Use PUT or DELETE to like a community post." });
      return;
    }
    await handleNetworkPostLike(
      request,
      response,
      decodeURIComponent(networkPostLikeMatch[1])
    );
    return;
  }

  if (pathname === "/api/network/posts") {
    if (!["GET", "POST"].includes(request.method)) {
      response.setHeader("Allow", "GET, POST");
      sendJson(response, 405, { error: "Use GET or POST to access community posts." });
      return;
    }
    await handleNetworkPosts(request, response);
    return;
  }

  if (pathname === "/api/course-reviews/courses") {
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      sendJson(response, 405, { error: "Use GET to list courses." });
      return;
    }
    await handleCourseReviewCourses(request, response);
    return;
  }

  const courseReviewSubmitMatch = pathname.match(
    /^\/api\/course-reviews\/courses\/([^/]+)\/reviews$/
  );
  if (courseReviewSubmitMatch) {
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      sendJson(response, 405, { error: "Use POST to submit a course review." });
      return;
    }
    await handleCourseReviewSubmit(
      request,
      response,
      decodeURIComponent(courseReviewSubmitMatch[1])
    );
    return;
  }

  const courseCompletionProofMatch = pathname.match(
    /^\/api\/course-reviews\/courses\/([^/]+)\/completion-proof$/
  );
  if (courseCompletionProofMatch) {
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      sendJson(response, 405, { error: "Use POST to submit course-completion proof." });
      return;
    }
    await handleCourseCompletionProof(
      request,
      response,
      decodeURIComponent(courseCompletionProofMatch[1])
    );
    return;
  }

  const courseReviewDetailsMatch = pathname.match(
    /^\/api\/course-reviews\/courses\/([^/]+)$/
  );
  if (courseReviewDetailsMatch) {
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      sendJson(response, 405, { error: "Use GET to load course details." });
      return;
    }
    await handleCourseReviewDetails(
      request,
      response,
      decodeURIComponent(courseReviewDetailsMatch[1])
    );
    return;
  }

  const courseQuizMatch = pathname.match(/^\/api\/roadmap\/courses\/([^/]+)\/quizzes$/);
  if (courseQuizMatch) {
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      sendJson(response, 405, { error: "Use POST to start a course mastery test." });
      return;
    }
    await handleQuizStart(request, response, decodeURIComponent(courseQuizMatch[1]));
    return;
  }

  const quizAttemptMatch = pathname.match(/^\/api\/roadmap\/quizzes\/([^/]+)(\/submit)?$/);
  if (quizAttemptMatch) {
    const submit = Boolean(quizAttemptMatch[2]);
    const allowedMethod = submit ? "POST" : "GET";
    if (request.method !== allowedMethod) {
      response.setHeader("Allow", allowedMethod);
      sendJson(response, 405, {
        error: submit ? "Use POST to submit this mastery test." : "Use GET to load this mastery test."
      });
      return;
    }
    await handleQuizAttempt(
      request,
      response,
      decodeURIComponent(quizAttemptMatch[1]),
      submit
    );
    return;
  }

  const roadmapCourseMatch = pathname.match(/^\/api\/roadmap\/courses\/([^/]+)$/);
  if (roadmapCourseMatch) {
    if (request.method !== "PATCH") {
      response.setHeader("Allow", "PATCH");
      sendJson(response, 405, { error: "Use PATCH to update course progress." });
      return;
    }
    await handleCourseCompletion(request, response, decodeURIComponent(roadmapCourseMatch[1]));
    return;
  }

  if (pathname === "/api/auth/signup") {
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      sendJson(response, 405, { error: "Use POST to create an account." });
      return;
    }
    await handleSignup(request, response);
    return;
  }
  if (pathname === "/api/auth/signin") {
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      sendJson(response, 405, { error: "Use POST to sign in." });
      return;
    }
    await handleSignin(request, response);
    return;
  }
  if (pathname === "/api/auth/session") {
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      sendJson(response, 405, { error: "Use GET to check your sign-in session." });
      return;
    }
    await handleSession(request, response);
    return;
  }
  if (pathname === "/api/auth/profile") {
    if (request.method !== "PATCH") {
      response.setHeader("Allow", "PATCH");
      sendJson(response, 405, { error: "Use PATCH to update your profile." });
      return;
    }
    await handleProfileUpdate(request, response);
    return;
  }
  if (pathname === "/api/auth/profile-picture") {
    if (!["GET", "POST"].includes(request.method)) {
      response.setHeader("Allow", "GET, POST");
      sendJson(response, 405, { error: "Use GET or POST to access your profile picture." });
      return;
    }
    await handleProfilePicture(request, response);
    return;
  }
  if (pathname === "/api/auth/signout") {
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      sendJson(response, 405, { error: "Use POST to sign out." });
      return;
    }
    await handleSignout(request, response);
    return;
  }

  if (request.method !== "GET") {
    sendJson(response, 405, { error: "Method not allowed." });
    return;
  }

  const dashboardAssetMatch = pathname.match(
    /^\/dashboard-assets\/(student|teacher|employer)\/([a-z0-9]+\.svg)$/
  );
  if (dashboardAssetMatch) {
    let contents;
    try {
      contents = await readFile(
        path.join(root, "dashboard-assets", dashboardAssetMatch[1], dashboardAssetMatch[2])
      );
    } catch (error) {
      if (error.code === "ENOENT") {
        sendJson(response, 404, { error: "Asset not found." });
        return;
      }
      throw error;
    }

    response.writeHead(200, {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-cache"
    });
    response.end(contents);
    return;
  }

  const file = publicFiles[pathname];
  if (!file) {
    sendJson(response, 404, { error: "Page not found." });
    return;
  }

  const contents = await readFile(path.join(root, file[0]));
  response.writeHead(200, {
    "Content-Type": file[1],
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-cache"
  });
  response.end(contents);
}

const server = http.createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    console.error("Request failed:", error);
    if (!response.headersSent) {
      sendJson(response, 500, { error: "The server could not complete this request." });
    } else {
      response.destroy(error);
    }
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Sherpa is available at http://localhost:${port}`);
});

async function shutdown() {
  await new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
  await prisma.$disconnect();
}

function handleShutdown() {
  shutdown().catch((error) => {
    console.error("Failed to shut down cleanly:", error);
    process.exitCode = 1;
  });
}

process.on("SIGINT", handleShutdown);
process.on("SIGTERM", handleShutdown);
