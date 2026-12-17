import { supabase } from "../lib/supabaseClient";

type AdminProfile = {
    id: string;
    full_name: string;
    email: string;
    participant_id: string;
    fellowship_year: string | null;
    cluster: string | null;
    city: string | null;
    education: string | null;
    skills: string[] | null;
    work_mode: string | null;
    bio: string | null;
    resume_path: string | null;
    linkedin_url: string | null;
    github_url: string | null;
    approval_status: string;
};
type PrivateProfile = Pick<AdminProfile, "id" | "email" | "participant_id" | "resume_path">;

const tableBody = document.getElementById("alumniMasterTableBody");
const message = document.getElementById("adminMessage");
let latestRecords: AdminProfile[] = [];

function escapeHtml(value: unknown) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

async function renderApplicants() {
    if (!tableBody) return;
    const [profileResult, privateResult] = await Promise.all([
        supabase
            .from("profiles")
            .select("id, full_name, fellowship_year, cluster, city, education, skills, work_mode, bio, linkedin_url, github_url, approval_status, created_at")
            .order("created_at", { ascending: false }),
        supabase.from("profile_private").select("id, email, participant_id, resume_path")
    ]);
    if (profileResult.error || privateResult.error) {
        if (message) message.textContent = profileResult.error?.message || privateResult.error?.message || "Could not load applicant details.";
        return;
    }

    const privateById = new Map(((privateResult.data || []) as PrivateProfile[]).map(profile => [profile.id, profile]));
    const records = ((profileResult.data || []) as Omit<AdminProfile, "email" | "participant_id" | "resume_path">[])
        .map(profile => {
            const privateProfile = privateById.get(profile.id);
            return {
                ...profile,
                email: privateProfile?.email || "",
                participant_id: privateProfile?.participant_id || "",
                resume_path: privateProfile?.resume_path || null
            };
        });
    latestRecords = records;
    const query = (document.getElementById("alumniSearch") as HTMLInputElement | null)?.value.trim().toLowerCase() || "";
    const status = (document.getElementById("alumniStatusFilter") as HTMLSelectElement | null)?.value || "all";
    const filtered = records.filter(profile => {
        const searchText = [
            profile.full_name, profile.email, profile.participant_id, profile.fellowship_year,
            profile.cluster, profile.city, profile.education, profile.skills?.join(", "),
            profile.work_mode, profile.bio, profile.linkedin_url, profile.github_url, profile.approval_status
        ].join(" ").toLowerCase();
        return (status === "all" || profile.approval_status === status) && searchText.includes(query);
    });

    const counts = (value: string) => records.filter(profile => profile.approval_status === value).length;
    const summary = document.getElementById("applicantSummary");
    if (summary) {
        summary.textContent = `${counts("pending")} pending · ${counts("approved")} approved · ${counts("rejected")} rejected · Showing ${filtered.length} of ${records.length} alumni records`;
    }
    if (!filtered.length) {
        tableBody.innerHTML = `<tr><td class="admin-table-empty" colspan="15">${records.length ? "No records match these filters." : "No alumni registrations have been submitted yet."}</td></tr>`;
    } else {
        tableBody.innerHTML = filtered.map(profile => `
        <tr>
            <td>${escapeHtml(profile.full_name || "Alumni applicant")}</td>
            <td>${escapeHtml(profile.participant_id)}</td>
            <td>${escapeHtml(profile.fellowship_year)}</td>
            <td>${escapeHtml(profile.cluster)}</td>
            <td>${escapeHtml(profile.email)}</td>
            <td>${escapeHtml(profile.city)}</td>
            <td>${escapeHtml(profile.education)}</td>
            <td>${escapeHtml(profile.skills?.join(", "))}</td>
            <td>${escapeHtml(profile.work_mode)}</td>
            <td class="admin-table-bio">${escapeHtml(profile.bio)}</td>
            <td>${profile.resume_path ? `<button type="button" data-resume-path="${escapeHtml(profile.resume_path)}">Open resume</button>` : "—"}</td>
            <td>${escapeHtml(profile.linkedin_url)}</td>
            <td>${escapeHtml(profile.github_url)}</td>
            <td><span class="feature-status ${escapeHtml(profile.approval_status)}">${escapeHtml(profile.approval_status)}</span></td>
            <td>${profile.approval_status === "pending" ? `<div class="feature-actions"><button class="approve" type="button" data-profile-action="approved" data-profile-id="${escapeHtml(profile.id)}">Approve</button><button class="reject" type="button" data-profile-action="rejected" data-profile-id="${escapeHtml(profile.id)}">Reject</button></div>` : "—"}</td>
        </tr>
    `).join("");
    }

    const exportButton = document.getElementById("exportAlumniCsv") as HTMLButtonElement | null;
    if (exportButton && !exportButton.dataset.bound) {
        exportButton.dataset.bound = "true";
        exportButton.addEventListener("click", () => {
        const headers = ["Name", "Participant ID", "Fellowship Year", "Cluster", "Email", "City", "Education", "Skills", "Work Mode", "Bio", "Resume", "LinkedIn", "GitHub", "Approval Status"];
        const rows = latestRecords.map(profile => [
            profile.full_name, profile.participant_id, profile.fellowship_year, profile.cluster,
            profile.email, profile.city, profile.education, profile.skills?.join(", "),
            profile.work_mode, profile.bio, profile.resume_path ? "Private resume uploaded" : "",
            profile.linkedin_url, profile.github_url, profile.approval_status
        ]);
        const csvValue = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
        const csv = "\uFEFF" + [headers, ...rows].map(row => row.map(csvValue).join(",")).join("\r\n");
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = "aurattech-master-alumni.csv";
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (message) message.textContent = `Exported ${latestRecords.length} alumni master record${latestRecords.length === 1 ? "" : "s"}.`;
        });
    }
}

document.getElementById("alumniSearch")?.addEventListener("input", () => void renderApplicants());
document.getElementById("alumniStatusFilter")?.addEventListener("change", () => void renderApplicants());
tableBody?.addEventListener("click", async event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const actionButton = target.closest<HTMLButtonElement>("[data-profile-action]");
    if (actionButton) {
        actionButton.disabled = true;
        const { error } = await supabase
            .from("profiles")
            .update({ approval_status: actionButton.dataset.profileAction })
            .eq("id", actionButton.dataset.profileId);
        if (error) {
            actionButton.disabled = false;
            if (message) message.textContent = error.message;
            return;
        }
        if (message) message.textContent = `Application ${actionButton.dataset.profileAction}.`;
        await renderApplicants();
        return;
    }

    const resumeButton = target.closest<HTMLButtonElement>("[data-resume-path]");
    const path = resumeButton?.dataset.resumePath;
    if (!path) return;
    const resumeWindow = window.open("about:blank", "_blank");
    if (!resumeWindow) {
        if (message) message.textContent = "Allow pop-ups to open this private resume.";
        return;
    }
    resumeButton.disabled = true;
    const { data, error } = await supabase.storage.from("resumes").createSignedUrl(path, 60);
    resumeButton.disabled = false;
    if (error) {
        resumeWindow.close();
        if (message) message.textContent = error.message;
        return;
    }
    resumeWindow.opener = null;
    resumeWindow.location.href = data.signedUrl;
});

void renderApplicants().catch(error => {
    if (message) message.textContent = error instanceof Error ? error.message : "Could not load applicant profiles.";
});
