document.addEventListener("DOMContentLoaded", () => {
  const template = document.querySelector("#course-reviews-template");
  if (!template) {
    throw new Error("The course reviews template is missing.");
  }

  document.querySelectorAll(".course-review-mount").forEach((mount) => {
    mount.append(template.content.cloneNode(true));
    const app = mount.querySelector(".course-review-app");
    const listView = app.querySelector(".course-review-list-view");
    const detailView = app.querySelector(".course-review-detail-view");
    const searchInput = app.querySelector(".course-review-search");
    const cardList = app.querySelector(".course-review-card-list");
    const listStatus = app.querySelector(".course-review-list-status");
    const catalogInfo = app.querySelector(".course-review-catalog-info");
    const backButton = app.querySelector(".course-review-back");
    const courseCode = app.querySelector(".course-review-course-code");
    const courseTitle = app.querySelector(".course-review-course-title");
    const detailRating = app.querySelector(".course-review-detail-rating");
    const description = app.querySelector(".course-review-description");
    const catalogSource = app.querySelector(".course-review-catalog-source");
    const sampleNote = app.querySelector(".course-review-sample-note");
    const skillTags = app.querySelector(".course-review-skill-tags");
    const prerequisites = app.querySelector(".course-review-prerequisites");
    const ratingInput = app.querySelector(".course-review-rating-input");
    const reviewForm = app.querySelector(".course-review-form");
    const composer = app.querySelector(".course-review-composer");
    const reviewBody = reviewForm.elements.body;
    const termTakenInput = reviewForm.elements.termTaken;
    const deliveryFormatInput = reviewForm.elements.deliveryFormat;
    const deliveryFormatDetailsInput = reviewForm.elements.deliveryFormatDetails;
    const deliveryFormatDetailsField = app.querySelector(".course-review-format-details-field");
    const gradeInput = reviewForm.elements.grade;
    const gradeDetailsInput = reviewForm.elements.gradeDetails;
    const gradeDetailsField = app.querySelector(".course-review-grade-details-field");
    const submitButton = reviewForm.querySelector(".course-review-submit");
    const submitStatus = app.querySelector(".course-review-submit-status");
    const reviewList = app.querySelector(".course-review-review-list");
    const reviewsStatus = app.querySelector(".course-review-reviews-status");
    const securityPanel = app.querySelector(".course-review-security");
    const emailVerification = app.querySelector(".course-review-email-verification");
    const sendCodeButton = app.querySelector(".course-review-send-code");
    const emailCodeForm = app.querySelector(".course-review-code-form");
    const emailCodeInput = app.querySelector(".course-review-code-input");
    const emailVerificationStatus = app.querySelector(".course-review-verification-status");
    const teacherNote = app.querySelector(".course-review-teacher-note");
    const proofPanel = app.querySelector(".course-review-proof");
    const proofForm = app.querySelector(".course-review-proof-form");
    const proofInput = app.querySelector(".course-review-proof-input");
    const proofStatus = app.querySelector(".course-review-proof-status");
    const adminLink = app.querySelector(".course-review-admin-link");
    let courses = [];
    let currentCourseId = null;
    let selectedRating = 0;
    let isSubmitting = false;
    let currentUser = null;
    let codeRequested = false;

    async function readApiResponse(response) {
      let result;
      try {
        result = await response.json();
      } catch {
        throw new Error("The course review service returned an invalid response.");
      }
      if (!response.ok) {
        throw new Error(result.error || "The course review request failed.");
      }
      return result;
    }

    function ratingSummary(average, count) {
      if (!count || average === null) {
        return "No ratings yet";
      }
      return `★ ${Number(average).toFixed(1)} · ${count} ${count === 1 ? "review" : "reviews"}`;
    }

    function createSkillTags(names) {
      const tags = document.createDocumentFragment();
      for (const name of names) {
        const tag = document.createElement("span");
        tag.className = "course-review-skill-tag";
        tag.textContent = name;
        tags.append(tag);
      }
      return tags;
    }

    function renderCourses() {
      const query = searchInput.value.trim().toLowerCase();
      const visibleCourses = courses.filter((course) =>
        `${course.code} ${course.title} ${course.skills.join(" ")}`.toLowerCase().includes(query)
      );
      cardList.replaceChildren();

      if (visibleCourses.length === 0) {
        listStatus.textContent = courses.length
          ? "No courses match your search."
          : "No courses are available for this school catalog yet.";
        return;
      }
      listStatus.textContent = "";

      for (const course of visibleCourses) {
        const card = document.createElement("button");
        card.className = "course-review-card";
        card.type = "button";
        card.setAttribute("aria-label", `${course.title}, ${ratingSummary(
          course.averageRating,
          course.reviewCount
        )}. Open course details.`);

        const heading = document.createElement("div");
        heading.className = "course-review-card-heading";
        const title = document.createElement("h3");
        title.className = "course-review-card-title";
        title.textContent = course.title;
        const rating = document.createElement("span");
        rating.className = "course-review-rating-summary";
        rating.textContent = ratingSummary(course.averageRating, course.reviewCount);
        heading.append(title, rating);

        const metadata = document.createElement("div");
        metadata.className = "course-review-card-meta";
        const code = document.createElement("span");
        code.className = "course-review-code";
        code.textContent = course.code;
        const count = document.createElement("span");
        count.textContent = `${course.reviewCount} ${course.reviewCount === 1 ? "review" : "reviews"}`;
        metadata.append(code, count);

        const tags = document.createElement("div");
        tags.className = "course-review-skills";
        tags.append(createSkillTags(course.skills));
        card.append(heading, metadata, tags);
        card.addEventListener("click", () => openCourse(course.id));
        cardList.append(card);
      }
    }

    async function loadCourses() {
      listStatus.textContent = "Loading courses...";
      catalogInfo.textContent = "";
      try {
        const result = await readApiResponse(await fetch("/api/course-reviews/courses"));
        courses = result.courses;
        if (result.catalog) {
          catalogInfo.textContent =
            `${result.catalog.name} · ${result.catalog.catalogYear} · ${result.catalog.scope}. `;
          const sourceLink = document.createElement("a");
          sourceLink.href = result.catalog.sourceUrl;
          sourceLink.target = "_blank";
          sourceLink.rel = "noopener noreferrer";
          sourceLink.textContent = "Official catalog";
          catalogInfo.append(sourceLink);
        } else {
          catalogInfo.textContent =
            "A school-specific course catalog is not configured for your account yet.";
        }
        renderCourses();
      } catch (error) {
        courses = [];
        listStatus.textContent = error instanceof Error
          ? error.message
          : "We could not load course reviews.";
      }
    }

    async function loadCurrentUser() {
      const response = await fetch("/api/auth/session");
      if (response.status === 401) return;
      const result = await readApiResponse(response);
      currentUser = result.user;
      adminLink.hidden = !currentUser.isCourseVerificationAdmin;
    }

    function renderVerificationControls(course) {
      const role = currentUser?.role;
      const isStudent = role === "student";
      const isTeacher = role === "teacher";
      const emailVerified = Boolean(course.schoolEmailVerified);
      const completionStatus = course.completionVerificationStatus;
      const canWriteReview = isStudent && emailVerified && completionStatus === "APPROVED";

      securityPanel.hidden = isStudent
        ? emailVerified && completionStatus === "APPROVED"
        : !isTeacher;
      emailVerification.hidden = !isStudent || emailVerified;
      emailCodeForm.hidden = !codeRequested || emailVerified;
      teacherNote.hidden = !isTeacher;
      proofPanel.hidden = !isStudent || !emailVerified || completionStatus === "APPROVED";
      proofForm.hidden = completionStatus === "PENDING";
      composer.hidden = !canWriteReview;

      if (completionStatus === "PENDING") {
        proofStatus.textContent = "Your proof is being reviewed by a Sherpa admin.";
      } else if (completionStatus === "REJECTED") {
        proofStatus.textContent = "Your previous proof was not approved. Upload a new document to try again.";
        proofForm.hidden = false;
      } else {
        proofStatus.textContent = "";
      }
    }

    function readFileAsBase64(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.addEventListener("load", () => {
          const result = typeof reader.result === "string" ? reader.result : "";
          resolve(result.slice(result.indexOf(",") + 1));
        });
        reader.addEventListener("error", () => reject(new Error("We could not read that file.")));
        reader.readAsDataURL(file);
      });
    }

    function renderRatingButtons() {
      for (const button of ratingInput.querySelectorAll(".course-review-star")) {
        const value = Number(button.dataset.rating);
        button.classList.toggle("is-selected", value <= selectedRating);
        button.setAttribute("aria-checked", String(value === selectedRating));
      }
    }

    function updateReviewMetadataFields() {
      const needsFormatDetails = deliveryFormatInput.value === "OTHER";
      deliveryFormatDetailsField.hidden = !needsFormatDetails;
      deliveryFormatDetailsInput.required = needsFormatDetails;
      if (!needsFormatDetails) deliveryFormatDetailsInput.value = "";

      const needsGradeDetails = gradeInput.value === "OTHER";
      gradeDetailsField.hidden = !needsGradeDetails;
      gradeDetailsInput.required = needsGradeDetails;
      if (!needsGradeDetails) gradeDetailsInput.value = "";
    }

    function createRatingButtons() {
      for (let value = 1; value <= 5; value += 1) {
        const button = document.createElement("button");
        button.className = "course-review-star";
        button.type = "button";
        button.dataset.rating = String(value);
        button.setAttribute("role", "radio");
        button.setAttribute("aria-label", `${value} ${value === 1 ? "star" : "stars"}`);
        button.setAttribute("aria-checked", "false");
        button.textContent = "★";
        button.addEventListener("click", () => {
          selectedRating = value;
          renderRatingButtons();
        });
        ratingInput.append(button);
      }
    }

    function renderReviews(reviews) {
      reviewList.replaceChildren();
      if (reviews.length === 0) {
        reviewsStatus.textContent = "Be the first to share a review.";
        return;
      }
      reviewsStatus.textContent = "";

      for (const review of reviews) {
        const item = document.createElement("article");
        item.className = "course-review-review";
        const heading = document.createElement("div");
        heading.className = "course-review-review-heading";
        const author = document.createElement("strong");
        author.textContent = review.authorName;
        const role = document.createElement("span");
        role.className = "course-review-role";
        role.textContent = review.authorRole === "student" && review.authorClassification
          ? `${review.authorClassification} student`
          : review.authorRole;
        const rating = document.createElement("span");
        rating.className = "course-review-stars";
        rating.setAttribute("aria-label", `${review.rating} out of 5 stars`);
        rating.textContent = `${"★".repeat(review.rating)}${"☆".repeat(5 - review.rating)}`;
        heading.append(author, role, rating);

        const date = new Date(review.createdAt);
        if (!Number.isNaN(date.getTime())) {
          const time = document.createElement("time");
          time.dateTime = date.toISOString();
          time.textContent = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
          heading.append(time);
        }

        const body = document.createElement("p");
        body.className = "course-review-review-body";
        body.textContent = review.body;
        const formatLabels = {
          IN_PERSON: "In person",
          ONLINE_SYNCHRONOUS: "Online, synchronous",
          ONLINE_ASYNCHRONOUS: "Online, asynchronous",
          HYBRID: "Hybrid",
          OTHER: review.deliveryFormatDetails || "Other",
          NOT_REPORTED: "Not reported"
        };
        const gradeLabels = {
          P: "Pass",
          NP: "No Pass",
          S: "Satisfactory",
          U: "Unsatisfactory",
          I: "Incomplete",
          W: "Withdrawal",
          OTHER: review.gradeDetails || "Other",
          NOT_REPORTED: "Not reported"
        };
        const metadata = document.createElement("p");
        metadata.className = "course-review-review-metadata";
        metadata.textContent =
          `Term taken: ${review.termTaken === "NOT_REPORTED" ? "Not reported" : review.termTaken || "Not reported"} · ` +
          `Class Format: ${formatLabels[review.deliveryFormat] || "Not reported"} · ` +
          `Grade (self-reported): ${gradeLabels[review.grade] || review.grade || "Not reported"}`;
        item.append(heading, metadata, body);
        reviewList.append(item);
      }
    }

    async function openCourse(courseId) {
      currentCourseId = courseId;
      selectedRating = 0;
      reviewForm.reset();
      updateReviewMetadataFields();
      renderRatingButtons();
      listView.hidden = true;
      detailView.hidden = false;
      courseTitle.textContent = "";
      courseCode.textContent = "";
      detailRating.textContent = "";
      description.hidden = false;
      description.textContent = "Loading course details...";
      catalogSource.hidden = true;
      catalogSource.removeAttribute("href");
      sampleNote.hidden = true;
      skillTags.replaceChildren();
      prerequisites.textContent = "";
      reviewList.replaceChildren();
      reviewsStatus.textContent = "";
      submitStatus.textContent = "";
      proofStatus.textContent = "";

      try {
        const result = await readApiResponse(await fetch(
          `/api/course-reviews/courses/${encodeURIComponent(courseId)}`
        ));
        const course = result.course;
        courseCode.textContent = course.code;
        courseTitle.textContent = course.title;
        detailRating.textContent = ratingSummary(course.averageRating, course.reviewCount);
        description.textContent = course.description;
        if (course.catalog?.sourceUrl) {
          catalogSource.href = course.catalog.sourceUrl;
          catalogSource.textContent =
            `${course.catalog.name} · ${course.catalog.catalogYear} official catalog`;
          catalogSource.hidden = false;
        }
        description.hidden = course.isSample &&
          course.description === "Illustrative sample only; not an official catalog entry or degree requirement.";
        sampleNote.hidden = !course.isSample;
        skillTags.append(createSkillTags(course.skills));
        prerequisites.textContent = course.prerequisites.length
          ? `Prerequisites: ${course.prerequisites.map(({ code, title }) => `${code} · ${title}`).join(", ")}`
          : "No prerequisites listed.";
        renderVerificationControls(course);
        if (course.userReview) {
          selectedRating = course.userReview.rating;
          reviewBody.value = course.userReview.body;
          termTakenInput.value = course.userReview.termTaken === "NOT_REPORTED"
            ? ""
            : course.userReview.termTaken || "";
          deliveryFormatInput.value = course.userReview.deliveryFormat === "NOT_REPORTED"
            ? ""
            : course.userReview.deliveryFormat;
          deliveryFormatDetailsInput.value = course.userReview.deliveryFormatDetails || "";
          gradeInput.value = course.userReview.grade === "NOT_REPORTED"
            ? ""
            : course.userReview.grade;
          gradeDetailsInput.value = course.userReview.gradeDetails || "";
          updateReviewMetadataFields();
          submitButton.textContent = "Update review";
        } else {
          reviewBody.value = "";
          submitButton.textContent = "Submit review";
        }
        renderRatingButtons();
        renderReviews(course.reviews);
      } catch (error) {
        description.textContent = error instanceof Error
          ? error.message
          : "We could not load this course.";
      }
    }

    sendCodeButton.addEventListener("click", async () => {
      sendCodeButton.disabled = true;
      emailVerificationStatus.textContent = "Sending your verification code...";
      try {
        await readApiResponse(await fetch("/api/auth/school-email/request-code", {
          method: "POST"
        }));
        codeRequested = true;
        emailCodeForm.hidden = false;
        emailVerificationStatus.textContent = "Check your university inbox for a six-digit code.";
        emailCodeInput.focus();
      } catch (error) {
        emailVerificationStatus.textContent = error instanceof Error
          ? error.message
          : "We could not send a verification code.";
      } finally {
        sendCodeButton.disabled = false;
      }
    });

    emailCodeForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      emailVerificationStatus.textContent = "Verifying your email...";
      try {
        await readApiResponse(await fetch("/api/auth/school-email/verify-code", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: emailCodeInput.value })
        }));
        if (currentUser) currentUser.schoolEmailVerified = true;
        codeRequested = false;
        emailVerificationStatus.textContent = "Your university email is verified.";
        if (currentCourseId) await openCourse(currentCourseId);
      } catch (error) {
        emailVerificationStatus.textContent = error instanceof Error
          ? error.message
          : "We could not verify your email.";
      }
    });

    proofForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!currentCourseId) return;
      const file = proofInput.files && proofInput.files[0];
      if (!file) {
        proofStatus.textContent = "Choose a PDF document to upload.";
        return;
      }
      if (
        file.size > 5 * 1024 * 1024 ||
        (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf"))
      ) {
        proofStatus.textContent = "Choose a PDF transcript or course-completion document under 5 MB.";
        return;
      }

      const proofSubmitButton = proofForm.querySelector("button[type=submit]");
      proofSubmitButton.disabled = true;
      proofStatus.textContent = "Encrypting and submitting your proof...";
      try {
        await readApiResponse(await fetch(
          `/api/course-reviews/courses/${encodeURIComponent(currentCourseId)}/completion-proof`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mimeType: "application/pdf",
              data: await readFileAsBase64(file)
            })
          }
        ));
        proofForm.reset();
        proofStatus.textContent = "Your proof was submitted for admin review.";
        await openCourse(currentCourseId);
      } catch (error) {
        proofStatus.textContent = error instanceof Error
          ? error.message
          : "We could not submit your course-completion proof.";
      } finally {
        proofSubmitButton.disabled = false;
      }
    });

    backButton.addEventListener("click", () => {
      detailView.hidden = true;
      listView.hidden = false;
      currentCourseId = null;
    });

    searchInput.addEventListener("input", renderCourses);

    reviewForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (isSubmitting || !currentCourseId) return;
      if (!selectedRating) {
        submitStatus.textContent = "Choose a star rating before submitting.";
        return;
      }

      isSubmitting = true;
      submitButton.disabled = true;
      submitStatus.textContent = "Saving your review...";
      try {
        const result = await readApiResponse(await fetch(
          `/api/course-reviews/courses/${encodeURIComponent(currentCourseId)}/reviews`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              rating: selectedRating,
              termTaken: termTakenInput.value,
              deliveryFormat: deliveryFormatInput.value,
              deliveryFormatDetails: deliveryFormatDetailsInput.value,
              grade: gradeInput.value,
              gradeDetails: gradeDetailsInput.value,
              body: reviewBody.value
            })
          }
        ));
        submitStatus.textContent = "Your review has been saved.";
        await openCourse(result.course.id);
        submitStatus.textContent = "Your review has been saved.";
        await loadCourses();
      } catch (error) {
        submitStatus.textContent = error instanceof Error
          ? error.message
          : "We could not save your review.";
      } finally {
        isSubmitting = false;
        submitButton.disabled = false;
      }
    });

    deliveryFormatInput.addEventListener("change", updateReviewMetadataFields);
    gradeInput.addEventListener("change", updateReviewMetadataFields);
    createRatingButtons();
    document.addEventListener("sherpa:session-changed", () => {
      loadCurrentUser().then(loadCourses).catch((error) => {
        listStatus.textContent = error instanceof Error
          ? error.message
          : "We could not load your Sherpa account.";
      });
    });
    loadCurrentUser().then(loadCourses).catch((error) => {
      listStatus.textContent = error instanceof Error
        ? error.message
        : "We could not load your Sherpa account.";
    });
  });
});
