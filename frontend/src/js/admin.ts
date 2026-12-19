import { supabase } from "../lib/supabaseClient";
import { routeGuard } from "../lib/routeGuard";
import { escapeHtml, formatDate, formatTodayDate, inputValue, PortalContent, safeHttpUrl } from "../lib/portalData";
import { draftPostFromNote } from "../utils/aiHelpers";
import { mountAdminCopilot } from "../components/adminCopilot";

void routeGuard;

const message = document.getElementById("adminMessage");

async function mountAdminAssistant() {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user || data.user.app_metadata?.role !== "admin") return;
    mountAdminCopilot({ supabase });
}

void mountAdminAssistant();

function showMessage(text: string) {
    if (message) message.textContent = text;
}

function getMetadataText(item: PortalContent, key: string, fallback = ""): string {
    const value = item.metadata[key];
    return typeof value === "string" ? value : fallback;
}

function renderNews(items: PortalContent[]) {
    const list = document.getElementById("newsAdminList");
    if (!list) return;
    const announcements = items.filter(item => item.type === "announcement");
    if (!announcements.length) {
        list.innerHTML = '<div class="feature-item"><p>No AuratTech news published yet.</p></div>';
        return;
    }
    list.innerHTML = announcements.map(item => {
        const pinned = item.metadata.pinned === true;
        return `
            <article class="feature-item">
                <div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.body)}</p></div>
                <div class="feature-actions"><span class="feature-status ${pinned ? "pinned" : ""}">${pinned ? "Pinned" : "Unpinned"}</span><button type="button" data-news-toggle="${escapeHtml(item.id)}">${pinned ? "Unpin" : "Pin"}</button></div>
            </article>
        `;
    }).join("");
}

type CommunityType = "community_post" | "discussion_thread" | "discussion_reply";

const COMMUNITY_TYPES: CommunityType[] = ["community_post", "discussion_thread", "discussion_reply"];
const COMMUNITY_TYPE_LABELS: Record<CommunityType, string> = {
    community_post: "Community post",
    discussion_thread: "Q&A question",
    discussion_reply: "Q&A reply"
};
const PROJECT_STATUS_LABELS: Record<string, string> = {
    pending: "Pending",
    approved: "Approved",
    rejected: "Rejected",
    published: "Published"
};

let adminItems: PortalContent[] = [];
let profileNames = new Map<string, string>();

function isCommunityType(type: string): type is CommunityType {
    return (COMMUNITY_TYPES as string[]).includes(type);
}

function authorName(item: PortalContent): string {
    return profileNames.get(item.created_by) ||
        getMetadataText(item, "author_name") ||
        "Alumni member";
}

function techStack(item: PortalContent): string[] {
    const value = item.metadata.tech_stack;
    if (Array.isArray(value)) return value.map(String).map(tag => tag.trim()).filter(Boolean);
    if (typeof value === "string") return value.split(",").map(tag => tag.trim()).filter(Boolean);
    return [];
}

function shortDate(value: string): string {
    return formatDate(value, { dateStyle: "medium" }) || "—";
}

function countChip(label: string, count: number, status = ""): string {
    return `<span class="feature-status ${escapeHtml(status)}">${escapeHtml(label)}: ${count}</span>`;
}

function readFilter(id: string): string {
    const element = document.getElementById(id);
    return element instanceof HTMLInputElement || element instanceof HTMLSelectElement
        ? element.value.trim().toLowerCase()
        : "";
}

function renderProjects() {
    const list = document.getElementById("projectApprovalList");
    if (!list) return;
    const projects = adminItems.filter(item => item.type === "project");
    const counts = { pending: 0, approved: 0, rejected: 0 };
    projects.forEach(project => {
        if (project.status in counts) counts[project.status as keyof typeof counts] += 1;
    });

    const countsEl = document.getElementById("projectStatusCounts");
    if (countsEl) {
        countsEl.innerHTML = countChip("Total", projects.length) +
            countChip("Pending", counts.pending, "pending") +
            countChip("Approved", counts.approved, "approved") +
            countChip("Rejected", counts.rejected, "rejected");
    }
    const navCount = document.getElementById("pendingProjectNavCount");
    if (navCount) {
        navCount.textContent = String(counts.pending);
        navCount.hidden = counts.pending === 0;
    }

    const status = readFilter("projectStatusFilter") || "all";
    const search = readFilter("projectReviewSearch");
    const visible = projects.filter(project => {
        if (status !== "all" && project.status !== status) return false;
        if (!search) return true;
        return [project.title, project.body, authorName(project), ...techStack(project)]
            .join(" ").toLowerCase().includes(search);
    });

    if (!projects.length) {
        list.innerHTML = '<div class="feature-item"><p>No projects have been submitted yet.</p></div>';
        return;
    }
    if (!visible.length) {
        list.innerHTML = '<div class="feature-item"><p>No projects match this status or search.</p></div>';
        return;
    }

    list.innerHTML = visible.map(project => {
        const liveLink = safeHttpUrl(getMetadataText(project, "live_link"));
        const githubLink = safeHttpUrl(getMetadataText(project, "github_link"));
        const tags = techStack(project);
        const id = escapeHtml(project.id);
        const label = PROJECT_STATUS_LABELS[project.status] || project.status;
        return `
        <article class="feature-item admin-review-item">
            <div>
                <h3>${escapeHtml(project.title)}</h3>
                <p>${escapeHtml(project.body)}</p>
                ${tags.length ? `<div class="feature-tags">${tags.map(tag => `<span>${escapeHtml(tag)}</span>`).join("")}</div>` : ""}
                <span class="feature-meta">Submitted by ${escapeHtml(authorName(project))} · ${escapeHtml(shortDate(project.created_at))}</span>
                ${liveLink ? `<a class="feature-meta" href="${escapeHtml(liveLink)}" target="_blank" rel="noopener noreferrer">Live project</a>` : ""}
                ${githubLink ? `<a class="feature-meta" href="${escapeHtml(githubLink)}" target="_blank" rel="noopener noreferrer">GitHub</a>` : ""}
            </div>
            <div class="feature-actions">
                <span class="feature-status ${escapeHtml(project.status)}">${escapeHtml(label)}</span>
                ${project.status !== "approved" ? `<button class="approve" type="button" data-project-action="approved" data-project-id="${id}">Approve</button>` : ""}
                ${project.status !== "rejected" ? `<button class="reject" type="button" data-project-action="rejected" data-project-id="${id}">Reject</button>` : ""}
                <button class="delete" type="button" data-content-delete="${id}" data-content-label="project">Delete</button>
            </div>
        </article>
    `;
    }).join("");
}

function renderCommunity() {
    const list = document.getElementById("communityAdminList");
    if (!list) return;
    const posts = adminItems.filter(item => isCommunityType(item.type));
    const threadTitles = new Map(
        adminItems.filter(item => item.type === "discussion_thread").map(item => [item.id, item.title])
    );

    const countsEl = document.getElementById("communityTypeCounts");
    if (countsEl) {
        countsEl.innerHTML = countChip("Total", posts.length) +
            COMMUNITY_TYPES.map(type => countChip(`${COMMUNITY_TYPE_LABELS[type]}s`, posts.filter(item => item.type === type).length)).join("");
    }

    const type = readFilter("communityTypeFilter") || "all";
    const search = readFilter("communitySearch");
    const visible = posts.filter(item => {
        if (type !== "all" && item.type !== type) return false;
        if (!search) return true;
        return [item.title, item.body, authorName(item)].join(" ").toLowerCase().includes(search);
    });

    if (!posts.length) {
        list.innerHTML = '<div class="feature-item"><p>No community posts or Q&amp;A yet.</p></div>';
        return;
    }
    if (!visible.length) {
        list.innerHTML = '<div class="feature-item"><p>No posts match this type or search.</p></div>';
        return;
    }

    list.innerHTML = visible.map(item => {
        const kind = item.type as CommunityType;
        const threadId = getMetadataText(item, "thread_id");
        const context = kind === "discussion_reply"
            ? `Reply to “${threadTitles.get(threadId) || "a Q&A question"}”`
            : kind === "community_post"
                ? getMetadataText(item, "tab_category")
                : getMetadataText(item, "category");
        const heading = kind === "discussion_reply" ? "Q&A reply" : item.title;
        const label = kind === "discussion_reply" ? "reply" : kind === "discussion_thread" ? "question" : "post";
        return `
        <article class="feature-item admin-review-item">
            <div>
                <h3>${escapeHtml(heading)}</h3>
                <p>${escapeHtml(item.body)}</p>
                <span class="feature-meta">${escapeHtml(authorName(item))} · ${escapeHtml(shortDate(item.created_at))}${context ? ` · ${escapeHtml(context)}` : ""}</span>
            </div>
            <div class="feature-actions">
                <span class="feature-status admin-review-type">${escapeHtml(COMMUNITY_TYPE_LABELS[kind])}</span>
                ${item.status !== "published" && item.status !== "approved" ? `<span class="feature-status ${escapeHtml(item.status)}">${escapeHtml(PROJECT_STATUS_LABELS[item.status] || item.status)}</span>` : ""}
                <button class="delete" type="button" data-content-delete="${escapeHtml(item.id)}" data-content-label="${label}">Delete</button>
            </div>
        </article>
    `;
    }).join("");
}

type ActivityRecord = {
    userId: string;
    name: string;
    posts: number;
    projects: number;
    approved: number;
    latest: string;
};

function renderActivity() {
    const body = document.getElementById("activityTableBody");
    const summary = document.getElementById("activitySummary");
    if (!body) return;
    const records = new Map<string, ActivityRecord>();
    adminItems
        .filter(item => item.type === "project" || isCommunityType(item.type))
        .forEach(item => {
            const record = records.get(item.created_by) || {
                userId: item.created_by,
                name: authorName(item),
                posts: 0,
                projects: 0,
                approved: 0,
                latest: item.created_at
            };
            if (item.type === "project") {
                record.projects += 1;
                if (item.status === "approved") record.approved += 1;
            } else {
                record.posts += 1;
            }
            if (new Date(item.created_at).getTime() > new Date(record.latest).getTime()) record.latest = item.created_at;
            records.set(item.created_by, record);
        });

    const rows = [...records.values()].sort((a, b) => new Date(b.latest).getTime() - new Date(a.latest).getTime());
    if (summary) {
        summary.textContent = rows.length
            ? `${rows.length} active alumn${rows.length === 1 ? "a" : "ae"} with posts, Q&A or project submissions.`
            : "No alumni activity recorded yet.";
    }
    body.innerHTML = rows.length
        ? rows.map(row => `
            <tr>
                <td><strong>${escapeHtml(row.name)}</strong></td>
                <td class="num">${row.posts}</td>
                <td class="num">${row.projects}</td>
                <td class="num">${row.approved}</td>
                <td>${escapeHtml(formatDate(row.latest, { dateStyle: "medium", timeStyle: "short" }) || "—")}</td>
            </tr>
        `).join("")
        : '<tr><td class="admin-table-empty" colspan="5">No alumni activity recorded yet.</td></tr>';
}

async function loadProfileNames(userIds: string[]) {
    const ids = [...new Set(userIds)].filter(Boolean);
    if (!ids.length) return;
    const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", ids);
    if (error || !data) return;
    profileNames = new Map(
        (data as { id: string; full_name: string | null }[])
            .filter(row => row.full_name?.trim())
            .map(row => [row.id, String(row.full_name).trim()])
    );
}

async function loadAdminContent() {
    const { data, error } = await supabase
        .from("portal_content")
        .select("id, type, created_by, title, body, status, metadata, created_at")
        .in("type", ["announcement", "project", ...COMMUNITY_TYPES])
        .order("created_at", { ascending: false });
    if (error) {
        showMessage(error.message);
        return;
    }
    adminItems = (data || []) as PortalContent[];
    await loadProfileNames(
        adminItems.filter(item => item.type === "project" || isCommunityType(item.type)).map(item => item.created_by)
    );
    renderNews(adminItems);
    renderProjects();
    renderCommunity();
    renderActivity();
}

["projectStatusFilter", "projectReviewSearch"].forEach(id => {
    document.getElementById(id)?.addEventListener("input", renderProjects);
});
["communityTypeFilter", "communitySearch"].forEach(id => {
    document.getElementById(id)?.addEventListener("input", renderCommunity);
});

async function loadPendingReports() {
    const canonicalResult = await supabase
        .from("content_reports")
        .select("id, content_id, reason, status, created_at")
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(50);
    let data: unknown[] | null = canonicalResult.data as unknown[] | null;
    let error = canonicalResult.error;
    if (error?.code === "42703") {
        const legacyResult = await supabase
            .from("content_reports")
            .select("id, post_id, reason, status, created_at")
            .eq("status", "pending")
            .order("created_at", { ascending: false })
            .limit(50);
        data = legacyResult.data as unknown[] | null;
        error = legacyResult.error;
    }
    if (error) {
        showMessage(error.message);
        return;
    }
    const count = data?.length || 0;
    if (count) showMessage(`${count} pending content report${count === 1 ? "" : "s"} need review.`);
}

formatTodayDate();

document.querySelectorAll<HTMLButtonElement>("[data-admin-tab]").forEach(button => {
    button.addEventListener("click", () => {
        const activeTab = button.dataset.adminTab;
        document.querySelectorAll<HTMLButtonElement>("[data-admin-tab]").forEach(tab => {
            const isSelected = tab === button;
            tab.classList.toggle("active", isSelected);
            tab.setAttribute("aria-selected", String(isSelected));
        });
        document.querySelectorAll<HTMLElement>("[data-admin-panel]").forEach(panel => {
            panel.hidden = panel.dataset.adminPanel !== activeTab;
        });
        showMessage("");
    });
});

document.getElementById("opportunityForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) {
        showMessage(authError?.message || "Sign in again to publish an opportunity.");
        return;
    }
    const link = inputValue("opportunityLink");
    if (link && !safeHttpUrl(link)) {
        showMessage("Enter a valid HTTP or HTTPS application link.");
        return;
    }
    const { error } = await supabase.from("portal_content").insert({
        type: "opportunity",
        created_by: userData.user.id,
        title: inputValue("opportunityTitle"),
        body: inputValue("opportunitySummary"),
        status: "published",
        metadata: {
            category: inputValue("opportunityType"),
            organization: inputValue("opportunityOrganization"),
            work_mode: inputValue("opportunityMode"),
            tags: inputValue("opportunityTags").split(",").map(value => value.trim()).filter(Boolean),
            link,
            verified: true
        }
    });
    if (error) {
        showMessage(error.message);
        return;
    }
    form.reset();
    showMessage("Verified opportunity published to the Opportunities Hub.");
});

document.getElementById("eventForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const startsAtValue = inputValue("eventDate");
    const startsAt = new Date(startsAtValue);
    if (Number.isNaN(startsAt.getTime())) {
        showMessage("Enter a valid event date and time.");
        return;
    }
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) {
        showMessage(authError?.message || "Sign in again to publish an event.");
        return;
    }
    const { error } = await supabase.from("portal_content").insert({
        type: "event",
        created_by: userData.user.id,
        title: inputValue("eventTitle"),
        body: inputValue("eventDescription"),
        status: "published",
        metadata: { starts_at: startsAt.toISOString(), format: inputValue("eventFormat") }
    });
    if (error) {
        showMessage(error.message);
        return;
    }
    form.reset();
    showMessage("Event published. Members will see it on the Events page and dashboard.");
});

document.getElementById("draftNewsPostButton")?.addEventListener("click", () => {
    const note = (document.getElementById("newsDraftNote") as HTMLInputElement | null)?.value || "";
    const draft = draftPostFromNote(note);
    if (!draft.title || !draft.body) {
        showMessage("Enter a short note before drafting a news post.");
        return;
    }
    const title = document.getElementById("newsTitle") as HTMLInputElement | null;
    const body = document.getElementById("newsBody") as HTMLTextAreaElement | null;
    if (title) title.value = draft.title;
    if (body) body.value = draft.body;
});

document.getElementById("newsForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) {
        showMessage(authError?.message || "Sign in again to publish news.");
        return;
    }
    const { error } = await supabase.from("portal_content").insert({
        type: "announcement",
        created_by: userData.user.id,
        title: inputValue("newsTitle"),
        body: inputValue("newsBody"),
        status: "published",
        metadata: {
            pinned: (document.getElementById("newsPin") as HTMLInputElement | null)?.checked ?? false
        }
    });
    if (error) {
        showMessage(error.message);
        return;
    }
    form.reset();
    const pinCheckbox = document.getElementById("newsPin") as HTMLInputElement | null;
    if (pinCheckbox) pinCheckbox.checked = true;
    await loadAdminContent();
    showMessage("AuratTech news published.");
});

document.getElementById("newsAdminList")?.addEventListener("click", async event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>("[data-news-toggle]");
    if (!button?.dataset.newsToggle) return;
    const { data, error: loadError } = await supabase
        .from("portal_content")
        .select("metadata")
        .eq("id", button.dataset.newsToggle)
        .single();
    if (loadError) {
        showMessage(loadError.message);
        return;
    }
    const metadata = (data?.metadata || {}) as Record<string, unknown>;
    const pinned = metadata.pinned === true;
    const { error } = await supabase
        .from("portal_content")
        .update({ metadata: { ...metadata, pinned: !pinned } })
        .eq("id", button.dataset.newsToggle);
    if (error) {
        showMessage(error.message);
        return;
    }
    await loadAdminContent();
    showMessage(pinned ? "News unpinned." : "News pinned to alumni dashboards.");
});

document.getElementById("projectApprovalList")?.addEventListener("click", async event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>("[data-project-action]");
    const status = button?.dataset.projectAction;
    const projectId = button?.dataset.projectId;
    if (!button || !projectId || (status !== "approved" && status !== "rejected")) return;
    button.disabled = true;
    const { error } = await supabase.from("portal_content").update({ status }).eq("id", projectId);
    if (error) {
        button.disabled = false;
        showMessage(error.message);
        return;
    }
    await loadAdminContent();
    showMessage(`Project ${status}.`);
});

async function handleContentDelete(event: Event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>("[data-content-delete]");
    const contentId = button?.dataset.contentDelete;
    if (!button || !contentId) return;
    const label = button.dataset.contentLabel || "item";
    if (!window.confirm(`Delete this ${label} permanently? This cannot be undone.`)) return;
    button.disabled = true;
    const { error } = await supabase.from("portal_content").delete().eq("id", contentId);
    if (error) {
        button.disabled = false;
        showMessage(error.message);
        return;
    }
    await loadAdminContent();
    showMessage(`The ${label} was deleted.`);
}

document.getElementById("projectApprovalList")?.addEventListener("click", handleContentDelete);
document.getElementById("communityAdminList")?.addEventListener("click", handleContentDelete);

void loadAdminContent();
void loadPendingReports();
