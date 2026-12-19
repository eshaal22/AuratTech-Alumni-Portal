import { supabase } from "./supabaseClient";

/**
 * Report a portal_content row for admin review.
 * Mirrors reportCommunityPost in src/js/community.ts (which cannot be imported
 * on its own because it auto-initialises on load): try the canonical
 * `content_id` column first, then fall back to the legacy `post_id` column.
 */
export async function reportContent(contentId: string, reason: string): Promise<void> {
    if (!contentId || contentId.startsWith("sample-") || contentId.startsWith("seed-")) return;
    const { data: userRes } = await supabase.auth.getUser();
    const reporterId = userRes?.user?.id ?? null;

    const canonical = await supabase.from("content_reports").insert({
        content_id: contentId,
        reporter_id: reporterId,
        reason
    });
    let error = canonical.error;
    if (error?.code === "42703") {
        const legacy = await supabase.from("content_reports").insert({
            post_id: contentId,
            reporter_id: reporterId,
            reason
        });
        error = legacy.error;
    }
    if (error) {
        throw new Error(error.code === "23505" ? "You have already reported this post." : error.message);
    }
}
