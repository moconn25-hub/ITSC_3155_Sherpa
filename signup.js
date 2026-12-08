const form = document.querySelector("#signup-form");
const accountFields = document.querySelector("#account-fields");
const studentProfile = document.querySelector("#student-profile");
const teacherProfile = document.querySelector("#teacher-profile");
const employerProfile = document.querySelector("#employer-profile");
const skillAssessment = document.querySelector("#skill-assessment");
const roleSelect = document.querySelector("#classification");
const majorSelect = document.querySelector("#major");
const yearClassificationSelect = document.querySelector("#year-classification");
const careerSelect = document.querySelector("#career");
const teacherSchoolInput = document.querySelector("#teacher-school");
const teacherConcentrationSelect = document.querySelector("#teacher-concentration");
const employerOrganizationInput = document.querySelector("#employer-organization");
const employerJobTitleInput = document.querySelector("#employer-job-title");
const continueButton = document.querySelector("#continue-signup");
const createAccountButton = document.querySelector("#create-account");
const backButton = document.querySelector("#back-to-account");
const statusMessage = document.querySelector("#signup-status");
const emailHint = document.querySelector("#email-hint");

const skillSelects = Array.from(skillAssessment.querySelectorAll("select[data-skill]"));
let isAssessingSkills = false;
let accountCreated = false;
let isSubmitting = false;

function showStatus(message) {
  statusMessage.textContent = message;
}

function updateRoleFields() {
  const isStudent = roleSelect.value === "student";
  const isTeacher = roleSelect.value === "teacher";
  const isEmployer = roleSelect.value === "employer";
  emailHint.textContent = isStudent
    ? "Use a university-issued .edu address; other school domains must be configured by Sherpa."
    : "Use an email address you can access.";
  studentProfile.hidden = !isStudent;
  teacherProfile.hidden = !isTeacher;
  employerProfile.hidden = !isEmployer;
  majorSelect.disabled = !isStudent;
  yearClassificationSelect.disabled = !isStudent;
  careerSelect.disabled = !isStudent;
  majorSelect.required = isStudent;
  yearClassificationSelect.required = isStudent;
  careerSelect.required = isStudent;
  teacherSchoolInput.disabled = !isTeacher;
  teacherConcentrationSelect.disabled = !isTeacher;
  teacherSchoolInput.required = isTeacher;
  teacherConcentrationSelect.required = isTeacher;
  employerOrganizationInput.disabled = !isEmployer;
  employerJobTitleInput.disabled = !isEmployer;
  employerOrganizationInput.required = isEmployer;
  employerJobTitleInput.required = isEmployer;
}

function showSkillStep() {
  isAssessingSkills = true;
  accountFields.hidden = true;
  skillAssessment.hidden = false;
  continueButton.hidden = true;
  skillSelects.forEach((select) => {
    select.disabled = false;
  });
  showStatus("");
  skillSelects[0].focus();
}

function showAccountStep() {
  isAssessingSkills = false;
  accountFields.hidden = false;
  skillAssessment.hidden = true;
  continueButton.hidden = false;
  skillSelects.forEach((select) => {
    select.disabled = true;
  });
  showStatus("");
  continueButton.focus();
}

function getSignupDetails() {
  const data = new FormData(form);
  const signup = {
    firstName: data.get("firstName"),
    lastName: data.get("lastName"),
    email: data.get("email"),
    password: data.get("password"),
    role: data.get("role")
  };

  if (signup.role === "student") {
    signup.major = majorSelect.selectedOptions[0].textContent.trim();
    signup.yearClassification = yearClassificationSelect.value;
    signup.career = careerSelect.selectedOptions[0].textContent.trim();
    signup.skills = skillSelects.map((select) => ({
      name: select.dataset.skill,
      answer: select.value
    }));
  } else if (signup.role === "teacher") {
    signup.school = teacherSchoolInput.value;
    signup.concentration = teacherConcentrationSelect.selectedOptions[0].textContent.trim();
  } else if (signup.role === "employer") {
    signup.organization = employerOrganizationInput.value;
    signup.jobTitle = employerJobTitleInput.value;
  }
  return signup;
}

function passwordsMatch() {
  const password = document.querySelector("#password").value;
  const confirmPassword = document.querySelector("#confirm-password").value;
  if (password === confirmPassword) {
    return true;
  }

  showStatus("The passwords do not match.");
  document.querySelector("#confirm-password").focus();
  return false;
}

async function submitSignup() {
  if (isSubmitting) {
    return;
  }

  isSubmitting = true;
  continueButton.disabled = true;
  createAccountButton.disabled = true;
  showStatus("Creating your account...");

  try {
    const response = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(getSignupDetails())
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "We could not create your account.");
    }

    accountCreated = true;
    form.querySelectorAll("input, select, button").forEach((control) => {
      control.disabled = true;
    });
    showStatus("Your account is ready. Opening your roadmap...");
    window.location.assign("/Signin.html");
  } catch (error) {
    showStatus(error instanceof Error ? error.message : "We could not create your account. Please try again.");
  } finally {
    isSubmitting = false;
    if (!accountCreated) {
      continueButton.disabled = false;
      createAccountButton.disabled = false;
    }
  }
}

skillSelects.forEach((select) => {
  select.disabled = true;
});
updateRoleFields();

roleSelect.addEventListener("change", () => {
  updateRoleFields();
  showStatus("");
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (accountCreated) {
    return;
  }

  if (!isAssessingSkills && !passwordsMatch()) {
    return;
  }

  if (roleSelect.value === "student" && !isAssessingSkills) {
    showSkillStep();
    return;
  }

  submitSignup();
});

backButton.addEventListener("click", showAccountStep);

form.addEventListener("input", () => {
  showStatus("");
});

form.addEventListener("change", () => {
  showStatus("");
});
