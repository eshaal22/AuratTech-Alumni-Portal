import { supabase } from "../lib/supabaseClient";
import { routeGuard } from "../lib/routeGuard";
import { escapeHtml, formatDate, formatTodayDate, inputValue, PortalContent, safeHttpUrl } from "../lib/portalData";
import { draftPostFromNote } from "../utils/aiHelpers";
import { mountAdminCopilot } from "../components/adminCopilot";
import {
    ADMIN_AUTHOR_NAME,
    adminBadge,
    adminReplyTime,
    isAdminFlagged,
    isOfficial,
    isPinMarker,
    officialBadge,
    pinnedBadge
} from "../lib/adminReplies";
import { showToast } from "../utils/feedback";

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
    showToast(text, /only auratTech admins|error|could not|failed|denied/i.test(text) ? "error" : "success");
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

function opportunityTags(item: PortalContent): string[] {
    const tags = item.metadata.tags;
    if (Array.isArray(tags)) return tags.map(tag => String(tag).trim()).filter(Boolean);
    return typeof tags === "string" ? tags.split(",").map(tag => tag.trim()).filter(Boolean) : [];
}

function renderOpportunities() {
    const list = document.getElementById("opportunityAdminList");
    if (!list) return;
    const opportunities = adminItems.filter(item => item.type === "opportunity");
    if (!opportunities.length) {
        list.innerHTML = '<div class="feature-item"><p>No opportunities posted yet.</p></div>';
        return;
    }
    list.innerHTML = opportunities.map(item => {
        const details = [
            getMetadataText(item, "organization"),
            getMetadataText(item, "category"),
            getMetadataText(item, "work_mode")
        ].filter(Boolean).join(" · ");
        return `
            <article class="feature-item">
                <div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(details)}</p></div>
                <div class="feature-actions"><span class="feature-status ${item.status === "published" ? "approved" : ""}">${escapeHtml(item.status)}</span><button type="button" data-opportunity-edit="${escapeHtml(item.id)}">Edit</button></div>
            </article>
        `;
    }).join("");
}

type CommunityType = "community_post" | "discussion_thread" | "discussion_reply" | "safety_review";
type CommunityCategory = "discussion" | "qa" | "reply" | "safety" | "community_post";

const COMMUNITY_TYPES: CommunityType[] = ["community_post", "discussion_thread", "discussion_reply", "safety_review"];
const COMMUNITY_CATEGORY_LABELS: Record<CommunityCategory, string> = {
    discussion: "Discussion",
    qa: "Peer Q&A",
    reply: "Reply / answer",
    safety: "Safety review",
    community_post: "Community post"
};
const COMMUNITY_CATEGORY_ORDER: CommunityCategory[] = ["discussion", "qa", "reply", "safety", "community_post"];
const PROJECT_STATUS_LABELS: Record<string, string> = {
    pending: "Pending",
    approved: "Approved",
    rejected: "Rejected",
    published: "Published"
};

let adminItems: PortalContent[] = [];
let profileNames = new Map<string, string>();
/** Authors who have a member profile (admins do not). */
let memberIds = new Set<string>();

function isCommunityType(type: string): type is CommunityType {
    return (COMMUNITY_TYPES as string[]).includes(type);
}

/** An admin reply or pin. A flagged row from a member's profile is treated as a normal member reply. */
function isAdminRow(item: PortalContent): boolean {
    return item.type === "discussion_reply" && isAdminFlagged(item) && !memberIds.has(item.created_by);
}

function adminRowsFor(targetKey: "thread_id" | "review_id", targetId: string): PortalContent[] {
    return adminItems
        .filter(item => isAdminRow(item) && !isPinMarker(item) && getMetadataText(item, targetKey) === targetId)
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
}

function pinMarkersFor(threadId: string): PortalContent[] {
    return adminItems.filter(item => isAdminRow(item) && isPinMarker(item) && getMetadataText(item, "thread_id") === threadId);
}

const openAdminReplyForms = new Set<string>();
let editingAdminReplyId = "";

function adminResponsesMarkup(targetKey: "thread_id" | "review_id", targetId: string): string {
    const rows = adminRowsFor(targetKey, targetId);
    if (!rows.length) return "";
    return `
        <ol class="admin-response-list" aria-label="Admin replies">
            ${rows.map(row => {
                const id = escapeHtml(row.id);
                const official = isOfficial(row);
                if (editingAdminReplyId === row.id) {
                    return `
                <li class="admin-response is-editing">
                    <form class="admin-reply-form" data-admin-edit-form="${id}">
                        <label class="sr-only" for="admin-edit-${id}">Edit admin reply</label>
                        <textarea id="admin-edit-${id}" rows="3" maxlength="1200" required>${escapeHtml(row.body)}</textarea>
                        <div class="admin-reply-form-row">
                            <button type="button" data-admin-edit-cancel="${id}">Cancel</button>
                            <button type="submit" class="approve">Save changes</button>
                        </div>
                    </form>
                </li>`;
                }
                return `
                <li class="admin-response${official ? " is-official" : ""}">
                    <div class="admin-reply-meta">
                        <strong>${escapeHtml(ADMIN_AUTHOR_NAME)}</strong>${adminBadge()}${official ? officialBadge() : ""}
                        ${adminReplyTime(row.created_at, getMetadataText(row, "edited_at") || undefined)}
                    </div>
                    <p>${escapeHtml(row.body)}</p>
                    <div class="admin-response-actions">
                        <button type="button" data-admin-reply-edit="${id}">Edit</button>
                        <button type="button" data-admin-reply-official="${id}">${official ? "Remove official mark" : "Mark as official"}</button>
                        <button class="delete" type="button" data-content-delete="${id}" data-content-label="admin reply">Delete</button>
                    </div>
                </li>`;
            }).join("")}
        </ol>
    `;
}

function adminReplyFormMarkup(target: "thread" | "review", targetId: string): string {
    const id = escapeHtml(targetId);
    return `
        <form class="admin-reply-form" data-admin-reply-form="${id}" data-admin-reply-target="${target}" ${openAdminReplyForms.has(targetId) ? "" : "hidden"}>
            <label class="sr-only" for="admin-reply-${id}">Write an admin reply</label>
            <textarea id="admin-reply-${id}" rows="3" maxlength="1200" placeholder="Write a warm, clear reply as AuratTech Admin..." required></textarea>
            <div class="admin-reply-form-row">
                <label class="admin-official-check"><input type="checkbox" name="official"> Mark as official response</label>
                <button type="button" data-admin-reply-cancel="${id}">Cancel</button>
                <button type="submit" class="approve">Post reply</button>
            </div>
        </form>
    `;
}

function isAnonymousReview(item: PortalContent): boolean {
    return item.type === "safety_review" && item.metadata?.anonymous !== false;
}

function communityCategory(item: PortalContent): CommunityCategory {
    if (item.type === "discussion_reply") return "reply";
    if (item.type === "safety_review") return "safety";
    if (item.type === "community_post") return "community_post";
    const kind = item.metadata?.post_kind;
    if (kind === "qa") return "qa";
    if (kind === "discussion") return "discussion";
    const category = getMetadataText(item, "category").toLowerCase();
    return category.includes("q&a") || category.includes("question") ? "qa" : "discussion";
}

function authorName(item: PortalContent): string {
    // Anonymous safety reviews stay anonymous, even in the admin portal.
    if (isAnonymousReview(item)) return "Anonymous alumna";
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
    // Admin replies and pins are shown under the post they belong to, not as posts.
    const posts = adminItems.filter(item => isCommunityType(item.type) && !isAdminRow(item));
    const threadTitles = new Map(
        adminItems.filter(item => item.type === "discussion_thread").map(item => [item.id, item.title])
    );

    const countsEl = document.getElementById("communityTypeCounts");
    if (countsEl) {
        countsEl.innerHTML = countChip("Total", posts.length) +
            COMMUNITY_CATEGORY_ORDER
                .map(category => [category, posts.filter(item => communityCategory(item) === category).length] as const)
                .filter(([category, count]) => category !== "community_post" || count > 0)
                .map(([category, count]) => countChip(COMMUNITY_CATEGORY_LABELS[category], count))
                .join("");
    }

    const filter = readFilter("communityTypeFilter") || "all";
    const search = readFilter("communitySearch");
    const visible = posts.filter(item => {
        if (filter !== "all" && communityCategory(item) !== filter) return false;
        if (!search) return true;
        return [item.title, item.body, authorName(item), getMetadataText(item, "company_name"), getMetadataText(item, "city")]
            .join(" ").toLowerCase().includes(search);
    });

    if (!posts.length) {
        list.innerHTML = '<div class="feature-item"><p>No discussions, Q&amp;A or safety reviews yet.</p></div>';
        return;
    }
    if (!visible.length) {
        list.innerHTML = '<div class="feature-item"><p>No posts match this type or search.</p></div>';
        return;
    }

    list.innerHTML = visible.map(item => {
        const category = communityCategory(item);
        const threadId = getMetadataText(item, "thread_id");
        let heading = item.title;
        let context = getMetadataText(item, "topic") || getMetadataText(item, "category");
        let label = "post";
        if (category === "reply") {
            heading = "Reply / answer";
            context = `On “${threadTitles.get(threadId) || "a community thread"}”`;
            label = "reply";
        } else if (category === "qa") {
            context = [getMetadataText(item, "topic"), item.metadata?.solved === true ? "Solved" : "Open"].filter(Boolean).join(" · ");
            label = "question";
        } else if (category === "safety") {
            const rating = Number(item.metadata?.rating) || 0;
            heading = getMetadataText(item, "company_name", item.title);
            context = [getMetadataText(item, "role"), getMetadataText(item, "city"), `${rating}/5 stars`].filter(Boolean).join(" · ");
            label = "safety review";
        } else if (category === "community_post") {
            context = getMetadataText(item, "tab_category");
        }
        const id = escapeHtml(item.id);
        const isThread = item.type === "discussion_thread";
        const isReview = item.type === "safety_review";
        const pinned = isThread && pinMarkersFor(item.id).length > 0;
        const hidden = isReview && item.status !== "published";
        const statusChip = isReview
            ? (hidden ? '<span class="feature-status pending">Hidden from members</span>' : "")
            : (item.status !== "published" && item.status !== "approved"
                ? `<span class="feature-status ${escapeHtml(item.status)}">${escapeHtml(PROJECT_STATUS_LABELS[item.status] || item.status)}</span>`
                : "");
        return `
        <article class="feature-item admin-review-item${pinned ? " is-pinned" : ""}">
            <div class="admin-review-main">
                <h3>${escapeHtml(heading)}</h3>
                <p>${escapeHtml(item.body)}</p>
                <span class="feature-meta">${escapeHtml(authorName(item))} · ${escapeHtml(shortDate(item.created_at))}${context ? ` · ${escapeHtml(context)}` : ""}</span>
                ${isThread || isReview ? adminResponsesMarkup(isThread ? "thread_id" : "review_id", item.id) : ""}
                ${isThread || isReview ? adminReplyFormMarkup(isThread ? "thread" : "review", item.id) : ""}
            </div>
            <div class="feature-actions">
                <span class="feature-status admin-review-type">${escapeHtml(COMMUNITY_CATEGORY_LABELS[category])}</span>
                ${pinned ? pinnedBadge() : ""}
                ${statusChip}
                ${isThread || isReview ? `<button type="button" data-admin-reply-toggle="${id}" aria-expanded="${openAdminReplyForms.has(item.id)}">Reply as Admin</button>` : ""}
                ${isThread ? `<button type="button" data-admin-pin="${id}">${pinned ? "Unpin" : "Pin thread"}</button>` : ""}
                ${isReview ? `<button type="button" data-admin-review-visibility="${id}" data-next-status="${hidden ? "published" : "pending"}">${hidden ? "Show to members" : "Hide from members"}</button>` : ""}
                <button class="delete" type="button" data-content-delete="${id}" data-content-label="${label}">Delete</button>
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
        // Anonymous safety reviews are left out so they cannot be traced to a person.
        .filter(item => (item.type === "project" || isCommunityType(item.type)) && !isAnonymousReview(item) && !isAdminRow(item))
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
            ? `${rows.length} active alumn${rows.length === 1 ? "a" : "ae"} with discussions, Q&A, named safety reviews or project submissions.`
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
    memberIds = new Set((data as { id: string }[]).map(row => String(row.id)));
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
        .in("type", ["announcement", "opportunity", "project", ...COMMUNITY_TYPES])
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
    renderOpportunities();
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
        // A missing read permission on content_reports (Postgres 42501) is not
        // actionable here: keep the raw error off the admin screen.
        if (error.code === "42501" || /permission denied/i.test(error.message)) {
            console.warn("Content reports unavailable:", error.message);
            return;
        }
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

// ---- Post Opportunity: 3 fields + work-mode and city pills ----
document.getElementById("opportunityForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) {
        showMessage(authError?.message || "Sign in again to publish an opportunity.");
        return;
    }
    const link = inputValue("opportunityLink");
    if (!safeHttpUrl(link)) {
        showMessage("Enter a valid HTTP or HTTPS application link.");
        return;
    }
    // Only the fields this form controls; an edit keeps everything else on the listing.
    const fields = {
        category: inputValue("opportunityType"),
        work_mode: pillValue("work_mode"),
        city: pillValue("city"),
        link
    };
    const submitButton = document.getElementById("opportunitySubmit") as HTMLButtonElement | null;
    if (submitButton) submitButton.disabled = true;

    if (editingOpportunityId) {
        const existing = adminItems.find(item => item.id === editingOpportunityId);
        const { error } = await supabase
            .from("portal_content")
            .update({
                title: inputValue("opportunityTitle"),
                metadata: { ...(existing?.metadata || {}), ...fields, verified: true }
            })
            .eq("id", editingOpportunityId);
        if (submitButton) submitButton.disabled = false;
        if (error) {
            showMessage(error.message);
            return;
        }
        stopEditingOpportunity(form);
        await loadAdminContent();
        showMessage("Opportunity updated in the Opportunities Hub.");
        return;
    }

    const { error } = await supabase.from("portal_content").insert({
        type: "opportunity",
        created_by: userData.user.id,
        title: inputValue("opportunityTitle"),
        body: "",
        status: "published",
        metadata: { ...fields, organization: "", tags: [], verified: true }
    });
    if (submitButton) submitButton.disabled = false;
    if (error) {
        showMessage(error.message);
        return;
    }
    resetOpportunityForm(form);
    await loadAdminContent();
    showMessage("Opportunity posted to the Opportunities Hub.");
});

let editingOpportunityId = "";

function pillButtons(group: string): HTMLButtonElement[] {
    return Array.from(document.querySelectorAll<HTMLButtonElement>(`#opportunityForm [data-pill-group="${group}"]`));
}

/** The chosen pill, or a value kept from an older listing that matches no pill. */
function pillValue(group: string): string {
    const chosen = pillButtons(group).find(pill => pill.getAttribute("aria-pressed") === "true");
    return chosen?.dataset.value || document.getElementById("opportunityForm")?.dataset[`legacy_${group}`] || "";
}

function setPill(group: string, value: string): void {
    const wanted = value.trim().toLowerCase().replace(/[\s-]/g, "");
    let matched = false;
    pillButtons(group).forEach(pill => {
        const on = Boolean(wanted) && (pill.dataset.value || "").toLowerCase().replace(/[\s-]/g, "") === wanted;
        matched ||= on;
        pill.setAttribute("aria-pressed", String(on));
    });
    const form = document.getElementById("opportunityForm");
    if (!form) return;
    if (value && !matched) form.dataset[`legacy_${group}`] = value;
    else delete form.dataset[`legacy_${group}`];
}

function resetOpportunityForm(form: HTMLFormElement): void {
    form.reset();
    setPill("work_mode", "");
    setPill("city", "");
}

// One pill per group: click to choose, click again to clear.
document.getElementById("opportunityForm")?.addEventListener("click", event => {
    const pill = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-pill-group]");
    if (!pill) return;
    const group = pill.dataset.pillGroup || "";
    const turnOn = pill.getAttribute("aria-pressed") !== "true";
    setPill(group, turnOn ? pill.dataset.value || "" : "");
});

function setFieldValue(id: string, value: string) {
    const element = document.getElementById(id);
    if (element instanceof HTMLSelectElement) {
        // Keep older values that are not in the Type list selectable.
        if (value && ![...element.options].some(option => option.value === value)) element.add(new Option(value, value));
        element.value = value || element.options[0]?.value || "";
    } else if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        element.value = value;
    }
}

function startEditingOpportunity(item: PortalContent) {
    const form = document.getElementById("opportunityForm") as HTMLFormElement | null;
    if (!form) return;
    editingOpportunityId = item.id;
    setFieldValue("opportunityTitle", item.title);
    setFieldValue("opportunityType", getMetadataText(item, "category"));
    setFieldValue("opportunityLink", getMetadataText(item, "link"));
    setPill("work_mode", getMetadataText(item, "work_mode"));
    setPill("city", getMetadataText(item, "city"));
    form.classList.add("is-editing");
    const submitButton = document.getElementById("opportunitySubmit");
    if (submitButton) submitButton.textContent = "Save Changes";
    const cancelButton = document.getElementById("opportunityCancelEdit");
    if (cancelButton) cancelButton.hidden = false;
    showMessage(`Editing “${item.title}”. Save to update it, or cancel.`);
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    document.getElementById("opportunityTitle")?.focus({ preventScroll: true });
}

function stopEditingOpportunity(form: HTMLFormElement) {
    editingOpportunityId = "";
    resetOpportunityForm(form);
    form.classList.remove("is-editing");
    const submitButton = document.getElementById("opportunitySubmit");
    if (submitButton) submitButton.textContent = "Post Opportunity";
    const cancelButton = document.getElementById("opportunityCancelEdit");
    if (cancelButton) cancelButton.hidden = true;
}

document.getElementById("opportunityAdminList")?.addEventListener("click", event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const id = target.closest<HTMLButtonElement>("[data-opportunity-edit]")?.dataset.opportunityEdit;
    const item = id ? adminItems.find(entry => entry.id === id && entry.type === "opportunity") : undefined;
    if (item) startEditingOpportunity(item);
});

document.getElementById("opportunityCancelEdit")?.addEventListener("click", () => {
    const form = document.getElementById("opportunityForm") as HTMLFormElement | null;
    if (form) stopEditingOpportunity(form);
    showMessage("");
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

/* ---------- Admin replies, pins and safety moderation ---------- */

/** Every admin write checks the session role first; RLS enforces it again on the server. */
async function adminUserId(): Promise<string> {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user || data.user.app_metadata?.role !== "admin") {
        showMessage("Only AuratTech admins can do this. Please sign in with an admin account.");
        return "";
    }
    return data.user.id;
}

async function updateRow(id: string, values: Record<string, unknown>, done: string) {
    const { error } = await supabase.from("portal_content").update(values).eq("id", id);
    if (error) {
        showMessage(error.message);
        return;
    }
    await loadAdminContent();
    showMessage(done);
}

document.getElementById("communityAdminList")?.addEventListener("click", async event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>("button");
    if (!button) return;
    const data = button.dataset;

    if (data.adminReplyToggle || data.adminReplyCancel) {
        const id = data.adminReplyToggle || data.adminReplyCancel || "";
        if (data.adminReplyToggle && !openAdminReplyForms.has(id)) openAdminReplyForms.add(id);
        else openAdminReplyForms.delete(id);
        renderCommunity();
        document.querySelector<HTMLTextAreaElement>(`[data-admin-reply-form="${CSS.escape(id)}"] textarea`)?.focus();
        return;
    }
    if (data.adminReplyEdit || data.adminEditCancel) {
        editingAdminReplyId = data.adminReplyEdit || "";
        renderCommunity();
        if (editingAdminReplyId) document.querySelector<HTMLTextAreaElement>(`[data-admin-edit-form="${CSS.escape(editingAdminReplyId)}"] textarea`)?.focus();
        return;
    }
    if (!(data.adminReplyOfficial || data.adminPin || data.adminReviewVisibility)) return;
    const userId = await adminUserId();
    if (!userId) return;
    button.disabled = true;

    if (data.adminReplyOfficial) {
        const row = adminItems.find(item => item.id === data.adminReplyOfficial);
        if (!row) {
            button.disabled = false;
            return;
        }
        const official = !isOfficial(row);
        await updateRow(row.id, { metadata: { ...row.metadata, official } },
            official ? "Reply marked as the official response." : "Official mark removed.");
        return;
    }

    if (data.adminPin) {
        const threadId = data.adminPin;
        const markers = pinMarkersFor(threadId);
        if (markers.length) {
            const { error } = await supabase.from("portal_content").delete().in("id", markers.map(item => item.id));
            if (error) {
                button.disabled = false;
                showMessage(error.message);
                return;
            }
            await loadAdminContent();
            showMessage("Thread unpinned.");
            return;
        }
        const { error } = await supabase.from("portal_content").insert({
            type: "discussion_reply",
            created_by: userId,
            title: "Pinned thread",
            body: "",
            status: "published",
            metadata: { thread_id: threadId, is_admin: true, admin_pin: true, author_name: ADMIN_AUTHOR_NAME }
        });
        if (error) {
            button.disabled = false;
            showMessage(error.message);
            return;
        }
        await loadAdminContent();
        showMessage("Thread pinned to the top for members.");
        return;
    }

    if (data.adminReviewVisibility) {
        const status = data.nextStatus === "published" ? "published" : "pending";
        await updateRow(data.adminReviewVisibility, { status },
            status === "published" ? "Safety review is visible to members again." : "Safety review hidden from members.");
    }
});

document.getElementById("communityAdminList")?.addEventListener("submit", async event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    event.preventDefault();
    const text = form.querySelector("textarea")?.value.trim() || "";
    if (!text) return;
    const userId = await adminUserId();
    if (!userId) return;
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (submit) submit.disabled = true;

    const editId = form.dataset.adminEditForm;
    if (editId) {
        const row = adminItems.find(item => item.id === editId);
        if (!row) {
            if (submit) submit.disabled = false;
            return;
        }
        editingAdminReplyId = "";
        await updateRow(editId, { body: text, metadata: { ...row.metadata, edited_at: new Date().toISOString() } }, "Admin reply updated.");
        return;
    }

    const targetId = form.dataset.adminReplyForm;
    if (!targetId) return;
    const targetKey = form.dataset.adminReplyTarget === "review" ? "review_id" : "thread_id";
    const official = form.querySelector<HTMLInputElement>('input[name="official"]')?.checked === true;
    const { error } = await supabase.from("portal_content").insert({
        type: "discussion_reply",
        created_by: userId,
        title: "Admin reply",
        body: text,
        status: "published",
        metadata: { [targetKey]: targetId, is_admin: true, official, author_name: ADMIN_AUTHOR_NAME }
    });
    if (error) {
        if (submit) submit.disabled = false;
        showMessage(error.message);
        return;
    }
    openAdminReplyForms.delete(targetId);
    await loadAdminContent();
    showMessage(official ? "Official admin reply posted." : "Admin reply posted.");
});

void loadAdminContent();
void loadPendingReports();
