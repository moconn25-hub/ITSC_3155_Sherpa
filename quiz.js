const quizView = document.querySelector("#quiz-view");
const errorView = document.querySelector("#quiz-error-view");
const errorMessage = document.querySelector("#quiz-error");
const courseCode = document.querySelector("#quiz-course-code");
const courseSubtitle = document.querySelector("#quiz-course-subtitle");
const statusMessage = document.querySelector("#quiz-status");
const quizForm = document.querySelector("#quiz-form");
const positionLabel = document.querySelector("#quiz-question-position");
const answeredCount = document.querySelector("#quiz-answered-count");
const progressBar = document.querySelector("#quiz-progress-bar");
const questionNav = document.querySelector("#quiz-question-nav");
const prompt = document.querySelector("#quiz-prompt");
const optionsList = document.querySelector("#quiz-options");
const previousButton = document.querySelector("#previous-question");
const nextButton = document.querySelector("#next-question");
const submitButton = document.querySelector("#submit-quiz");
const resultsView = document.querySelector("#quiz-results");
const resultsHeading = document.querySelector("#quiz-results-heading");
const scoreView = document.querySelector("#quiz-score");
const reviewList = document.querySelector("#quiz-review");
const courseLink = document.querySelector("#quiz-course-link");
const backLink = document.querySelector("#quiz-back-link");
const attemptId = new URLSearchParams(window.location.search).get("id");
let currentQuiz = null;
let currentQuestionIndex = 0;
let isSubmitting = false;
const answersByQuestion = new Map();

function showError(message) {
  errorMessage.textContent = message;
  quizView.hidden = true;
  errorView.hidden = false;
}

function updateProgress() {
  const total = currentQuiz.questions.length;
  positionLabel.textContent = `Question ${currentQuestionIndex + 1} of ${total}`;
  answeredCount.textContent = `${answersByQuestion.size} answered`;
  progressBar.max = total;
  progressBar.value = answersByQuestion.size;
}

function renderQuestionNavigation() {
  if (questionNav.children.length !== currentQuiz.questions.length) {
    questionNav.replaceChildren();
    currentQuiz.questions.forEach((question, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = String(index + 1);
      button.dataset.questionIndex = String(index);
      questionNav.append(button);
    });
  }

  for (const [index, button] of Array.from(questionNav.children).entries()) {
    const question = currentQuiz.questions[index];
    const isCurrent = index === currentQuestionIndex;
    const isAnswered = answersByQuestion.has(question.id);
    button.dataset.answered = String(isAnswered);
    button.setAttribute(
      "aria-label",
      `Question ${index + 1}, ${isAnswered ? "answered" : "not answered"}`
    );
    if (isCurrent) {
      button.setAttribute("aria-current", "step");
    } else {
      button.removeAttribute("aria-current");
    }
  }
}

function renderOptions(question) {
  optionsList.replaceChildren();
  question.options.forEach((option, index) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    const marker = document.createElement("span");
    const text = document.createElement("span");
    const selectedIcon = document.createElement("img");
    const selected = answersByQuestion.get(question.id) === option.id;
    label.className = "quiz-option";
    label.dataset.selected = String(selected);
    input.type = "radio";
    input.name = "quiz-answer";
    input.value = option.id;
    input.checked = selected;
    marker.className = "quiz-option-letter";
    marker.textContent = String.fromCharCode(65 + index);
    text.className = "quiz-option-text";
    text.textContent = option.text;
    selectedIcon.className = "quiz-option-selected-icon";
    selectedIcon.src = "quiz-assets/selected-answer.svg";
    selectedIcon.alt = "";
    selectedIcon.hidden = !selected;
    label.append(input, marker, text, selectedIcon);
    optionsList.append(label);
  });
}

function renderQuestion() {
  const question = currentQuiz.questions[currentQuestionIndex];
  prompt.textContent = question.prompt;
  renderOptions(question);
  updateProgress();
  renderQuestionNavigation();
  previousButton.disabled = currentQuestionIndex === 0;
  nextButton.disabled = currentQuestionIndex === currentQuiz.questions.length - 1;
}

function renderResults(quiz) {
  quizForm.hidden = true;
  resultsView.hidden = false;
  const mastered = quiz.score === 100;
  resultsHeading.textContent = mastered ? "Course mastered!" : "Keep practicing";
  scoreView.textContent = mastered
    ? "You earned 100%. This course is now mastered on your roadmap."
    : `You earned ${quiz.score}%. Earn 100% to master this course.`;
  reviewList.replaceChildren();

  for (const question of quiz.questions) {
    const item = document.createElement("li");
    const promptText = document.createElement("strong");
    const selected = document.createElement("p");
    const explanation = document.createElement("p");
    const selectedOption = question.options.find(({ id }) => id === question.selectedOptionId);
    const correctOption = question.options.find(({ id }) => id === question.correctOptionId);
    item.dataset.correct = String(question.isCorrect);
    promptText.textContent = question.prompt;
    selected.textContent = question.isCorrect
      ? `Correct: ${selectedOption.text}`
      : `Your answer: ${selectedOption.text}. Correct answer: ${correctOption.text}`;
    explanation.className = "quiz-explanation";
    explanation.textContent = question.explanation;
    item.append(promptText, selected, explanation);
    reviewList.append(item);
  }
}

function renderQuiz(quiz) {
  currentQuiz = quiz;
  currentQuestionIndex = 0;
  answersByQuestion.clear();
  courseCode.textContent = quiz.courseCode;
  courseSubtitle.textContent =
    `Course mastery · ${quiz.questions.length} question${quiz.questions.length === 1 ? "" : "s"}`;
  backLink.href = `Course.html?id=${encodeURIComponent(quiz.courseId)}`;
  courseLink.href = backLink.href;
  resultsView.hidden = true;
  quizForm.hidden = false;

  if (quiz.submittedAt) {
    renderResults(quiz);
  } else {
    renderQuestion();
  }
  quizView.hidden = false;
}

async function loadQuiz() {
  if (!attemptId) {
    showError("Open a mastery test from a course on your roadmap.");
    return;
  }

  try {
    const response = await fetch(`/api/roadmap/quizzes/${encodeURIComponent(attemptId)}`);
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "We could not load this mastery test.");
    }
    renderQuiz(result.quiz);
  } catch (error) {
    showError(error instanceof Error ? error.message : "We could not load this mastery test.");
  }
}

questionNav.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) {
    return;
  }
  const button = event.target.closest("button[data-question-index]");
  if (!button) {
    return;
  }
  currentQuestionIndex = Number(button.dataset.questionIndex);
  statusMessage.textContent = "";
  renderQuestion();
});

optionsList.addEventListener("change", (event) => {
  if (!(event.target instanceof HTMLInputElement) || !currentQuiz) {
    return;
  }
  const question = currentQuiz.questions[currentQuestionIndex];
  answersByQuestion.set(question.id, event.target.value);
  statusMessage.textContent = "";
  updateProgress();
  renderQuestionNavigation();
  for (const label of optionsList.querySelectorAll(".quiz-option")) {
    const input = label.querySelector("input");
    const selectedIcon = label.querySelector(".quiz-option-selected-icon");
    const selected = input.checked;
    label.dataset.selected = String(selected);
    selectedIcon.hidden = !selected;
  }
});

previousButton.addEventListener("click", () => {
  if (currentQuestionIndex > 0) {
    currentQuestionIndex -= 1;
    statusMessage.textContent = "";
    renderQuestion();
  }
});

nextButton.addEventListener("click", () => {
  if (currentQuiz && currentQuestionIndex < currentQuiz.questions.length - 1) {
    currentQuestionIndex += 1;
    statusMessage.textContent = "";
    renderQuestion();
  }
});

quizForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentQuiz || isSubmitting) {
    return;
  }

  const firstUnanswered = currentQuiz.questions.findIndex(
    ({ id }) => !answersByQuestion.has(id)
  );
  if (firstUnanswered !== -1) {
    currentQuestionIndex = firstUnanswered;
    renderQuestion();
    statusMessage.textContent = "Answer every question before finishing.";
    return;
  }

  const answers = currentQuiz.questions.map((question) => ({
    questionId: question.id,
    optionId: answersByQuestion.get(question.id)
  }));
  isSubmitting = true;
  submitButton.disabled = true;
  statusMessage.textContent = "Grading your mastery test...";

  try {
    const response = await fetch(
      `/api/roadmap/quizzes/${encodeURIComponent(attemptId)}/submit`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers })
      }
    );
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "We could not submit this mastery test.");
    }
    statusMessage.textContent = "";
    await loadQuiz();
  } catch (error) {
    statusMessage.textContent =
      error instanceof Error ? error.message : "We could not submit this mastery test.";
  } finally {
    isSubmitting = false;
    submitButton.disabled = false;
  }
});

loadQuiz();
