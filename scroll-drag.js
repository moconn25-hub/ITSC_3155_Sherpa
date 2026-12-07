(() => {
  const interactiveSelector =
    "a, button, input, select, textarea, label, [role='button'], [contenteditable='true']";
  let activeDrag = null;
  let suppressClick = false;

  document.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || event.pointerType === "touch" ||
        !(event.target instanceof Element)) {
      return;
    }

    const scroller = event.target.closest("[data-drag-scroll]");
    if (!scroller || event.target.closest(interactiveSelector)) {
      return;
    }

    activeDrag = {
      pointerId: event.pointerId,
      scroller,
      axis: scroller.dataset.dragScroll || "y",
      startX: event.clientX,
      startY: event.clientY,
      startScrollLeft: scroller.scrollLeft,
      startScrollTop: scroller.scrollTop,
      moved: false
    };
  });

  document.addEventListener("pointermove", (event) => {
    if (!activeDrag || event.pointerId !== activeDrag.pointerId) {
      return;
    }

    const deltaX = event.clientX - activeDrag.startX;
    const deltaY = event.clientY - activeDrag.startY;
    if (!activeDrag.moved && Math.hypot(deltaX, deltaY) > 4) {
      activeDrag.moved = true;
      activeDrag.scroller.classList.add("is-dragging");
    }
    if (!activeDrag.moved) {
      return;
    }

    event.preventDefault();
    if (activeDrag.axis !== "x") {
      activeDrag.scroller.scrollTop = activeDrag.startScrollTop - deltaY;
    }
    if (activeDrag.axis === "x" || activeDrag.axis === "both") {
      activeDrag.scroller.scrollLeft = activeDrag.startScrollLeft - deltaX;
    }
  }, { passive: false });

  function finishDrag(event) {
    if (!activeDrag || event.pointerId !== activeDrag.pointerId) {
      return;
    }

    suppressClick = activeDrag.moved;
    activeDrag.scroller.classList.remove("is-dragging");
    activeDrag = null;
    if (suppressClick) {
      window.setTimeout(() => {
        suppressClick = false;
      }, 0);
    }
  }

  document.addEventListener("pointerup", finishDrag);
  document.addEventListener("pointercancel", finishDrag);
  document.addEventListener("click", (event) => {
    if (!suppressClick) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    suppressClick = false;
  }, true);
})();
