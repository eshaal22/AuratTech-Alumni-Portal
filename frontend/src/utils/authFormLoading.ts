// Visual loading state for the Sign In and Create Account buttons.
// It only adds a class while a submission is in flight: the auth scripts are untouched.
// The state ends when the page shows a message (every outcome does) or navigates away.

const SAFETY_TIMEOUT_MS = 30000;

function watchForm(formId: string, messageId: string) {
    const form = document.getElementById(formId);
    const message = document.getElementById(messageId);
    if (!(form instanceof HTMLFormElement)) return;
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!button) return;

    let timer = 0;
    const stop = () => {
        window.clearTimeout(timer);
        button.classList.remove("is-loading");
        button.removeAttribute("aria-busy");
    };

    // Capture phase: runs before the page's own submit handler, so a message it
    // shows straight away (a validation error) still ends the loading state.
    window.addEventListener("submit", event => {
        if (event.target !== form) return;
        button.classList.add("is-loading");
        button.setAttribute("aria-busy", "true");
        window.clearTimeout(timer);
        timer = window.setTimeout(stop, SAFETY_TIMEOUT_MS);
    }, true);

    if (message) new MutationObserver(stop).observe(message, { childList: true, characterData: true, subtree: true });
    window.addEventListener("pageshow", stop);
}

watchForm("loginForm", "message");
watchForm("registerForm", "registerMessage");
