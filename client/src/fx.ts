export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function animate(
  element: Element | null,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions = {},
): void {
  if (!element || prefersReducedMotion() || typeof element.animate !== "function") return;
  element.animate(keyframes, {
    duration: 240,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    fill: "both",
    ...options,
  });
}

export function chipPop(element: Element | null): void {
  animate(
    element,
    [
      { transform: "translateY(0) scale(1)" },
      { transform: "translateY(-3px) scale(1.08)" },
      { transform: "translateY(0) scale(1)" },
    ],
    { duration: 220 },
  );
}

export function cardDeal(element: Element | null, index = 0): void {
  animate(
    element,
    [
      { opacity: 0, transform: "translateY(-24px) rotate(-4deg) scale(0.92)" },
      { opacity: 1, transform: "translateY(0) rotate(0deg) scale(1)" },
    ],
    { duration: 260, delay: Math.min(index, 8) * 45 },
  );
}

export function flipReveal(element: Element | null): void {
  animate(
    element,
    [
      { transform: "rotateY(-90deg)" },
      { transform: "rotateY(0deg)" },
    ],
    { duration: 380, easing: "ease-out" },
  );
}
