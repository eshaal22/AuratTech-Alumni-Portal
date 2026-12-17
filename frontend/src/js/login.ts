import { supabase } from "../lib/supabaseClient";

const loginForm = document.getElementById("loginForm") as HTMLFormElement | null;
const loginMessage = document.getElementById("message");
const togglePassword = document.getElementById("togglePassword");
const passwordInput = document.getElementById("password") as HTMLInputElement | null;
const forgotPassword = document.getElementById("forgotPassword");
const alumniLoginTab = document.getElementById("alumniLoginTab");
const adminLoginTab = document.getElementById("adminLoginTab");
const adminDemoHint = document.getElementById("adminDemoHint");
const registerLink = document.getElementById("registerLink");
let loginRole: "alumni" | "admin" = "alumni";

function showLoginMessage(text: string, type: "error" | "success") {
    if (!loginMessage) return;
    loginMessage.textContent = text;
    loginMessage.className = `message show ${type}`;
}

function setLoginRole(role: "alumni" | "admin") {
    loginRole = role;
    const isAdmin = role === "admin";
    alumniLoginTab?.classList.toggle("active", !isAdmin);
    adminLoginTab?.classList.toggle("active", isAdmin);
    alumniLoginTab?.setAttribute("aria-selected", String(!isAdmin));
    adminLoginTab?.setAttribute("aria-selected", String(isAdmin));
    if (adminDemoHint) adminDemoHint.hidden = !isAdmin;
    const registerArea = registerLink?.closest(".register-area");
    if (registerArea instanceof HTMLElement) registerArea.hidden = isAdmin;
    if (loginMessage) loginMessage.className = "message";
}

alumniLoginTab?.addEventListener("click", () => setLoginRole("alumni"));
adminLoginTab?.addEventListener("click", () => setLoginRole("admin"));

togglePassword?.addEventListener("click", () => {
    if (!passwordInput) return;
    const isHidden = passwordInput.type === "password";
    passwordInput.type = isHidden ? "text" : "password";
    togglePassword.textContent = isHidden ? "Hide" : "Show";
});

forgotPassword?.addEventListener("click", (event) => {
    event.preventDefault();
    showLoginMessage("Please contact the AuratTech team to reset your password.", "error");
});

loginForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = (document.getElementById("email") as HTMLInputElement | null)?.value.trim().toLowerCase() || "";
    const password = passwordInput?.value || "";
    if (!email || !password) {
        showLoginMessage("Please enter both your email and password.", "error");
        return;
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
        showLoginMessage(error.message, "error");
        return;
    }

    if (loginRole === "admin") {
        if (data.user.app_metadata?.role !== "admin") {
            const { error: signOutError } = await supabase.auth.signOut();
            if (signOutError) {
                showLoginMessage(signOutError.message, "error");
                return;
            }
            showLoginMessage("This account does not have Organization Admin access.", "error");
            return;
        }
        showLoginMessage("Signed in. Opening the control center...", "success");
        window.location.replace("admin.html");
        return;
    }

    if (data.user.app_metadata?.role === "admin") {
        await supabase.auth.signOut();
        showLoginMessage("Admin accounts must sign in using the Organization Admin tab.", "error");
        return;
    }

    const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("approval_status, profile_completed")
        .eq("id", data.user.id)
        .maybeSingle();

    if (profileError) {
        showLoginMessage(profileError.message, "error");
        return;
    }
    let profile = profileData;
    const metadata = data.user.user_metadata || {};
    if (!profile) {
        const { data: createdProfile, error: createError } = await supabase
            .from("profiles")
            .insert({
                id: data.user.id,
                full_name: String(metadata.full_name || ""),
                university: String(metadata.university || "") || null,
                city: String(metadata.city || "") || null,
                cluster: String(metadata.cluster || "") || null,
                fellowship_year: String(metadata.fellowship_year || "") || null,
                profile_completed: false
            })
            .select("approval_status, profile_completed")
            .single();
        if (createError) {
            showLoginMessage(createError.message, "error");
            return;
        }
        profile = createdProfile;
    }

    const { data: privateProfile, error: privateProfileError } = await supabase
        .from("profile_private")
        .select("id")
        .eq("id", data.user.id)
        .maybeSingle();
    if (privateProfileError) {
        showLoginMessage(privateProfileError.message, "error");
        return;
    }
    if (!privateProfile) {
        const { error: privateCreateError } = await supabase.from("profile_private").insert({
            id: data.user.id,
            email: data.user.email || email,
            participant_id: String(metadata.participant_id || "")
        });
        if (privateCreateError) {
            showLoginMessage(privateCreateError.message, "error");
            return;
        }
    }
    if (profile.approval_status !== "approved") {
        window.location.replace("approval.html");
        return;
    }
    window.location.replace("dashboard.html");
});