document.addEventListener("DOMContentLoaded", () => {
    const form = document.querySelector("#qa-form");
    const status = document.querySelector("#qa-status");
    const submitButton = form.querySelector(".submit-button");
    const questionsApiUrl = "http://localhost:3000/api/questions";

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        status.textContent = "";

        if (!form.reportValidity()) {
            return;
        }

        const answerInputs = Array.from(form.querySelectorAll('input[name^="answer"]'));
        const checkedIndexes = Array.from(
            form.querySelectorAll('input[name="correct"]:checked'),
            (checkbox) => Number(checkbox.value)
        );

        const options = answerInputs.map((input, position) => ({
            text: input.value.trim(),
            isCorrect: checkedIndexes.includes(position),
            position
        })).filter((option) => option.text);

        if (!options.some((option) => option.isCorrect)) {
            status.textContent = "Check at least one filled answer as correct.";
            return;
        }

        submitButton.disabled = true;
        submitButton.textContent = "Submitting...";

        try {
            const response = await fetch(questionsApiUrl, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    courseName: "Introduction to algorithms",
                    prompt: form.elements.question.value.trim(),
                    options
                })
            });

            const responseText = await response.text();
            let result = {};

            if (responseText) {
                try {
                    result = JSON.parse(responseText);
                } catch {
                    throw new Error(
                        "The app server returned an unexpected response. Open this page at http://localhost:3000/QA/qa.html."
                    );
                }
            }

            if (!response.ok) {
                throw new Error(
                    result.error || "Could not submit the question. Confirm the app server is running."
                );
            }
            if (!responseText) {
                throw new Error(
                    "The app server returned an empty response. Run `node server.js` and open http://localhost:3000/QA/qa.html."
                );
            }

            status.textContent = "Question submitted successfully.";
            form.reset();
        } catch (error) {
            status.textContent = error.message;
        } finally {
            submitButton.disabled = false;
            submitButton.innerHTML = "<span aria-hidden=\"true\">+</span> Submit CS Q&amp;A";
        }
    });

    form.addEventListener("input", () => {
        status.textContent = "";
    });

    form.addEventListener("change", () => {
        status.textContent = "";
    });
});