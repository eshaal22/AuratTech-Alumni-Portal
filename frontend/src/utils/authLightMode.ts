// Sign In and Create Account are always light. Visiting them also clears a
// saved dark-mode choice, so every sign-in starts the portal in Light Mode.
localStorage.removeItem("aurattech-theme");
delete document.body.dataset.theme;
