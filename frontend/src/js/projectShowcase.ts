import { supabase } from "../lib/supabaseClient";
import { escapeHtml, hydratePortalHeader, safeHttpUrl } from "../lib/portalData";
import { routeGuard } from "../lib/routeGuard";

void routeGuard;

type ProjectRow = {
    id: string;
    created_by: string;
    title: string;
    body: string;
    status: "published" | "pending" | "approved" | "rejected";
    metadata: Record<string, unknown>;
};

let currentUserId = "";
let currentUserName = "AuratTech Alumna";

function metadataText(project: ProjectRow, key: string): string {
    const value = project.metadata[key];
    return typeof value === "string" ? value : "";
}

function techTags(project: ProjectRow): string[] {
    const value = project.metadata.tech_stack;
    if (Array.isArray(value)) return value.map(String).map(tag => tag.trim()).filter(Boolean);
    if (typeof value === "string") return value.split(",").map(tag => tag.trim()).filter(Boolean);
    return [];
}

async function loadUser() {
    await hydratePortalHeader();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return;
    currentUserId = data.user.id;
    const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", currentUserId)
        .maybeSingle();
    currentUserName = profile?.full_name?.trim() ||
        String(data.user.user_metadata?.full_name || "").trim() ||
        data.user.email?.split("@")[0] ||
        "AuratTech Alumna";
    const name = document.getElementById("projectShowcaseName");
    const avatar = document.getElementById("projectShowcaseAvatar");
    if (name) name.textContent = currentUserName;
    if (avatar) avatar.textContent = currentUserName.split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "AT";
}

function projectCard(project: ProjectRow, includeEdit: boolean): string {
    const author = metadataText(project, "author_name") || "AuratTech Alumna";
    const liveLink = metadataText(project, "live_link");
    const githubLink = metadataText(project, "github_link");
    const cover = metadataText(project, "cover_image_url");
    const safeLiveLink = safeHttpUrl(liveLink) ? liveLink : "";
    const safeGithubLink = safeHttpUrl(githubLink) ? githubLink : "";
    const safeCover = safeHttpUrl(cover) ? cover : "";
    const tags = techTags(project);
    return `
        <article class="at-post-card project-showcase-card" data-project-id="${escapeHtml(project.id)}">
            ${safeCover ? `<div class="project-cover-image" role="img" aria-label="${escapeHtml(project.title)} cover" style="background-image:url('${escapeHtml(safeCover)}')"></div>` : ""}
            <div class="project-card-content">
                <div class="at-post-heading"><strong>${escapeHtml(project.title)}</strong></div>
                <p class="at-post-body">${escapeHtml(project.body)}</p>
                ${tags.length ? `<div class="feature-tags">${tags.map(tag => `<span>${escapeHtml(tag)}</span>`).join("")}</div>` : ""}
                <span class="feature-meta project-submitter">Submitted by ${escapeHtml(author)}</span>
            </div>
            <div class="project-card-actions">
                ${safeLiveLink ? `<a class="feature-button secondary" href="${escapeHtml(safeLiveLink)}" target="_blank" rel="noopener noreferrer">View Live</a>` : ""}
                ${safeGithubLink ? `<a class="feature-button secondary" href="${escapeHtml(safeGithubLink)}" target="_blank" rel="noopener noreferrer">GitHub</a>` : ""}
                ${includeEdit ? `<button type="button" class="feature-button secondary" data-project-edit="${escapeHtml(project.id)}">Edit</button>` : ""}
            </div>
        </article>
    `;
}

async function renderProjects() {
    const projectList = document.getElementById("projectList");
    const myList = document.getElementById("myProjectSubmissions");

    const approvedResult = await supabase
        .from("portal_content")
        .select("id, created_by, title, body, status, metadata")
        .eq("type", "project")
        .eq("status", "approved")
        .order("created_at", { ascending: false });
    if (projectList) {
        if (approvedResult.error) {
            projectList.innerHTML = `<div class="feature-item"><p>${escapeHtml(approvedResult.error.message)}</p></div>`;
        } else if (!approvedResult.data?.length) {
            projectList.innerHTML = '<div class="feature-item"><p>No approved projects are in the showcase yet.</p></div>';
        } else {
            projectList.innerHTML = (approvedResult.data as ProjectRow[]).map(project => projectCard(project, false)).join("");
        }
    }

    if (myList && currentUserId) {
        const ownResult = await supabase
            .from("portal_content")
            .select("id, created_by, title, body, status, metadata")
            .eq("type", "project")
            .eq("created_by", currentUserId)
            .order("created_at", { ascending: false });
        if (ownResult.error) {
            myList.innerHTML = `<div class="feature-item"><p>${escapeHtml(ownResult.error.message)}</p></div>`;
        } else if (!ownResult.data?.length) {
            myList.innerHTML = '<div class="feature-item"><p>You have not submitted a project yet.</p></div>';
        } else {
            myList.innerHTML = (ownResult.data as ProjectRow[]).map(project => `
                <div class="my-project-wrapper">
                    ${projectCard(project, true)}
                    <span class="feature-status ${escapeHtml(project.status)}">${escapeHtml(project.status)}</span>
                </div>
            `).join("");
        }
    }
}

const projectForm = document.getElementById("projectForm") as HTMLFormElement | null;
projectForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const title = (document.getElementById("projectTitle") as HTMLInputElement).value.trim();
    const description = (document.getElementById("projectDescription") as HTMLTextAreaElement).value.trim();
    const techStack = (document.getElementById("projectTechStack") as HTMLInputElement).value.split(",").map(tag => tag.trim()).filter(Boolean);
    const liveLink = (document.getElementById("projectLiveLink") as HTMLInputElement).value.trim();
    const githubLink = (document.getElementById("projectLink") as HTMLInputElement).value.trim();
    const cover = (document.getElementById("projectCover") as HTMLInputElement).value.trim();
    const message = document.getElementById("projectSubmissionMessage");
    if (!title || !description || !techStack.length || (!liveLink && !githubLink)) {
        if (message) message.textContent = "Add a title, description, tech stack, and at least one project link.";
        return;
    }
    if ([liveLink, githubLink, cover].some(link => link && !safeHttpUrl(link))) {
        if (message) message.textContent = "Use valid HTTP or HTTPS URLs.";
        return;
    }
    if (!currentUserId) {
        if (message) message.textContent = "Sign in again before submitting a project.";
        return;
    }
    const { error } = await supabase.from("portal_content").insert({
        type: "project",
        created_by: currentUserId,
        title,
        body: description,
        status: "pending",
        metadata: {
            author_name: currentUserName,
            live_link: liveLink || null,
            github_link: githubLink || null,
            cover_image_url: cover || null,
            tech_stack: techStack
        }
    });
    if (error) {
        if (message) message.textContent = error.message;
        return;
    }
    projectForm.reset();
    if (message) message.textContent = "Project submitted! It is pending Admin approval.";
    await renderProjects();
});

const editDialog = document.getElementById("projectEditDialog") as HTMLDialogElement | null;
function closeEditDialog() {
    editDialog?.close();
}
document.getElementById("closeProjectEdit")?.addEventListener("click", closeEditDialog);
document.getElementById("cancelProjectEdit")?.addEventListener("click", closeEditDialog);

document.getElementById("myProjectSubmissions")?.addEventListener("click", async event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>("[data-project-edit]");
    const projectId = button?.dataset.projectEdit;
    if (!button || !projectId) return;
    const { data, error } = await supabase
        .from("portal_content")
        .select("id, created_by, title, body, status, metadata")
        .eq("id", projectId)
        .eq("created_by", currentUserId)
        .maybeSingle();
    if (error || !data) return;
    const project = data as ProjectRow;
    (document.getElementById("editProjectId") as HTMLInputElement).value = project.id;
    (document.getElementById("editProjectTitle") as HTMLInputElement).value = project.title;
    (document.getElementById("editProjectDescription") as HTMLTextAreaElement).value = project.body;
    (document.getElementById("editProjectTechStack") as HTMLInputElement).value = techTags(project).join(", ");
    (document.getElementById("editProjectLiveLink") as HTMLInputElement).value = metadataText(project, "live_link");
    (document.getElementById("editProjectLink") as HTMLInputElement).value = metadataText(project, "github_link");
    (document.getElementById("editProjectCover") as HTMLInputElement).value = metadataText(project, "cover_image_url");
    editDialog?.showModal();
});

const editForm = document.getElementById("projectEditForm") as HTMLFormElement | null;
editForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const projectId = (document.getElementById("editProjectId") as HTMLInputElement).value;
    const title = (document.getElementById("editProjectTitle") as HTMLInputElement).value.trim();
    const description = (document.getElementById("editProjectDescription") as HTMLTextAreaElement).value.trim();
    const techStack = (document.getElementById("editProjectTechStack") as HTMLInputElement).value.split(",").map(tag => tag.trim()).filter(Boolean);
    const liveLink = (document.getElementById("editProjectLiveLink") as HTMLInputElement).value.trim();
    const githubLink = (document.getElementById("editProjectLink") as HTMLInputElement).value.trim();
    const cover = (document.getElementById("editProjectCover") as HTMLInputElement).value.trim();
    const message = document.getElementById("projectEditMessage");
    if (!title || !description || !techStack.length || (!liveLink && !githubLink)) {
        if (message) message.textContent = "Add a title, description, tech stack, and at least one project link.";
        return;
    }
    if ([liveLink, githubLink, cover].some(link => link && !safeHttpUrl(link))) {
        if (message) message.textContent = "Use valid HTTP or HTTPS URLs.";
        return;
    }
    const { data: existing, error: loadError } = await supabase
        .from("portal_content")
        .select("metadata")
        .eq("id", projectId)
        .eq("created_by", currentUserId)
        .maybeSingle();
    if (loadError || !existing) {
        if (message) message.textContent = loadError?.message || "Project could not be found.";
        return;
    }
    const metadata = (existing.metadata || {}) as Record<string, unknown>;
    const { error } = await supabase
        .from("portal_content")
        .update({
            title,
            body: description,
            status: "pending",
            metadata: {
                ...metadata,
                author_name: currentUserName,
                live_link: liveLink || null,
                github_link: githubLink || null,
                cover_image_url: cover || null,
                tech_stack: techStack
            }
        })
        .eq("id", projectId)
        .eq("created_by", currentUserId);
    if (error) {
        if (message) message.textContent = error.message;
        return;
    }
    if (message) message.textContent = "Changes saved! Pending Admin approval.";
    await renderProjects();
    window.setTimeout(closeEditDialog, 900);
});

void (async () => {
    await loadUser();
    await renderProjects();
})();
