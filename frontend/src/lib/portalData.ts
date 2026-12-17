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
}

export async function hydratePortalHeader(): Promise<void> {
    formatTodayDate();
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return;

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
