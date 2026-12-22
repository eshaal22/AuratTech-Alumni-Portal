import { supabase } from "./supabaseClient";
import { escapeHtml, formatDate, PortalContent } from "./portalData";

/*
 * Admin replies, official responses and thread pins.
 *
 * All three are stored as ordinary `discussion_reply` rows in portal_content,
 * so no schema change is needed:
 *   - reply to a thread:        metadata { thread_id, is_admin: true, official? }
 *   - reply to a safety review: metadata { review_id, is_admin: true, official? }
 *   - pin on a thread:          metadata { thread_id, is_admin: true, admin_pin: true }
 *
 * Only admins may update or delete other people's rows (RLS), so edits,
 * deletes, "official" toggles and unpins are admin-only on the server.
 * A member could still insert a reply row that claims `is_admin`, so pages
 * never trust the flag alone: see verifiedAdminIds().
 */

export const ADMIN_AUTHOR_NAME = "AuratTech Admin";

export function isAdminFlagged(row: PortalContent): boolean {
    return row.metadata?.is_admin === true;
}

export function isPinMarker(row: PortalContent): boolean {
    return row.metadata?.admin_pin === true;
}

export function isOfficial(row: PortalContent): boolean {
    return row.metadata?.official === true;
}

/**
 * Authors whose admin-flagged rows are genuine.
 * Only approved members with a complete profile can post, and every member can
 * read those profiles, so an admin-flagged row whose author has a readable
 * member profile was not written by an admin and is ignored.
 */
export async function verifiedAdminIds(rows: PortalContent[]): Promise<Set<string>> {
    const ids = [...new Set(rows.filter(isAdminFlagged).map(row => row.created_by))].filter(Boolean);
    if (!ids.length) return new Set();
    const { data, error } = await supabase.from("profiles").select("id").in("id", ids);
    if (error) return new Set();
    const memberIds = new Set(((data || []) as { id: string }[]).map(row => String(row.id)));
    return new Set(ids.filter(id => !memberIds.has(id)));
}

export function adminBadge(): string {
    return '<span class="admin-reply-badge">Admin</span>';
}

export function officialBadge(): string {
    return '<span class="admin-official-badge">Official response</span>';
}

export function pinnedBadge(): string {
    return '<span class="admin-pinned-badge">Pinned by admin</span>';
}

/** Timestamp line for an admin reply, with an "edited" note when it changed. */
export function adminReplyTime(createdAt: string, editedAt?: string): string {
    const posted = formatDate(createdAt, { dateStyle: "medium", timeStyle: "short" });
    const edited = editedAt ? formatDate(editedAt, { dateStyle: "medium", timeStyle: "short" }) : "";
    return `<time datetime="${escapeHtml(createdAt)}">${escapeHtml(posted)}</time>${edited ? ` <span class="admin-reply-edited">· edited ${escapeHtml(edited)}</span>` : ""}`;
}
