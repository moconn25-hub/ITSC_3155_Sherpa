function schoolEmailSigninStatus(root, message) {
  root.querySelector("[data-school-email-status]").textContent = message;
}

document.addEventListener("submit", async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  const root = form.closest("[data-school-email-signin]");
  if (!root) return;

  if (form.matches("[data-school-email-request]")) {
    event.preventDefault();
    const emailInput = root.querySelector("[data-school-email]");
    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    schoolEmailSigninStatus(root, "Requesting your sign-in code...");

    try {
      const response = await fetch("/api/auth/school-email/signin/request-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailInput.value })
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "We could not request a sign-in code.");
      }

      emailInput.disabled = true;
      root.querySelector("[data-school-email-verify]").hidden = false;
      submitButton.textContent = "Resend sign-in code";
      schoolEmailSigninStatus(
        root,
        "If this email belongs to an existing student account, a code will arrive shortly. Check your inbox and spam folder."
      );
      root.querySelector("[data-school-code]").focus();
    } catch (error) {
      schoolEmailSigninStatus(
        root,
        error instanceof Error ? error.message : "We could not request a sign-in code."
      );
    } finally {
      submitButton.disabled = false;
    }
    return;
  }

  if (!form.matches("[data-school-email-verify]")) return;
  event.preventDefault();
  const emailInput = root.querySelector("[data-school-email]");
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  schoolEmailSigninStatus(root, "Verifying your sign-in code...");

  try {
    const response = await fetch("/api/auth/school-email/signin/verify-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: emailInput.value,
        code: root.querySelector("[data-school-code]").value
      })
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "We could not verify your sign-in code.");
    }

    root.querySelector("[data-school-email-request]").reset();
    form.reset();
    emailInput.disabled = false;
    root.querySelector("[data-school-email-verify]").hidden = true;
    root.querySelector('[data-school-email-request] button[type="submit"]').textContent =
      "Send sign-in code";
    schoolEmailSigninStatus(root, "Signed in. Opening Course Reviews...");
    document.dispatchEvent(new CustomEvent("sherpa:school-email-signin-success", {
      detail: { user: result.user }
    }));
  } catch (error) {
    schoolEmailSigninStatus(
      root,
      error instanceof Error ? error.message : "We could not verify your sign-in code."
    );
  } finally {
    submitButton.disabled = false;
  }
});

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-school-email-change]");
  if (!button) return;
  const root = button.closest("[data-school-email-signin]");
  if (!root) return;

  const emailInput = root.querySelector("[data-school-email]");
  root.querySelector("[data-school-email-verify]").reset();
  root.querySelector("[data-school-email-verify]").hidden = true;
  emailInput.disabled = false;
  schoolEmailSigninStatus(root, "");
  emailInput.focus();
});
