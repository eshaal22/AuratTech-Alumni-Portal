import { supabase } from "../lib/supabaseClient";
import { escapeHtml, hydratePortalHeader, safeHttpUrl } from "../lib/portalData";
import { routeGuard } from "../lib/routeGuard";
import { isSampleId, SAMPLE_PROJECTS, shouldShowSamples } from "../lib/sampleContent";
import { createSkillTagInput, toSkillList } from "../components/skillTagInput";
import { showToast, skeletonCards } from "../utils/feedback";

void routeGuard;

type ProjectStatus = "published" | "pending" | "approved" | "rejected";

type ProjectRow = {
    id: string;
    created_by: string;
    title: string;
    body: string;
    status: ProjectStatus;
    metadata: Record<string, unknown>;
    created_at: string;
};

type ProjectTab = "approved" | "mine";

const PROJECT_COLUMNS = "id, created_by, title, body, status, metadata, created_at";
const STATUS_LABELS: Record<ProjectStatus, string> = {
    approved: "Approved",
    published: "Approved",
    pending: "Pending",
    rejected: "Rejected"
};

let currentUserId = "";
let currentUserName = "AuratTech Alumna";
let approvedProjects: ProjectRow[] = [];
let myProjects: ProjectRow[] = [];
let activeTab: ProjectTab = "approved";
let approvedError = "";
/** Cluster (1–5) of each project author, from their approved profile. */
let authorClusters = new Map<string, string>();
let activeCluster = "";
const CLUSTERS = ["1", "2", "3", "4", "5"];
/** Hosts accepted for the code repository link. */
const REPO_HOSTS = ["github.com", "gitlab.com", "bitbucket.org", "huggingface.co"];

/** A repository link must be HTTPS on a known code host and point at a repo, not just the site. */
function validRepoLink(value: string): string {
    const safe = safeHttpUrl(value);
    if (!safe) return "";
    try {
        const url = new URL(safe);
        const host = url.hostname.replace(/^www\./, "").toLowerCase();
        const hasPath = url.pathname.split("/").filter(Boolean).length >= 1;
        return url.protocol === "https:" && REPO_HOSTS.includes(host) && hasPath ? safe : "";
    } catch {
        return "";
    }
}

function renderClusterPills() {
    const container = byId("projectClusterPills");
    if (!container) return;
    const options: [string, string][] = [["", "All clusters"], ...CLUSTERS.map(c => [c, `Cluster ${c}`] as [string, string])];
    container.innerHTML = options.map(([value, label]) => `
        <button type="button" class="filter-pill${value === activeCluster ? " is-active" : ""}" data-cluster-pill="${value}" aria-pressed="${value === activeCluster}">${label}</button>
    `).join("");
}

byId("projectClusterPills")?.addEventListener("click", event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const pill = target.closest<HTMLButtonElement>("[data-cluster-pill]");
    if (!pill) return;
    activeCluster = pill.dataset.clusterPill || "";
    renderActiveTab();
});
let myError = "";

function byId<T extends HTMLElement>(id: string): T | null {
    return document.getElementById(id) as T | null;
}

function setText(id: string, text: string) {
    const element = byId(id);
    if (element) element.textContent = text;
}

function metadataText(project: ProjectRow, key: string): string {
    const value = project.metadata?.[key];
    return typeof value === "string" ? value : "";
}

function techTags(project: ProjectRow): string[] {
    return toSkillList(project.metadata?.tech_stack);
}

/** Real approved projects, topped up with labeled samples while the gallery is sparse. */
function galleryProjects(): ProjectRow[] {
    if (approvedError || !shouldShowSamples(approvedProjects.length)) return approvedProjects;
    return [...approvedProjects, ...(SAMPLE_PROJECTS as ProjectRow[])];
}

function projectInitials(title: string): string {
    return title.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]?.toUpperCase()).join("") || "AT";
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
    setText("projectShowcaseName", currentUserName);
    setText("projectShowcaseAvatar", projectInitials(currentUserName));
}

function projectCard(project: ProjectRow): string {
    const author = metadataText(project, "author_name") || "AuratTech Alumna";
    const liveLink = safeHttpUrl(metadataText(project, "live_link"));
    const githubLink = validRepoLink(metadataText(project, "github_link"));
    const cover = safeHttpUrl(metadataText(project, "cover_image_url"));
    const tags = techTags(project);
    const status = STATUS_LABELS[project.status] ? project.status : "pending";
    const statusLabel = STATUS_LABELS[status];
    const isSample = isSampleId(project.id);
    const canEdit = !isSample && Boolean(currentUserId) && project.created_by === currentUserId;
    const title = project.title || "Alumni Project";

    if (isSample) {
        return `
        <article class="project-card is-sample" data-project-id="${escapeHtml(project.id)}">
            <div class="project-card-cover">
                <span class="project-card-mark" aria-hidden="true">${escapeHtml(projectInitials(title))}</span>
                <span class="project-status-badge sample">Sample</span>
            </div>
            <div class="project-card-body">
                <h3>${escapeHtml(title)}</h3>
                <span class="project-card-author">By ${escapeHtml(author)}</span>
                <p class="project-card-desc">${escapeHtml(project.body)}</p>
                ${tags.length ? `<ul class="project-stack" aria-label="Tech stack">${tags.map(tag => `<li>${escapeHtml(tag)}</li>`).join("")}</ul>` : ""}
            </div>
            <div class="project-card-footer">
                <span class="project-btn sample-note">Sample project for demo purposes</span>
            </div>
        </article>
    `;
    }

    return `
        <article class="project-card" data-project-id="${escapeHtml(project.id)}">
            <div class="project-card-cover">
                <span class="project-card-mark" aria-hidden="true">${escapeHtml(projectInitials(title))}</span>
                ${cover ? `<img src="${escapeHtml(cover)}" alt="${escapeHtml(title)} cover image" loading="lazy" referrerpolicy="no-referrer">` : ""}
                <span class="project-status-badge ${escapeHtml(status === "published" ? "approved" : status)}">${escapeHtml(statusLabel)}</span>
            </div>
            <div class="project-card-body">
                <h3>${escapeHtml(title)}</h3>
                <span class="project-card-author">By ${escapeHtml(author)}</span>
                <p class="project-card-desc">${escapeHtml(project.body)}</p>
                ${tags.length ? `<ul class="project-stack" aria-label="Tech stack">${tags.map(tag => `<li>${escapeHtml(tag)}</li>`).join("")}</ul>` : ""}
            </div>
            <div class="project-card-footer">
                ${liveLink ? `<a class="project-btn live" href="${escapeHtml(liveLink)}" target="_blank" rel="noopener noreferrer" aria-label="Open live version of ${escapeHtml(title)}">Live ↗</a>` : ""}
                ${githubLink ? `<a class="project-btn github" href="${escapeHtml(githubLink)}" target="_blank" rel="noopener noreferrer" aria-label="Open GitHub repository for ${escapeHtml(title)}">GitHub</a>` : ""}
                ${canEdit ? `<button type="button" class="project-btn edit" data-project-edit="${escapeHtml(project.id)}" aria-label="Edit ${escapeHtml(title)}">Edit</button>` : ""}
            </div>
        </article>
    `;
}

function matchesFilters(project: ProjectRow, search: string, skill: string): boolean {
    const tags = techTags(project);
    if (activeCluster && authorClusters.get(project.created_by) !== activeCluster) return false;
    if (skill && !tags.some(tag => tag.toLowerCase() === skill)) return false;
    if (!search) return true;
    const haystack = [
        project.title,
        project.body,
        metadataText(project, "author_name"),
        ...tags
    ].join(" ").toLowerCase();
    return haystack.includes(search);
}

function refreshSkillOptions() {
    const select = byId<HTMLSelectElement>("projectSkillFilter");
    if (!select) return;
    const source = activeTab === "approved" ? galleryProjects() : myProjects;
    const skills = new Map<string, string>();
    source.flatMap(techTags).forEach(tag => {
        const key = tag.toLowerCase();
        if (!skills.has(key)) skills.set(key, tag);
    });
    const previous = select.value;
    const sorted = [...skills.entries()].sort((a, b) => a[1].localeCompare(b[1]));
    select.innerHTML = `<option value="">All skills</option>${sorted
        .map(([key, label]) => `<option value="${escapeHtml(key)}">${escapeHtml(label)}</option>`)
        .join("")}`;
    select.value = skills.has(previous) ? previous : "";
}

function renderList(
    containerId: string,
    noteId: string,
    projects: ProjectRow[],
    loadError: string,
    emptyText: string
) {
    const container = byId(containerId);
    if (!container) return;
    if (loadError) {
        container.innerHTML = `<p class="project-empty">${escapeHtml(loadError)}</p>`;
        setText(noteId, "");
        return;
    }
    const search = (byId<HTMLInputElement>("projectSearch")?.value || "").trim().toLowerCase();
    const skill = byId<HTMLSelectElement>("projectSkillFilter")?.value || "";
    const filtered = projects.filter(project => matchesFilters(project, search, skill));
    const filtering = Boolean(search || skill || activeCluster);

    if (!projects.length) {
        container.innerHTML = `<p class="project-empty">${escapeHtml(emptyText)}</p>`;
    } else if (!filtered.length) {
        container.innerHTML = '<p class="project-empty">No projects match these filters yet. Try another cluster or skill.</p>';
    } else {
        container.innerHTML = filtered.map(projectCard).join("");
    }
    setText(noteId, filtering && projects.length
        ? `Showing ${filtered.length} of ${projects.length} project${projects.length === 1 ? "" : "s"}.`
        : "");
}

function renderActiveTab() {
    renderClusterPills();
    if (activeTab === "approved") {
        renderList("projectList", "approvedResultsNote", galleryProjects(), approvedError, "No approved projects are in the showcase yet.");
    } else {
        renderList(
            "myProjectSubmissions",
            "myResultsNote",
            myProjects,
            myError,
            currentUserId ? "You have not submitted a project yet. Use “+ Submit Project” to share your work." : "Sign in to see your submissions."
        );
    }
}

async function loadProjects() {
    const gallery = byId("projectList");
    if (gallery && !approvedProjects.length) gallery.innerHTML = skeletonCards(3, "is-project");
    const approvedResult = await supabase
        .from("portal_content")
        .select(PROJECT_COLUMNS)
        .eq("type", "project")
        .eq("status", "approved")
        .order("created_at", { ascending: false });
    approvedError = approvedResult.error?.message || "";
    approvedProjects = (approvedResult.data || []) as ProjectRow[];
    const authorIds = [...new Set(approvedProjects.map(project => project.created_by))].filter(Boolean);
    if (authorIds.length) {
        const { data: clusterRows } = await supabase.from("profiles").select("id, cluster").in("id", authorIds);
        authorClusters = new Map(((clusterRows || []) as { id: string; cluster: string | null }[])
            .map(row => [row.id, String(row.cluster || "").match(/[1-5]/)?.[0] || ""] as [string, string])
            .filter(([, cluster]) => Boolean(cluster)));
    }

    if (currentUserId) {
        const ownResult = await supabase
            .from("portal_content")
            .select(PROJECT_COLUMNS)
            .eq("type", "project")
            .eq("created_by", currentUserId)
            .order("created_at", { ascending: false });
        myError = ownResult.error?.message || "";
        myProjects = (ownResult.data || []) as ProjectRow[];
    } else {
        myError = "";
        myProjects = [];
    }

    setText("approvedProjectCount", String(galleryProjects().length));
    setText("myProjectCount", String(myProjects.length));
    refreshSkillOptions();
    renderActiveTab();
}

function selectTab(tab: ProjectTab, focus = false) {
    activeTab = tab;
    document.querySelectorAll<HTMLButtonElement>("[data-project-tab]").forEach(button => {
        const selected = button.dataset.projectTab === tab;
        button.classList.toggle("active", selected);
        button.setAttribute("aria-selected", String(selected));
        button.tabIndex = selected ? 0 : -1;
        if (selected && focus) button.focus();
    });
    const approvedPanel = byId("projectPanelApproved");
    const minePanel = byId("projectPanelMine");
    if (approvedPanel) approvedPanel.hidden = tab !== "approved";
    if (minePanel) minePanel.hidden = tab !== "mine";
    refreshSkillOptions();
    renderActiveTab();
}

document.querySelectorAll<HTMLButtonElement>("[data-project-tab]").forEach(button => {
    button.addEventListener("click", () => selectTab(button.dataset.projectTab === "mine" ? "mine" : "approved"));
    button.addEventListener("keydown", event => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        selectTab(activeTab === "approved" ? "mine" : "approved", true);
    });
});

byId<HTMLInputElement>("projectSearch")?.addEventListener("input", renderActiveTab);
byId<HTMLSelectElement>("projectSkillFilter")?.addEventListener("change", renderActiveTab);

// A broken cover URL falls back to the brand gradient underneath.
["projectList", "myProjectSubmissions"].forEach(id => {
    byId(id)?.addEventListener("error", event => {
        const target = event.target;
        if (target instanceof HTMLImageElement) target.remove();
    }, true);
});

/* ---------- Submit / edit modal ---------- */

const dialog = byId<HTMLDialogElement>("projectDialog");
const form = byId<HTMLFormElement>("projectForm");
const field = {
    id: () => byId<HTMLInputElement>("projectId"),
    title: () => byId<HTMLInputElement>("projectTitle"),
    description: () => byId<HTMLTextAreaElement>("projectDescription"),
    liveLink: () => byId<HTMLInputElement>("projectLiveLink"),
    githubLink: () => byId<HTMLInputElement>("projectLink"),
    cover: () => byId<HTMLInputElement>("projectCover")
};
let lastTrigger: HTMLElement | null = null;

const skillRoot = byId("projectSkillInput");
const skillChips = byId("projectSkillChips");
const skillEntry = byId<HTMLInputElement>("projectSkillEntry");
const skillInput = skillRoot && skillChips && skillEntry
    ? createSkillTagInput({
        root: skillRoot,
        chips: skillChips,
        entry: skillEntry,
        addButton: byId<HTMLButtonElement>("projectSkillAdd"),
        status: byId("projectSkillStatus")
    })
    : null;

function setFormMessage(text: string) {
    setText("projectFormMessage", text);
}

function openProjectDialog(project?: ProjectRow) {
    if (!dialog || !form) return;
    form.reset();
    skillInput?.clear();
    setFormMessage("");
    const editing = Boolean(project);
    const editingApproved = project?.status === "approved";
    setText("projectDialogKicker", editing ? "EDIT PROJECT" : "SUBMIT A PROJECT");
    setText("projectDialogTitle", editing ? "Update Project Details" : "Share Your Work");
    setText("projectDialogHint", editingApproved
        ? "This project is already approved. Your changes go live in the showcase right away."
        : editing
            ? "Saving keeps this project in the admin review queue until it is approved."
            : "New projects appear in the showcase after an admin approves them.");
    setText("projectFormSubmit", editing ? "Save Changes" : "Submit for Admin Approval");
    const idInput = field.id();
    if (idInput) idInput.value = project?.id || "";
    if (project) {
        field.title()!.value = project.title;
        field.description()!.value = project.body;
        skillInput?.setSkills(techTags(project));
        field.liveLink()!.value = metadataText(project, "live_link");
        field.githubLink()!.value = metadataText(project, "github_link");
        field.cover()!.value = metadataText(project, "cover_image_url");
    }
    lastTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    field.title()?.focus();
}

function closeProjectDialog() {
    dialog?.close();
}

dialog?.addEventListener("close", () => {
    lastTrigger?.focus();
    lastTrigger = null;
});

// Clicking the dimmed backdrop (outside the dialog box) closes it.
dialog?.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inside = event.clientX >= rect.left && event.clientX <= rect.right &&
        event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!inside) closeProjectDialog();
});

byId("openProjectSubmit")?.addEventListener("click", () => openProjectDialog());
byId("closeProjectDialog")?.addEventListener("click", closeProjectDialog);
byId("cancelProjectDialog")?.addEventListener("click", closeProjectDialog);

function handleEditClick(event: Event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>("[data-project-edit]");
    const projectId = button?.dataset.projectEdit;
    if (!projectId || isSampleId(projectId)) return;
    const project = myProjects.find(item => item.id === projectId) ||
        approvedProjects.find(item => item.id === projectId && item.created_by === currentUserId);
    if (project) openProjectDialog(project);
}

byId("projectList")?.addEventListener("click", handleEditClick);
byId("myProjectSubmissions")?.addEventListener("click", handleEditClick);

function flashPageMessage(text: string) {
    setText("projectSubmissionMessage", text);
    window.setTimeout(() => setText("projectSubmissionMessage", ""), 6000);
}

form?.addEventListener("submit", async event => {
    event.preventDefault();
    const projectId = field.id()?.value || "";
    const title = field.title()?.value.trim() || "";
    const description = field.description()?.value.trim() || "";
    const liveLink = field.liveLink()?.value.trim() || "";
    const githubLink = field.githubLink()?.value.trim() || "";
    const cover = field.cover()?.value.trim() || "";

    // A skill still sitting in the entry box counts too.
    if (skillInput && !skillInput.commitPending()) {
        setFormMessage("Check the skill you are adding, then try again.");
        return;
    }
    const techStack = skillInput?.getSkills() || [];

    if (!title || !description || !techStack.length || (!liveLink && !githubLink)) {
        setFormMessage("Add a title, description, at least one skill, and at least one project link.");
        return;
    }
    if ([liveLink, cover].some(link => link && !safeHttpUrl(link))) {
        setFormMessage("Use a full web address that starts with https:// for the demo link and cover image.");
        return;
    }
    if (githubLink && !validRepoLink(githubLink)) {
        setFormMessage("Use your repository's https:// link on GitHub, GitLab, Bitbucket or Hugging Face, for example https://github.com/you/project.");
        return;
    }
    if (!currentUserId) {
        setFormMessage("Sign in again before submitting a project.");
        return;
    }

    const submitButton = byId<HTMLButtonElement>("projectFormSubmit");
    if (submitButton) submitButton.disabled = true;
    setFormMessage(projectId ? "Saving changes…" : "Submitting project…");

    const projectMetadata = {
        author_name: currentUserName,
        live_link: liveLink || null,
        github_link: githubLink || null,
        cover_image_url: cover || null,
        tech_stack: techStack
    };

    if (projectId) {
        const existing = myProjects.find(item => item.id === projectId) ||
            approvedProjects.find(item => item.id === projectId);
        // Already-approved projects stay approved; pending/rejected ones go (back) to review.
        const keepApproved = existing?.status === "approved";
        const { error } = await supabase
            .from("portal_content")
            .update({
                title,
                body: description,
                status: keepApproved ? "approved" : "pending",
                metadata: { ...(existing?.metadata || {}), ...projectMetadata }
            })
            .eq("id", projectId)
            .eq("created_by", currentUserId);

        if (submitButton) submitButton.disabled = false;
        if (error) {
            setFormMessage(keepApproved && error.code === "42501"
                ? "This approved project could not be updated yet. An admin needs to apply the latest database rules (supabase/setup.sql)."
                : error.message);
            return;
        }
        closeProjectDialog();
        await loadProjects();
        if (keepApproved) {
            flashPageMessage("Project updated successfully!");
            showToast("Project updated.");
        } else {
            flashPageMessage("Changes saved! Your project is pending Admin approval.");
            showToast("Changes saved. An admin will review them soon.");
            selectTab("mine");
        }
        return;
    }

    const { error } = await supabase.from("portal_content").insert({
        type: "project",
        created_by: currentUserId,
        title,
        body: description,
        status: "pending",
        metadata: projectMetadata
    });
    if (submitButton) submitButton.disabled = false;
    if (error) {
        setFormMessage(error.message);
        return;
    }
    closeProjectDialog();
    await loadProjects();
    selectTab("mine");
    flashPageMessage("Project submitted! It is pending Admin approval.");
    showToast("Project submitted. An admin will review it soon.");
});

void (async () => {
    await loadUser();
    await loadProjects();
    // Links from Community (#submit) and My Profile (#mine).
    if (window.location.hash === "#submit" && currentUserId) openProjectDialog();
    else if (window.location.hash === "#mine") selectTab("mine");
})();
