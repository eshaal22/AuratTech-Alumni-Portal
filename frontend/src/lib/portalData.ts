import { mountMobileNav } from "../components/mobileNav";
export type PortalContentType =
    | "announcement"
    | "opportunity"
    | "event"
    | "community_post"
    | "project"
    | "feature_suggestion"
    | "discussion_thread"
    | "discussion_reply"
    | "safety_review";

export type PortalContent = {
    id: string;
    type: PortalContentType;
    created_by: string;
    title: string;
    body: string;
    status: "published" | "pending" | "approved" | "rejected";
    metadata: Record<string, unknown>;
    created_at: string;
};

import { supabase } from "./supabaseClient";

export function formatTodayDate(): void {
    const dateText = new Date().toLocaleDateString("en-PK", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
    document.querySelectorAll<HTMLElement>(".topbar-date, #currentDate, #communityDate, #eventsDate, #adminDate").forEach(element => {
        element.textContent = dateText;
    });
    initPortalTheme();
    mountMobileNav();
}

/**
 * Light mode by default (the system dark setting is ignored). Dark mode is
 * opt-in from the top-bar toggle and remembered in localStorage until the
 * next sign-in, when the Sign In page resets it.
 */
export function initPortalTheme(): void {
    const isDark = localStorage.getItem("aurattech-theme") === "dark";
    applyPortalTheme(isDark);

    if (document.querySelector(".at-theme-toggle")) return;
    const topbarRight = document.querySelector<HTMLElement>(".topbar-right");
    if (!topbarRight) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "at-theme-toggle";
    button.setAttribute("aria-label", "Dark mode");
    button.setAttribute("aria-pressed", String(isDark));
    button.innerHTML = `<span class="at-theme-icon" aria-hidden="true">${isDark ? "☾" : "☀"}</span><span class="at-theme-label">${isDark ? "Dark" : "Light"}</span>`;
    button.addEventListener("click", () => applyPortalTheme(document.body.dataset.theme !== "dark"));
    topbarRight.prepend(button);
}

function applyPortalTheme(isDark: boolean): void {
    if (isDark) {
        document.body.dataset.theme = "dark";
        localStorage.setItem("aurattech-theme", "dark");
    } else {
        delete document.body.dataset.theme;
        localStorage.removeItem("aurattech-theme");
    }
    document.querySelectorAll<HTMLElement>(".at-theme-toggle").forEach(button => {
        button.setAttribute("aria-pressed", String(isDark));
        const icon = button.querySelector<HTMLElement>(".at-theme-icon");
        const label = button.querySelector<HTMLElement>(".at-theme-label");
        if (icon) icon.textContent = isDark ? "☾" : "☀";
        if (label) label.textContent = isDark ? "Dark" : "Light";
    });
}

export async function hydratePortalHeader(): Promise<void> {
    formatTodayDate();
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return;
    // Floating AI button on every signed-in page (loaded separately to keep pages light).
    void import("../components/portalAssistant").then(module => module.mountPortalAssistant());
    void showUnreadMessageCount(userData.user.id);

    const [{ data: profile }, { data: privateProfile }] = await Promise.all([
        supabase
            .from("profiles")
            .select("full_name")
            .eq("id", userData.user.id)
            .maybeSingle<{ full_name: string | null }>(),
        supabase
            .from("profile_private")
            .select("photo_path")
            .eq("id", userData.user.id)
            .maybeSingle<{ photo_path: string | null }>()
    ]);

    const metadataName = typeof userData.user.user_metadata?.full_name === "string"
        ? userData.user.user_metadata.full_name
        : "";
    const fullName = String(profile?.full_name || metadataName || userData.user.email?.split("@")[0] || "Alumni Member").trim();
    const initials = fullName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map(part => part[0]?.toUpperCase())
        .join("") || "A";

    document.querySelectorAll<HTMLElement>("#topName, #memberName, #communityName, #eventsName").forEach(element => {
        element.textContent = element.id === "memberName"
            ? (fullName.split(/\s+/)[0] || "Alumni")
            : fullName;
    });
    document.querySelectorAll<HTMLElement>("#topAvatar, #communityAvatar, #eventsAvatar").forEach(element => {
        element.textContent = initials;
    });

    if (privateProfile?.photo_path) {
        const { data } = await supabase.storage.from("avatars").createSignedUrl(privateProfile.photo_path, 300);
        if (data?.signedUrl) {
            document.querySelectorAll<HTMLElement>("#topAvatar, #communityAvatar, #eventsAvatar").forEach(element => {
                element.textContent = "";
                const image = document.createElement("img");
                image.src = data.signedUrl;
                image.alt = fullName;
                image.style.width = "100%";
                image.style.height = "100%";
                image.style.objectFit = "cover";
                image.style.borderRadius = "inherit";
                element.appendChild(image);
            });
        }
    }
}

export function escapeHtml(value: unknown): string {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

export function inputValue(id: string): string {
    const element = document.getElementById(id);
    return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement
        ? element.value.trim()
        : "";
}

export function safeHttpUrl(value: unknown): string {
    try {
        const url = new URL(String(value ?? ""));
        return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
    } catch {
        return "";
    }
}

export function formatDate(value: string, options?: Intl.DateTimeFormatOptions): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-PK", options);
}

/** Unread private messages, shown as a badge on the sidebar's Messages link. */
async function showUnreadMessageCount(userId: string): Promise<void> {
    const badges = document.querySelectorAll<HTMLElement>("[data-unread-count]");
    if (!badges.length) return;
    const { count, error } = await supabase
        .from("direct_messages")
        .select("id", { count: "exact", head: true })
        .eq("recipient_id", userId)
        .is("read_at", null);
    if (error) return;
    badges.forEach(badge => {
        badge.textContent = count ? String(count > 99 ? "99+" : count) : "";
        badge.hidden = !count;
        badge.setAttribute("aria-label", `${count} unread`);
    });
}
