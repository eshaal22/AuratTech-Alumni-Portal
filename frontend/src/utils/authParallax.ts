// Mouse-move parallax for the left panel on Sign In and Create Account.
// Visual only: it sets two CSS variables (--px, --py, from -1 to 1) on the panel.
// The ornaments sit at different depths, so moving the perspective origin
// shifts each by a different amount; the illustration tilts slightly.

const panel = document.querySelector<HTMLElement>(".welcome-section, .brand-panel");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

if (panel && !reduceMotion && finePointer) {
    let frame = 0;
    let nextX = 0;
    let nextY = 0;

    const apply = () => {
        frame = 0;
        panel.style.setProperty("--px", nextX.toFixed(3));
        panel.style.setProperty("--py", nextY.toFixed(3));
    };

    const queue = (x: number, y: number) => {
        nextX = x;
        nextY = y;
        if (!frame) frame = window.requestAnimationFrame(apply);
    };

    panel.addEventListener("pointermove", event => {
        const box = panel.getBoundingClientRect();
        const x = ((event.clientX - box.left) / box.width) * 2 - 1;
        const y = ((event.clientY - box.top) / box.height) * 2 - 1;
        queue(Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y)));
    });

    panel.addEventListener("pointerleave", () => queue(0, 0));
}
