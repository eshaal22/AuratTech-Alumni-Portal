/*
 * Shows the floating AI button on every signed-in portal page:
 * "Admin AI Copilot" for admins, "Alumni AI Assistant" for alumni.
 * Pages that already mount one (Home, My Profile, Admin) are unaffected:
 * both copilots skip mounting when a button is already on the page.
 */
import { supabase } from "../lib/supabaseClient";
import { mountAdminCopilot } from "./adminCopilot";
import { mountAlumniCopilot } from "./alumniCopilot";

const PROFILE_COLUMNS = "full_name, skills, fellowship_track, current_role, work_mode, bio, open_to";

export async function mountPortalAssistant(): Promise<void> {
    if (document.querySelector(".at-ai-root")) return;
    const { data } = await supabase.auth.getUser();
    const user = data.user;
    if (!user) return;

    if (user.app_metadata?.role === "admin") {
        mountAdminCopilot({ supabase });
        return;
    }

    const { data: profile } = await supabase
        .from("profiles")
        .select(PROFILE_COLUMNS)
        .eq("id", user.id)
        .maybeSingle();
    mountAlumniCopilot({
        supabase,
        userId: user.id,
        userEmail: user.email,
        profile: profile || undefined
    });
}
