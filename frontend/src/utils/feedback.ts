/*
 * Small shared UI feedback helpers: toast confirmations and skeleton loaders.
 * Toasts live in one polite live region so screen readers announce them.
 */

type ToastTone = "success" | "info" | "error";

let toastRegion: HTMLElement | null = null;

function region(): HTMLElement {
    if (toastRegion && document.body.contains(toastRegion)) return toastRegion;
    toastRegion = document.createElement("div");
    toastRegion.className = "at-toast-region";
    toastRegion.setAttribute("role", "status");
    toastRegion.setAttribute("aria-live", "polite");
    document.body.appendChild(toastRegion);
    return toastRegion;
}

/** Show a short confirmation that fades away after a few seconds. */
export function showToast(message: string, tone: ToastTone = "success"): void {
    if (!message) return;
    const toast = document.createElement("div");
    toast.className = `at-toast is-${tone}`;
    toast.textContent = message;
    region().appendChild(toast);
    window.setTimeout(() => toast.classList.add("is-leaving"), 3600);
    window.setTimeout(() => toast.remove(), 4000);
}

/** Placeholder cards shown while a list loads. */
export function skeletonCards(count = 3, extraClass = ""): string {
    return Array.from({ length: count }, () => `
        <div class="at-skeleton-card ${extraClass}" aria-hidden="true">
            <span class="at-skeleton-line is-short"></span>
            <span class="at-skeleton-line is-title"></span>
            <span class="at-skeleton-line"></span>
            <span class="at-skeleton-line is-mid"></span>
        </div>
    `).join("");
}
