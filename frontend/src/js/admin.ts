import { supabase } from "../lib/supabaseClient";
import { routeGuard } from "../lib/routeGuard";
import { escapeHtml, formatTodayDate, inputValue, PortalContent, safeHttpUrl } from "../lib/portalData";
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

function renderProjects(items: PortalContent[]) {
    const list = document.getElementById("projectApprovalList");
    if (!list) return;
    const projects = items.filter(item => item.type === "project" && item.status === "pending");
    if (!projects.length) {
        list.innerHTML = '<div class="feature-item"><p>No projects are waiting for approval.</p></div>';
        return;
    }
    list.innerHTML = projects.map(project => {
        const liveLink = getMetadataText(project, "live_link");
        const githubLink = getMetadataText(project, "github_link");
        const safeLiveLink = safeHttpUrl(liveLink) ? liveLink : "";
        const safeGithubLink = safeHttpUrl(githubLink) ? githubLink : "";
        return `
        <article class="feature-item">
            <div><h3>${escapeHtml(project.title)}</h3><p>${escapeHtml(project.body)}</p><span class="feature-meta">Submitted by ${escapeHtml(getMetadataText(project, "author_name", "Alumni member"))}</span>${safeLiveLink ? `<a class="feature-meta" href="${escapeHtml(safeLiveLink)}" target="_blank" rel="noopener noreferrer">Live project</a>` : ""}${safeGithubLink ? `<a class="feature-meta" href="${escapeHtml(safeGithubLink)}" target="_blank" rel="noopener noreferrer">GitHub</a>` : ""}</div>
            <div class="feature-actions"><span class="feature-status ${escapeHtml(project.status)}">${escapeHtml(project.status)}</span>${project.status === "pending" ? `<button class="approve" type="button" data-project-action="approved" data-project-id="${escapeHtml(project.id)}">Approve</button><button class="reject" type="button" data-project-action="rejected" data-project-id="${escapeHtml(project.id)}">Reject</button>` : ""}</div>
        </article>
    `;
    }).join("");
}

async function loadAdminContent() {
    const { data, error } = await supabase
        .from("portal_content")
        .select("id, type, created_by, title, body, status, metadata, created_at")
        .in("type", ["announcement", "project"])
        .order("created_at", { ascending: false });
    if (error) {
        showMessage(error.message);
        return;
    }
    const items = (data || []) as PortalContent[];
    renderNews(items);
    renderProjects(items);
}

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

void loadAdminContent();
void loadPendingReports();
