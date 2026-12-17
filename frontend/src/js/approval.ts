import { supabase } from "../lib/supabaseClient";

const statusText = document.getElementById("approvalStatusText");
const continueSetupLink = document.getElementById("continueSetupLink") as HTMLAnchorElement | null;

async function loadApprovalStatus() {
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (!userData.user) {
        window.location.replace("index.html");
        return;
    }
    if (authError) {
        if (statusText) statusText.textContent = authError.message;
        return;
    }

    const { data: profile, error } = await supabase
        .from("profiles")
        .select("approval_status, profile_completed")
        .eq("id", userData.user.id)
        .maybeSingle();
    if (error) {
        if (statusText) statusText.textContent = error.message;
        return;
    }
    if (!profile) {
        if (statusText) statusText.textContent = "Your profile could not be found. Please contact the AuratTech team.";
        return;
    }
    const { data: privateProfile, error: privateError } = await supabase
        .from("profile_private")
        .select("email")
        .eq("id", userData.user.id)
        .maybeSingle();
    if (privateError) {
        if (statusText) statusText.textContent = privateError.message;
        return;
    }
    const email = privateProfile?.email || userData.user.email || "";

    const isApproved = profile.approval_status === "approved";
    if (statusText) {
        statusText.textContent = profile.approval_status === "rejected"
            ? "Status: Your application was not approved. Please contact the AuratTech team."
            : isApproved
                ? `Status: Approved for ${email}. You can continue to profile setup.`
                : `Status: Pending review for ${email}.`;
        statusText.style.color = isApproved ? "#0F766E" : "#6B5773";
        statusText.style.fontWeight = "700";
    }
    if (continueSetupLink) {
        continueSetupLink.hidden = !isApproved;
        continueSetupLink.href = profile.profile_completed
            ? "dashboard.html"
            : "profile-setup.html?mode=edit";
    }
}

void loadApprovalStatus();
