import { supabase } from "../lib/supabaseClient";
import { routeGuard } from "../lib/routeGuard";
import { generateBioDraft } from "../utils/aiHelpers";
import { mountAlumniCopilot } from "../components/alumniCopilot";
import { formatTodayDate, hydratePortalHeader } from "../lib/portalData";

void routeGuard;

type ProfileRow = {
    full_name: string;
    cluster: string | null;
    fellowship_year: string | null;
    city: string | null;
    university: string | null;
    education: string | null;
    fellowship_track: string | null;
    skills: string[] | null;
    current_role: string | null;
    work_mode: string | null;
    bio: string | null;
    linkedin_url: string | null;
    github_url: string | null;
    open_to: string[] | null;
    profile_completed: boolean;
};

type PrivateProfileRow = {
    participant_id: string;
    photo_path: string | null;
    resume_path: string | null;
};

const form = document.getElementById("profileSetupForm") as HTMLFormElement | null;
const steps = Array.from(document.querySelectorAll<HTMLElement>("[data-onboarding-step]"));
const fullNameInput = document.getElementById("fullName") as HTMLInputElement | null;
const emailInput = document.getElementById("email") as HTMLInputElement | null;
const clusterInput = document.getElementById("cluster") as HTMLSelectElement | null;
const participantIdInput = document.getElementById("participantId") as HTMLInputElement | null;
const trackInput = document.getElementById("track") as HTMLSelectElement | null;
const universityInput = document.getElementById("university") as HTMLInputElement | null;
const educationInput = document.getElementById("education") as HTMLInputElement | null;
const skillsInput = document.getElementById("skills") as HTMLInputElement | null;
const currentRoleInput = document.getElementById("currentRole") as HTMLInputElement | null;
const workModeInput = document.getElementById("workMode") as HTMLSelectElement | null;
const bioInput = document.getElementById("bio") as HTMLTextAreaElement | null;
const resumeInput = document.getElementById("resume") as HTMLInputElement | null;
const linkedinInput = document.getElementById("linkedin") as HTMLInputElement | null;
const githubInput = document.getElementById("github") as HTMLInputElement | null;
const openToCheckboxes = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="openTo"]'));
const profilePhotoInput = document.getElementById("profilePhoto") as HTMLInputElement | null;
const photoPreviewImg = document.getElementById("photoPreviewImg") as HTMLImageElement | null;
const photoPlus = document.getElementById("photoPlus");
const progressPercent = document.getElementById("progressPercent");
const progressFill = document.getElementById("progressFill") as HTMLElement | null;
const progressHint = document.getElementById("progressHint");
const welcomeOverlay = document.getElementById("welcomeOverlay");
const welcomeGreeting = document.getElementById("welcomeGreeting");
const petalLayer = document.getElementById("petalLayer");
const saveMessage = document.getElementById("profileSaveMessage");
const saveButton = document.getElementById("profileSaveButton") as HTMLButtonElement | null;
const generateBioDraftButton = document.getElementById("generateBioDraftButton") as HTMLButtonElement | null;
const resumeStatus = document.getElementById("resumeStatus");
const isEditMode = new URLSearchParams(window.location.search).get("mode") === "edit";
let activeStep = 0;
let signedInUserId = "";
let savedPhotoPath: string | null = null;
let savedResumePath: string | null = null;
let photoFile: File | null = null;
let bioDraftIndex = 0;
let lastGeneratedBio = "";

function showSaveMessage(text: string, type = "error") {
    if (!saveMessage) return;
    saveMessage.textContent = text;
    saveMessage.className = `message show ${type}`;
}

function setPhotoPreview(url: string) {
    if (!photoPreviewImg || !photoPlus) return;
    photoPreviewImg.src = url;
    photoPreviewImg.hidden = !url;
    photoPlus.hidden = Boolean(url);
}

function updateStep() {
    steps.forEach((step, index) => {
        step.hidden = index !== activeStep;
    });
    const percent = Math.round(((activeStep + 1) / steps.length) * 100);
    if (progressPercent) progressPercent.textContent = `${percent}%`;
    if (progressFill) progressFill.style.width = `${percent}%`;
    if (progressHint) progressHint.textContent = `Step ${activeStep + 1} of ${steps.length} — complete each section to finish your profile.`;
}

function validateStep(index: number) {
    const requiredFields = Array.from(steps[index].querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input[required], select[required], textarea[required]"));
    const invalidField = requiredFields.find(field => !field.checkValidity());
    if (invalidField) {
        invalidField.reportValidity();
        return false;
    }
    return true;
}

document.querySelectorAll<HTMLButtonElement>("[data-step-next]").forEach(button => {
    button.addEventListener("click", () => {
        if (!validateStep(activeStep)) return;
        activeStep = Math.min(activeStep + 1, steps.length - 1);
        updateStep();
        steps[activeStep].scrollIntoView({ behavior: "smooth", block: "start" });
    });
});
document.querySelectorAll<HTMLButtonElement>("[data-step-back]").forEach(button => {
    button.addEventListener("click", () => {
        activeStep = Math.max(activeStep - 1, 0);
        updateStep();
        steps[activeStep].scrollIntoView({ behavior: "smooth", block: "start" });
    });
});

generateBioDraftButton?.addEventListener("click", () => {
    if (!bioInput) return;
    const currentBio = bioInput.value;
    const shouldPolishTypedBio = Boolean(currentBio.trim()) && currentBio !== lastGeneratedBio;
    bioInput.value = generateBioDraft({
        fullName: fullNameInput?.value,
        track: trackInput?.value,
        university: universityInput?.value,
        education: educationInput?.value,
        skills: (skillsInput?.value || "").split(","),
        currentRole: currentRoleInput?.value,
        workMode: workModeInput?.value,
        interests: openToCheckboxes.filter(checkbox => checkbox.checked).map(checkbox => checkbox.value)
    }, {
        existingText: shouldPolishTypedBio ? currentBio : "",
        variation: bioDraftIndex
    });
    lastGeneratedBio = bioInput.value;
    bioDraftIndex += 1;
    bioInput.focus();
});

bioInput?.addEventListener("input", () => {
    if (bioInput.value !== lastGeneratedBio) lastGeneratedBio = "";
});

for (const input of [profilePhotoInput, resumeInput]) {
    input?.addEventListener("change", () => {
        if (input === profilePhotoInput) {
            const file = input.files?.[0] || null;
            if (!file) return;
            if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
                window.alert("Choose a JPG, PNG, or WEBP image smaller than 2 MB.");
                input.value = "";
                return;
            }
            photoFile = file;
            setPhotoPreview(URL.createObjectURL(file));
        } else if (input.files?.[0] && resumeStatus) {
            resumeStatus.textContent = input.files[0].name;
        }
    });
}

function fillProfile(profile: ProfileRow, privateProfile: PrivateProfileRow, email: string) {
    if (fullNameInput) fullNameInput.value = profile.full_name || "";
    if (emailInput) emailInput.value = email;
    if (clusterInput) clusterInput.value = profile.cluster || "";
    if (participantIdInput) participantIdInput.value = privateProfile.participant_id || "";
    if (trackInput) trackInput.value = profile.fellowship_track || "";
    if (universityInput) universityInput.value = profile.university || "";
    if (educationInput) educationInput.value = profile.education || "";
    if (skillsInput) skillsInput.value = profile.skills?.join(", ") || "";
    if (currentRoleInput) currentRoleInput.value = profile.current_role || "";
    if (workModeInput) workModeInput.value = profile.work_mode || "";
    if (bioInput) bioInput.value = profile.bio || "";
    if (linkedinInput) linkedinInput.value = profile.linkedin_url || "";
    if (githubInput) githubInput.value = profile.github_url || "";
    openToCheckboxes.forEach(checkbox => {
        checkbox.checked = Boolean(profile.open_to?.includes(checkbox.value));
    });
    savedPhotoPath = privateProfile.photo_path;
    savedResumePath = privateProfile.resume_path;
}

async function loadProfile() {
    formatTodayDate();
    void hydratePortalHeader();
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) {
        showSaveMessage(authError?.message || "Please sign in to continue.");
        return;
    }
    signedInUserId = userData.user.id;

    const { data: profile, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", signedInUserId)
        .maybeSingle<ProfileRow>();
    if (error) {
        showSaveMessage(error.message);
        return;
    }
    if (!profile) {
        const fallbackName = String(userData.user.user_metadata?.full_name || "").trim()
            || userData.user.email?.split("@")[0]
            || "";
        if (fullNameInput) fullNameInput.value = fallbackName;
        signedInUserId = userData.user.id;
        if (emailInput) emailInput.value = userData.user.email || "";
        showSaveMessage("Complete your profile details, then save.");
        return;
    }
    mountAlumniCopilot({
        supabase,
        userId: signedInUserId,
        userEmail: userData.user.email,
        profile
    });
    const { data: privateProfile, error: privateError } = await supabase
        .from("profile_private")
        .select("participant_id, photo_path, resume_path")
        .eq("id", signedInUserId)
        .maybeSingle<PrivateProfileRow>();
    if (privateError || !privateProfile) {
        showSaveMessage(privateError?.message || "Your private profile details could not be found.");
        return;
    }
    fillProfile(profile, privateProfile, userData.user.email || "");
    if (emailInput) emailInput.readOnly = true;
    if (participantIdInput) participantIdInput.readOnly = true;
    if (privateProfile.photo_path) {
        const { data, error: photoError } = await supabase.storage.from("avatars").createSignedUrl(privateProfile.photo_path, 300);
        if (photoError) {
            showSaveMessage(photoError.message);
            return;
        }
        setPhotoPreview(data.signedUrl);
    }
    if (privateProfile.resume_path && resumeStatus) {
        resumeStatus.textContent = "A private resume is already saved. Choose another PDF to replace it.";
    }
}

function spawnPetals() {
    if (!petalLayer) return;
    petalLayer.innerHTML = "";
    const flowers = ["✿", "❀", "🌼", "🌸", "✦"];
    for (let i = 0; i < 18; i++) {
        const span = document.createElement("span");
        span.className = "falling-flower";
        span.textContent = flowers[i % flowers.length];
        span.style.left = `${(i * 5.5) % 98}%`;
        span.style.fontSize = `${16 + (i % 4) * 5}px`;
        span.style.animationDuration = `${4.5 + (i % 4) * 1.2}s`;
        span.style.animationDelay = `${(i % 5) * 0.35}s`;
        petalLayer.append(span);
    }
}

async function uploadPrivateFile(bucket: "avatars" | "resumes", file: File, path: string, upsert: boolean) {
    const { data, error } = await supabase.storage.from(bucket).upload(path, file, {
        upsert,
        contentType: file.type,
        cacheControl: "3600"
    });
    if (error) throw error;
    return data.path;
}

form?.addEventListener("submit", async event => {
    event.preventDefault();
    if (!signedInUserId || !validateStep(activeStep)) return;
    const invalidField = form.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(":invalid");
    if (invalidField) {
        const step = invalidField.closest<HTMLElement>("[data-onboarding-step]");
        const stepIndex = steps.indexOf(step!);
        if (stepIndex >= 0) {
            activeStep = stepIndex;
            updateStep();
            invalidField.reportValidity();
        }
        return;
    }

    const resumeFile = resumeInput?.files?.[0];
    if (resumeFile && (!resumeFile.name.toLowerCase().endsWith(".pdf") || (resumeFile.type && resumeFile.type !== "application/pdf") || resumeFile.size > 5 * 1024 * 1024)) {
        showSaveMessage("Choose a PDF resume smaller than 5 MB.");
        return;
    }

    if (saveButton) saveButton.disabled = true;
    try {
        let photoPath = savedPhotoPath;
        if (photoFile) {
            const extension = photoFile.type === "image/png" ? "png" : photoFile.type === "image/webp" ? "webp" : "jpg";
            photoPath = await uploadPrivateFile("avatars", photoFile, `${signedInUserId}/avatar.${extension}`, true);
        }
        const resumePath = resumeFile
            ? await uploadPrivateFile("resumes", resumeFile, `${signedInUserId}/resume.pdf`, true)
            : savedResumePath;

        const profile = {
            id: signedInUserId,
            full_name: fullNameInput?.value.trim() || "",
            cluster: clusterInput?.value || null,
            fellowship_track: trackInput?.value || null,
            university: universityInput?.value.trim() || null,
            education: educationInput?.value.trim() || null,
            skills: (skillsInput?.value || "").split(",").map(value => value.trim()).filter(Boolean),
            current_role: currentRoleInput?.value.trim() || null,
            work_mode: workModeInput?.value || null,
            bio: bioInput?.value.trim() || null,
            linkedin_url: linkedinInput?.value.trim() || null,
            github_url: githubInput?.value.trim() || null,
            open_to: openToCheckboxes.filter(checkbox => checkbox.checked).map(checkbox => checkbox.value),
            profile_completed: true,
            updated_at: new Date().toISOString()
        };
        const { error: privateUpdateError } = await supabase.from("profile_private").upsert({
            id: signedInUserId,
            email: emailInput?.value.trim().toLowerCase() || "",
            participant_id: participantIdInput?.value.trim().toUpperCase() || "",
            photo_path: photoPath,
            resume_path: resumePath
        }, { onConflict: "id" });
        if (privateUpdateError) throw privateUpdateError;
        const { error } = await supabase.from("profiles").upsert(profile, { onConflict: "id" });
        if (error) throw error;

        if (isEditMode) {
            window.location.replace("dashboard.html");
            return;
        }
        if (welcomeGreeting) welcomeGreeting.textContent = `Welcome, ${profile.full_name}! Your alumni profile is ready.`;
        spawnPetals();
        if (welcomeOverlay) welcomeOverlay.hidden = false;
        else window.location.replace("dashboard.html");
    } catch (error) {
        showSaveMessage(error instanceof Error ? error.message : "Could not save your profile. Please try again.");
    } finally {
        if (saveButton) saveButton.disabled = false;
    }
});

void loadProfile().catch(error => {
    showSaveMessage(error instanceof Error ? error.message : "Could not load your profile.");
});
updateStep();
