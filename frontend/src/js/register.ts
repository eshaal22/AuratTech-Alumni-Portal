import { supabase } from "../lib/supabaseClient";

const registerForm = document.getElementById("registerForm") as HTMLFormElement | null;
const registerMessage = document.getElementById("registerMessage");

function showRegisterMessage(text: string, type: "error" | "success") {
    if (!registerMessage) return;
    registerMessage.textContent = text;
    registerMessage.className = `message show ${type}`;
}

registerForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const fullName = (document.getElementById("fullName") as HTMLInputElement).value.trim();
    const email = (document.getElementById("email") as HTMLInputElement).value.trim().toLowerCase();
    const participantId = (document.getElementById("participantId") as HTMLInputElement).value.trim().toUpperCase();
    const password = (document.getElementById("password") as HTMLInputElement).value;
    const confirmPassword = (document.getElementById("confirmPassword") as HTMLInputElement).value;
    const university = (document.getElementById("university") as HTMLInputElement).value.trim();
    const cluster = (document.getElementById("cluster") as HTMLSelectElement).value;
    const citySelection = (document.getElementById("city") as HTMLSelectElement).value;
    const city = citySelection === "Other"
        ? (document.getElementById("otherCity") as HTMLInputElement).value.trim()
        : citySelection;
    const fellowshipYear = (document.getElementById("fellowshipYear") as HTMLSelectElement).value;

    if (password.length < 8) {
        showRegisterMessage("Password must be at least 8 characters long.", "error");
        return;
    }
    if (password !== confirmPassword) {
        showRegisterMessage("Passwords do not match.", "error");
        return;
    }

    const button = registerForm.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (button) button.disabled = true;
    let data;
    let error;
    try {
        ({ data, error } = await supabase.auth.signUp({
            email,
            password,
            options: {
                data: { full_name: fullName, participant_id: participantId, university, cluster, city, fellowship_year: fellowshipYear },
                emailRedirectTo: `${window.location.origin}/index.html`
            }
        }));
    } catch (signupError) {
        if (button) button.disabled = false;
        showRegisterMessage(signupError instanceof Error ? signupError.message : "Registration could not be completed.", "error");
        return;
    }
    if (button) button.disabled = false;
    if (error) {
        showRegisterMessage(error.message, "error");
        return;
    }

    if (!data.session) {
        showRegisterMessage("Check your email to confirm your account, then sign in to view your application status.", "success");
        return;
    }
    if (!data.user) {
        showRegisterMessage("Your account was created, but its user details could not be loaded. Please sign in to continue.", "error");
        return;
    }

    const { error: profileError } = await supabase.from("profiles").insert({
        id: data.user.id,
        full_name: fullName,
        university,
        city,
        cluster,
        fellowship_year: fellowshipYear,
        profile_completed: false
    });
    if (profileError) {
        const { error: signOutError } = await supabase.auth.signOut();
        const message = signOutError
            ? `${profileError.message} Sign-out also failed: ${signOutError.message}`
            : profileError.message;
        showRegisterMessage(message, "error");
        return;
    }
    const { error: privateProfileError } = await supabase.from("profile_private").insert({
        id: data.user.id,
        email: data.user.email || email,
        participant_id: participantId
    });
    if (privateProfileError) {
        const { error: signOutError } = await supabase.auth.signOut();
        const message = signOutError
            ? `${privateProfileError.message} Sign-out also failed: ${signOutError.message}`
            : privateProfileError.message;
        showRegisterMessage(message, "error");
        return;
    }
    showRegisterMessage("Registration submitted. Redirecting to your application status...", "success");
    window.setTimeout(() => window.location.replace("approval.html"), 500);
});
