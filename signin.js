const loginForm = document.querySelector("#login-form");
const loginView = document.querySelector("#login-view");
const loginError = document.querySelector("#login-error");
const dashboardError = document.querySelector("#dashboard-error");
let activeUser = null;
const roleViews = {
  student: document.querySelector("#student-view"),
  teacher: document.querySelector("#instructor-view"),
  employer: document.querySelector("#employer-view")
};

function showStudentPage(page) {
  for (const panel of document.querySelectorAll("[data-student-panel]")) {
    panel.hidden = panel.dataset.studentPanel !== page;
  }
  for (const button of document.querySelectorAll(".student-nav [data-student-page]")) {
    if (button.dataset.studentPage === page) {
      button.setAttribute("aria-current", "page");
    } else {
      button.removeAttribute("aria-current");
    }
  }
  document.querySelector(`[data-student-panel="${page}"]`).scrollTop = 0;
}

function showRolePage(role, page) {
  const view = roleViews[role];
  for (const panel of view.querySelectorAll("[data-role-panel]")) {
    panel.hidden = panel.dataset.rolePanel !== page;
  }
  for (const button of view.querySelectorAll("[data-role-page]")) {
    if (button.dataset.rolePage === page && button.closest(".role-nav")) {
      button.setAttribute("aria-current", "page");
    } else {
      button.removeAttribute("aria-current");
    }
  }
  view.querySelector(`[data-role-panel="${page}"]`).scrollTop = 0;
}

function showLoginError(message) {
  loginError.textContent = message;
  loginError.hidden = false;
}

function renderStudentRoadmap(user) {
  const roadmap = user.roadmap;
  const courses = roadmap ? roadmap.courses : [];
  const completed = courses.filter(({ completedAt }) => completedAt).length;
  const percent = courses.length ? Math.round((completed / courses.length) * 100) : 0;
  const list = document.querySelector("#roadmap-courses");
  const trail = document.querySelector("#roadmap-trail");
  const trailLine = document.querySelector("#roadmap-trail-line");
  const profile = user.profile;
  const sampleCourses = courses.some(({ course }) => course.isSample);
  const careerName = profile?.desiredCareer?.name || "your career goal";
  const majorName = profile?.majorProgram?.name || "your major";

  document.querySelector("#roadmap-progress").textContent = `${percent}% complete`;
  document.querySelector("#roadmap-count").textContent =
    `${completed} of ${courses.length} courses completed`;
  document.querySelector("#roadmap-progress-bar").value = percent;
  document.querySelector("#home-progress").textContent = `${percent}%`;
  document.querySelector("#home-progress-bar").value = percent;
  document.querySelector("#home-count").textContent =
    `${completed} of ${courses.length} courses completed`;
  document.querySelector("#student-program").textContent =
    profile ? `${majorName} · ${careerName}` : "Your learning overview for today.";
  document.querySelector("#profile-name").textContent = `${user.firstName} ${user.lastName}`;
  document.querySelector("#profile-email").textContent = user.email;
  document.querySelector("#profile-major").textContent = `Major: ${majorName}`;
  document.querySelector("#profile-career").textContent = `Career goal: ${careerName}`;
  document.querySelector("#roadmap-note").textContent = courses.length
    ? sampleCourses
      ? "This saved path uses illustrative sample courses, not official degree requirements."
      : ""
    : "Your account has no saved roadmap yet. Please contact your Sherpa administrator.";
  list.replaceChildren();
  list.style.setProperty("--course-count", courses.length);
  trail.setAttribute("viewBox", `0 0 100 ${Math.max(courses.length * 168, 168)}`);
  trailLine.setAttribute(
    "points",
    courses.map((_, index) => {
      const row = courses.length - index - 1;
      const x = index % 2 === 0 ? 35 : 65;
      return `${x},${row * 168 + 84}`;
    }).join(" ")
  );

  for (const [index, entry] of courses.entries()) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    item.dataset.checkpoint = String(index + 1);
    item.dataset.completed = entry.completedAt ? "true" : "false";
    item.style.gridRow = String(courses.length - index);
    link.className = "roadmap-course-link";
    link.href = `Course.html?id=${encodeURIComponent(entry.course.id)}`;
    link.dataset.completed = entry.completedAt ? "true" : "false";
    link.setAttribute(
      "aria-label",
      `Checkpoint ${index + 1}, ${entry.course.code}, ${entry.course.title}, ${entry.completedAt ? "mastered" : "open course details"}`
    );
    const code = document.createElement("span");
    const title = document.createElement("strong");
    const status = document.createElement("span");
    code.className = "course-flag-code";
    code.textContent = entry.course.code;
    title.textContent = entry.course.title;
    status.className = "course-flag-status";
    status.textContent = entry.completedAt ? "Mastered" : "View course";
    link.append(code, title, status);
    item.append(link);
    list.append(item);
  }

  showStudentPage("home");
}

function showUser(user) {
  const view = roleViews[user.role];
  if (!view) {
    throw new Error("This account has an unsupported role.");
  }

  loginView.hidden = true;
  dashboardError.hidden = true;
  activeUser = user;
  document.title = "Home | Sherpa";
  for (const roleView of Object.values(roleViews)) {
    roleView.hidden = true;
  }
  view.querySelector("[data-user-name]").textContent = user.firstName;
  for (const name of view.querySelectorAll(".role-profile-name")) {
    name.textContent = `${user.firstName} ${user.lastName}`;
  }
  for (const email of view.querySelectorAll(".role-profile-email")) {
    email.textContent = user.email;
  }
  populateProfileDetails(user);
  setProfilePicture(user.role, Boolean(user.profile?.hasProfilePicture));
  if (user.role === "student") {
    renderStudentRoadmap(user);
  } else {
    showRolePage(user.role, "home");
  }
  view.hidden = false;
  document.dispatchEvent(new Event("sherpa:session-changed"));
}

function populateProfileDetails(user) {
  const profile = user.profile || {};
  const major = profile.majorProgram?.name || "";
  const career = profile.desiredCareer?.name || "";

  if (user.role === "student") {
    document.querySelector("#profile-major").textContent =
      `Concentration: ${major || "Not set"}`;
    document.querySelector("#profile-career").textContent =
      `Career goal: ${career || "Not set"}`;
    document.querySelector("#profile-year-classification").value =
      profile.yearClassification || "";
  } else if (user.role === "teacher") {
    document.querySelector("#profile-school").value = profile.school || "";
    document.querySelector("#profile-teacher-concentration").value = major;
  } else if (user.role === "employer") {
    document.querySelector("#profile-organization").value = profile.organization || "";
    document.querySelector("#profile-job-title").value = profile.jobTitle || "";
  }
}

function setProfilePicture(role, hasPicture, refresh = false) {
  const control = document.querySelector(`[data-profile-picture-control="${role}"]`);
  const preview = control.querySelector(".profile-picture-preview");
  const placeholder = control.querySelector(".profile-picture-placeholder");
  if (!hasPicture) {
    preview.hidden = true;
    preview.removeAttribute("src");
    placeholder.hidden = false;
    return;
  }

  preview.hidden = false;
  placeholder.hidden = true;
  preview.src = `/api/auth/profile-picture${refresh ? `?v=${Date.now()}` : ""}`;
}

async function loadExistingSession() {
  try {
    const response = await fetch("/api/auth/session");
    if (response.status === 401) {
      return;
    }
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "We could not check your sign-in session.");
    }
    showUser(result.user);
  } catch (error) {
    showLoginError(
      error instanceof Error ? error.message : "We could not check your sign-in session."
    );
  }
}

document.querySelectorAll("[data-profile-picture-input]").forEach((input) => {
  const control = input.closest("[data-profile-picture-control]");
  const preview = control.querySelector(".profile-picture-preview");
  const placeholder = control.querySelector(".profile-picture-placeholder");
  preview.addEventListener("error", () => {
    preview.hidden = true;
    placeholder.hidden = false;
  });

  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;

    const role = control.dataset.profilePictureControl;
    const status = control.querySelector(".profile-picture-status");
    const previousPicture = Boolean(activeUser?.profile?.hasProfilePicture);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      status.textContent = "Choose a JPEG, PNG, or WebP image.";
      input.value = "";
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      status.textContent = "Profile pictures must be 2 MB or smaller.";
      input.value = "";
      return;
    }

    const temporaryUrl = URL.createObjectURL(file);
    preview.src = temporaryUrl;
    preview.hidden = false;
    placeholder.hidden = true;
    status.textContent = "Uploading your headshot...";
    input.disabled = true;

    try {
      const image = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.addEventListener("load", () => resolve(reader.result));
        reader.addEventListener("error", () => reject(new Error("We could not read that image.")));
        reader.readAsDataURL(file);
      });
      const response = await fetch("/api/auth/profile-picture", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image })
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "We could not upload your headshot.");
      }

      activeUser.profile = activeUser.profile || {};
      activeUser.profile.hasProfilePicture = true;
      setProfilePicture(role, true, true);
      status.textContent = "Your headshot has been uploaded.";
    } catch (error) {
      setProfilePicture(role, previousPicture);
      status.textContent = error instanceof Error
        ? error.message
        : "We could not upload your headshot.";
    } finally {
      URL.revokeObjectURL(temporaryUrl);
      input.value = "";
      input.disabled = false;
    }
  });
});

document.querySelectorAll("[data-profile-form]").forEach((profileForm) => {
  profileForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const status = profileForm.querySelector(".profile-save-status");
    const submitButton = profileForm.querySelector('button[type="submit"]');
    status.textContent = "Saving your profile...";
    submitButton.disabled = true;

    try {
      const response = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(profileForm).entries()))
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "We could not update your profile.");
      }

      activeUser.profile = result.profile;
      populateProfileDetails(activeUser);
      status.textContent = "Your profile has been updated.";
    } catch (error) {
      status.textContent = error instanceof Error
        ? error.message
        : "We could not update your profile.";
    } finally {
      submitButton.disabled = false;
    }
  });
});

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginError.hidden = true;
  loginError.textContent = "";
  const submitButton = loginForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;

  const formData = new FormData(loginForm);
  try {
    const response = await fetch("/api/auth/signin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        role: formData.get("role"),
        email: formData.get("email"),
        password: formData.get("password")
      })
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "We could not sign you in.");
    }
    loginForm.reset();
    showUser(result.user);
  } catch (error) {
    showLoginError(error instanceof Error ? error.message : "We could not sign you in.");
  } finally {
    submitButton.disabled = false;
  }
});

document.addEventListener("sherpa:school-email-signin-success", (event) => {
  const user = event.detail && event.detail.user;
  if (!user || user.role !== "student") {
    showLoginError("We could not verify that student account.");
    return;
  }
  showUser(user);
  showStudentPage("course-reviews");
});

document.querySelectorAll("[data-student-page]").forEach((button) => {
  button.addEventListener("click", () => {
    showStudentPage(button.dataset.studentPage);
  });
});

for (const [role, view] of [
  ["teacher", roleViews.teacher],
  ["employer", roleViews.employer]
]) {
  view.querySelectorAll("[data-role-page]").forEach((button) => {
    button.addEventListener("click", () => {
      showRolePage(role, button.dataset.rolePage);
    });
  });
}

document.querySelectorAll("[data-open-profile]").forEach((button) => {
  button.addEventListener("click", () => {
    const view = button.closest(".dashboard");
    if (view === roleViews.student) {
      showStudentPage("profile");
    } else if (view === roleViews.teacher) {
      showRolePage("teacher", "profile");
    } else if (view === roleViews.employer) {
      showRolePage("employer", "profile");
    }
  });
});

document.querySelectorAll("[data-signout]").forEach((button) => {
  button.addEventListener("click", async () => {
    button.disabled = true;
    dashboardError.hidden = true;
    try {
      const response = await fetch("/api/auth/signout", { method: "POST" });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "We could not sign you out.");
      }

      for (const roleView of Object.values(roleViews)) {
        roleView.hidden = true;
      }
      activeUser = null;
      loginForm.reset();
      loginView.hidden = false;
      document.title = "Sign in | Sherpa";
      loginError.hidden = true;
      document.querySelector("#email").focus();
    } catch (error) {
      dashboardError.textContent =
        error instanceof Error ? error.message : "We could not sign you out.";
      dashboardError.hidden = false;
    } finally {
      button.disabled = false;
    }
  });
});

loadExistingSession();
