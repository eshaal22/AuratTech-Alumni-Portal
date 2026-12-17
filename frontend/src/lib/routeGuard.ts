import { supabase } from "./supabaseClient";

type ProfileStatus = {
    approval_status: "pending" | "approved" | "rejected";
    profile_completed: boolean;
};

function showRouteError(message: string) {
    document.body.innerHTML = "";
    const main = document.createElement("main");
    main.setAttribute("role", "alert");
    main.style.cssText = "max-width:40rem;margin:10vh auto;padding:2rem;font:16px sans-serif;color:#321047";
    const title = document.createElement("h1");
    title.textContent = "Unable to verify your access";
    const detail = document.createElement("p");
    detail.textContent = message;
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "Retry";
    retry.addEventListener("click", () => window.location.reload());
    main.append(title, detail, retry);
    document.body.append(main);
}

async function guardRoute() {
    const path = window.location.pathname.toLowerCase();
    const isAdminPage = path.endsWith("/admin.html") || path.endsWith("/admin");
    const isApprovalPage = path.endsWith("/approval.html");
    const isProfilePage = path.endsWith("/profile-setup.html");

    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (!userData.user) {
        window.location.replace("index.html");
        return;
    }
    if (authError) {
        showRouteError(authError.message);
        return;
    }

    const isAdmin = userData.user.app_metadata?.role === "admin";
    if (isAdmin) {
        if (!isAdminPage) window.location.replace("admin.html");
        return;
    }
    if (isAdminPage) {
        window.location.replace("dashboard.html");
        return;
    }

    const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("approval_status, profile_completed")
        .eq("id", userData.user.id)
        .maybeSingle<ProfileStatus>();

    if (profileError) {
        showRouteError(profileError.message);
        return;
    }
    if (!profile) {
        showRouteError("Your profile could not be found. Please contact the AuratTech team.");
        return;
    }

    if (profile.approval_status !== "approved") {
        if (!isApprovalPage) window.location.replace("approval.html");
        return;
    }
    if (!profile.profile_completed && !isProfilePage) {
        window.location.replace("profile-setup.html");
    }
}

document.addEventListener("click", async (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const signOutLink = target.closest("#logoutLink, #adminLogout, #communityLogout, [data-sign-out]");
    if (!signOutLink) return;

    event.preventDefault();
    const { error } = await supabase.auth.signOut();
    if (error) {
        showRouteError(error.message);
        return;
    }
    window.location.replace("index.html");
});

export const routeGuard = guardRoute().catch(error => {
    showRouteError(error instanceof Error ? error.message : "An unexpected access check error occurred.");
});
