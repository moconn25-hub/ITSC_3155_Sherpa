document.addEventListener("DOMContentLoaded", () => {
  const status = document.querySelector(".admin-status");
  const list = document.querySelector(".verification-list");

  async function readResponse(response) {
    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error("The verification service returned an invalid response.");
    }
    if (!response.ok) {
      throw new Error(result.error || "The verification request failed.");
    }
    return result;
  }

  function createRequestCard(request) {
    const card = document.createElement("article");
    card.className = "verification-card";
    card.dataset.verificationId = request.id;

    const heading = document.createElement("h2");
    heading.textContent = `${request.course.code} · ${request.course.title}`;
    const student = document.createElement("p");
    student.textContent =
      `${request.student.firstName} ${request.student.lastName} · ${request.student.email}`;
    const submitted = document.createElement("p");
    const date = new Date(request.createdAt);
    submitted.textContent = `Submitted ${Number.isNaN(date.getTime())
      ? "recently"
      : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date)}`;

    const actions = document.createElement("div");
    actions.className = "verification-actions";
    const evidence = document.createElement("a");
    evidence.href = `/api/course-verifications/${encodeURIComponent(request.id)}/evidence`;
    evidence.textContent = "Download proof (PDF)";
    evidence.setAttribute("aria-label", `Download PDF proof for ${student.textContent}`);
    const approve = document.createElement("button");
    approve.className = "verification-approve";
    approve.type = "button";
    approve.textContent = "Approve";
    approve.addEventListener("click", () => decide(request.id, "APPROVED", card));
    const reject = document.createElement("button");
    reject.className = "verification-reject";
    reject.type = "button";
    reject.textContent = "Reject";
    reject.addEventListener("click", () => decide(request.id, "REJECTED", card));
    actions.append(evidence, approve, reject);
    card.append(heading, student, submitted, actions);
    return card;
  }

  async function loadRequests() {
    status.textContent = "Loading requests...";
    try {
      const { verifications } = await readResponse(
        await fetch("/api/course-verifications/pending")
      );
      list.replaceChildren(...verifications.map(createRequestCard));
      status.textContent = verifications.length
        ? `${verifications.length} request${verifications.length === 1 ? "" : "s"} awaiting review.`
        : "There are no course-completion proofs awaiting review.";
    } catch (error) {
      status.textContent = error instanceof Error
        ? error.message
        : "We could not load course-completion proofs.";
    }
  }

  async function decide(id, decision, card) {
    const buttons = card.querySelectorAll("button");
    buttons.forEach((button) => { button.disabled = true; });
    status.textContent = decision === "APPROVED"
      ? "Approving proof..."
      : "Rejecting proof...";
    try {
      await readResponse(await fetch(`/api/course-verifications/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision })
      }));
      card.remove();
      status.textContent = decision === "APPROVED"
        ? "Proof approved. The student can now submit a course review."
        : "Proof rejected. The uploaded document has been deleted.";
      if (!list.children.length) {
        status.textContent += " No requests remain.";
      }
    } catch (error) {
      status.textContent = error instanceof Error
        ? error.message
        : "We could not update this proof request.";
      buttons.forEach((button) => { button.disabled = false; });
    }
  }

  loadRequests();
});
