const courseView = document.querySelector("#course-view");
const errorView = document.querySelector("#course-error-view");
const errorMessage = document.querySelector("#course-error");
const courseTitle = document.querySelector("#course-heading");
const courseCode = document.querySelector("#course-code");
const courseDescription = document.querySelector("#course-description");
const sampleNote = document.querySelector("#course-sample-note");
const prerequisiteSection = document.querySelector("#course-prerequisites");
const prerequisiteList = document.querySelector("#course-prerequisite-list");
const skillSection = document.querySelector("#course-skills");
const skillList = document.querySelector("#course-skill-list");
const statusMessage = document.querySelector("#course-status");
const progressBar = document.querySelector("#course-progress");
const progressValue = document.querySelector("#course-progress-value");
const testButton = document.querySelector("#start-course-quiz");
const courseId = new URLSearchParams(window.location.search).get("id");
let isSaving = false;

function showCourseError(message) {
  errorMessage.textContent = message;
  courseView.hidden = true;
  errorView.hidden = false;
}

function addListItems(list, values, formatValue) {
  list.replaceChildren();
  for (const value of values) {
    const item = document.createElement("li");
    item.textContent = formatValue(value);
    list.append(item);
  }
}

function renderCourse(entry) {
  const course = entry.course;
  courseTitle.textContent = course.title;
  courseCode.textContent = course.code;
  courseDescription.textContent = course.description;
  sampleNote.textContent = course.isSample
    ? "This is an illustrative sample course, not an official UNC Charlotte course or degree requirement."
    : "";

  const prerequisites = course.prerequisites.map(({ prerequisite }) => prerequisite);
  prerequisiteSection.hidden = prerequisites.length === 0;
  addListItems(prerequisiteList, prerequisites, ({ code, title }) => `${code}: ${title}`);

  skillSection.hidden = course.skills.length === 0;
  addListItems(skillList, course.skills, ({ skill }) => skill.name);

  const scores = (entry.quizAttempts || [])
    .map(({ score }) => score)
    .filter((score) => Number.isInteger(score));
  const bestScore = scores.length ? Math.max(...scores) : 0;
  progressBar.value = bestScore;
  progressValue.textContent = scores.length ? `${bestScore}%` : "Not tested";
  if (entry.completedAt) {
    statusMessage.textContent = "Course mastered. You earned 100% on the mastery test.";
  } else {
    statusMessage.textContent = scores.length
      ? `Best score: ${bestScore}%. Earn 100% to master this course.`
      : "Take the mastery test and earn 100% to master this course.";
  }
  testButton.disabled = false;
  courseView.hidden = false;
}

async function loadCourse() {
  if (!courseId) {
    showCourseError("Choose a course from your saved roadmap.");
    return;
  }

  try {
    const response = await fetch("/api/auth/session");
    if (response.status === 401) {
      showCourseError("Sign in to view courses on your roadmap.");
      return;
    }

    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "We could not load your account.");
    }
    if (result.user.role !== "student" || !result.user.roadmap) {
      showCourseError("Courses are available from a student's saved roadmap.");
      return;
    }

    const entry = result.user.roadmap.courses.find(({ course }) => course.id === courseId);
    if (!entry) {
      showCourseError("This course is not part of your saved roadmap.");
      return;
    }
    renderCourse(entry);
  } catch (error) {
    showCourseError(
      error instanceof Error ? error.message : "We could not load this course."
    );
  }
}

testButton.addEventListener("click", async () => {
  if (!courseId || isSaving) {
    return;
  }
  isSaving = true;
  testButton.disabled = true;
  statusMessage.textContent = "Preparing your mastery test...";

  try {
    const response = await fetch(
      `/api/roadmap/courses/${encodeURIComponent(courseId)}/quizzes`,
      { method: "POST" }
    );
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "We could not start the mastery test.");
    }
    window.location.assign(`Quiz.html?id=${encodeURIComponent(result.quiz.id)}`);
  } catch (error) {
    statusMessage.textContent =
      error instanceof Error ? error.message : "We could not start the mastery test.";
    testButton.disabled = false;
  } finally {
    isSaving = false;
  }
});

loadCourse();
