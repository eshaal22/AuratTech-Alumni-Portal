/*
 * Mobile navigation drawer.
 * On narrow screens (CSS hides the sidebar below 720px) a "Menu" button in the
 * top bar slides the same dark purple sidebar in from the left. The sidebar's
 * links, bottom community card and Sign Out button are unchanged.
 */

const MOBILE_QUERY = "(max-width: 720px)";

export function mountMobileNav(): void {
    const sidebar = document.querySelector<HTMLElement>(".sidebar");
    const topbar = document.querySelector<HTMLElement>(".topbar");
    if (!sidebar || !topbar || document.querySelector(".at-nav-toggle")) return;

    if (!sidebar.id) sidebar.id = "portalSidebar";
    sidebar.setAttribute("aria-label", sidebar.getAttribute("aria-label") || "Main navigation");

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "at-nav-toggle";
    toggle.setAttribute("aria-controls", sidebar.id);
    toggle.setAttribute("aria-expanded", "false");
    toggle.innerHTML = '<span class="at-nav-toggle-bars" aria-hidden="true"><span></span><span></span><span></span></span><span class="at-nav-toggle-label">Menu</span>';
    topbar.prepend(toggle);

    const backdrop = document.createElement("div");
    backdrop.className = "at-nav-backdrop";
    backdrop.hidden = true;
    document.body.appendChild(backdrop);

    const mobile = window.matchMedia(MOBILE_QUERY);

    function setOpen(open: boolean, returnFocus = true) {
        document.body.classList.toggle("at-nav-open", open);
        toggle.setAttribute("aria-expanded", String(open));
        backdrop.hidden = !open;
        if (open) {
            sidebar?.querySelector<HTMLElement>("a, button")?.focus();
        } else if (returnFocus && mobile.matches) {
            toggle.focus();
        }
    }

    toggle.addEventListener("click", () => setOpen(!document.body.classList.contains("at-nav-open")));
    backdrop.addEventListener("click", () => setOpen(false));
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && document.body.classList.contains("at-nav-open")) setOpen(false);
    });
    sidebar.addEventListener("click", event => {
        const target = event.target;
        if (target instanceof Element && target.closest("a[href]") && mobile.matches) setOpen(false, false);
    });
    mobile.addEventListener("change", event => {
        if (!event.matches) setOpen(false, false);
    });
}
