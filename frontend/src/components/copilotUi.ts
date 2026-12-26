// Shared drawer behaviour for the Alumni AI Assistant and the Admin AI Copilot:
// launcher label + context dot, role badge, New chat, copy on replies, Esc to close.

export type CopilotRole = "assistant" | "user" | "error";

const SEEN_KEY = "at-ai-seen";

export async function copyText(text: string): Promise<void> {
    if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        return;
    }
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.append(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    if (!copied) throw new Error("Copying is not available in this browser.");
}

/** Adds a message; assistant replies get their own Copy button unless `copy` is false. */
export function addMessage(container: HTMLElement, text: string, role: CopilotRole, copy = role === "assistant"): HTMLParagraphElement {
    const message = document.createElement("p");
    message.className = "at-ai-message";
    message.dataset.role = role;
    message.textContent = text;
    container.append(message);
    if (copy) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "at-ai-copy";
        button.textContent = "Copy";
        button.setAttribute("aria-label", "Copy this response");
        button.addEventListener("click", async () => {
            try {
                await copyText(text);
                button.textContent = "Copied";
                window.setTimeout(() => { button.textContent = "Copy"; }, 1600);
            } catch (error) {
                addMessage(container, error instanceof Error ? error.message : "Copying failed.", "error");
            }
        });
        container.append(button);
    }
    container.scrollTop = container.scrollHeight;
    return message;
}

/** Launcher content: icon, label and a small context dot shown until the drawer is first opened. */
export function fillLauncher(launcher: HTMLButtonElement, icon: string, label: string): void {
    launcher.textContent = "";
    const iconSpan = document.createElement("span");
    iconSpan.className = "at-ai-launcher-icon";
    iconSpan.setAttribute("aria-hidden", "true");
    iconSpan.textContent = icon;
    const labelSpan = document.createElement("span");
    labelSpan.textContent = label;
    launcher.append(iconSpan, labelSpan);
    if (sessionStorage.getItem(SEEN_KEY) !== "1") {
        const dot = document.createElement("span");
        dot.className = "at-ai-dot";
        dot.setAttribute("aria-hidden", "true");
        launcher.append(dot);
        launcher.setAttribute("aria-description", "Quick actions for this page are ready");
    }
}

/** Role badge above the title, plus a New chat button beside Close. */
export function addHeaderControls(heading: HTMLElement, header: HTMLElement, close: HTMLButtonElement, roleLabel: string, onNewChat: () => void): void {
    const badge = document.createElement("span");
    badge.className = "at-ai-badge";
    badge.textContent = roleLabel;
    heading.prepend(badge);

    const actions = document.createElement("div");
    actions.className = "at-ai-header-actions";
    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "at-ai-new";
    reset.textContent = "New chat";
    reset.setAttribute("aria-label", "Start a new chat and clear this conversation");
    reset.addEventListener("click", onNewChat);
    header.append(actions);
    actions.append(reset, close);
}

/** Open/close wiring: launcher toggles, Close and Esc close and return focus to the launcher. */
export function bindDrawer(launcher: HTMLButtonElement, drawer: HTMLElement, close: HTMLButtonElement, input: HTMLInputElement): void {
    const setOpen = (open: boolean, returnFocus = false) => {
        drawer.hidden = !open;
        launcher.setAttribute("aria-expanded", String(open));
        if (open) {
            sessionStorage.setItem(SEEN_KEY, "1");
            launcher.querySelector(".at-ai-dot")?.remove();
            launcher.removeAttribute("aria-description");
            input.focus();
        } else if (returnFocus) {
            launcher.focus();
        }
    };
    launcher.addEventListener("click", () => setOpen(Boolean(drawer.hidden)));
    close.addEventListener("click", () => setOpen(false, true));
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && !drawer.hidden) {
            event.stopPropagation();
            setOpen(false, true);
        }
    });
}

const PAGE_GUIDES: Record<string, string> = {
    "dashboard": "You are on Home. It shows pinned announcements, the latest verified opportunities and upcoming events, so you can catch up in one place.",
    "directory": "You are on the Alumni Directory. Search by name, skill or university, filter by city, cluster, track or skill, and open a profile to connect with another alumna.",
    "opportunities": "You are on Verified Opportunities. Browse jobs, internships and fellowships checked by the AuratTech team, save the ones you like, and post a new one for review.",
    "events": "You are on Community Events. See upcoming sessions, live event alerts, and RSVP to save your seat.",
    "community": "You are on the Community hub. Read and start discussions, ask questions, and see company safety reviews shared by other alumnae.",
    "discussions": "You are on Discussions. Start a thread, reply to others, and mark helpful answers. Official replies from the AuratTech team are labelled.",
    "safety": "You are on Company Safety Reviews. Read honest workplace reviews from alumnae and share your own experience anonymously to help others choose safely.",
    "project-showcase": "You are on the Project Showcase. Discover approved alumni projects, filter by cluster, and submit your own work with a GitHub, GitLab, Bitbucket or Hugging Face link.",
    "profile-setup": "You are on My Profile. Keep your skills, role, work mode and what you are open to up to date so the right people and opportunities can find you.",
    "admin": "You are in the Admin Control Center. Review alumni applications, manage verified opportunities, events, news and project approvals, and reply to community posts."
};

export function explainCurrentPage(): string {
    const file = (location.pathname.split("/").pop() || "dashboard.html").replace(/\.html$/, "") || "dashboard";
    const heading = document.querySelector(".content-wrapper h1, main h1")?.textContent?.replace(/\s+/g, " ").trim();
    const guide = PAGE_GUIDES[file] || "This page is part of your AuratTech Alumni Portal.";
    return heading ? `${guide}\n\nSection heading: ${heading}` : guide;
}
