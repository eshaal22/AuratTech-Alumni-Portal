import { supabase } from "../lib/supabaseClient";
import { routeGuard } from "../lib/routeGuard";
import { escapeHtml, formatDate, hydratePortalHeader, PortalContent } from "../lib/portalData";
import { reportContent } from "../lib/contentReports";
import {
    isSampleId,
    SAMPLE_SAFETY_REVIEWS,
    SAMPLE_THREADS,
    shouldShowSamples
} from "../lib/sampleContent";
import { createSkillTagInput, toSkillList } from "../components/skillTagInput";
import {
    ADMIN_AUTHOR_NAME,
    adminBadge,
    adminReplyTime,
    isAdminFlagged,
    isOfficial,
    isPinMarker,
    officialBadge,
    pinnedBadge,
    verifiedAdminIds
} from "../lib/adminReplies";
import { showToast, skeletonCards } from "../utils/feedback";
import { GalleryProject, loadGalleryProjects, projectCardMarkup, projectTech } from "../components/projectGallery";

void routeGuard;

/* =========================================================
   Types & state
   ========================================================= */

type HubTab = "discussions" | "qa" | "safety" | "projects";
type ThreadKind = "qa" | "discussion";

type Reply = {
    id: string;
    author: string;
    text: string;
    createdAt: string;
    /** Reply to a sample post: kept in this browser only, never sent to Supabase. */
    local?: boolean;
    /** Written by a verified AuratTech admin. */
    isAdmin?: boolean;
    /** Marked by an admin as the official response. */
    official?: boolean;
    editedAt?: string;
};

type Thread = {
    id: string;
    createdBy: string;
    kind: ThreadKind;
    title: string;
    body: string;
    author: string;
    role: string;
    topic: string;
    solved: boolean;
    replies: Reply[];
    likes: number;
    likedByMe: boolean;
    createdAt: string;
    metadata: Record<string, unknown>;
    isSample: boolean;
    /** Pinned to the top by an admin. */
    pinned?: boolean;
};

type SafetyReview = {
    id: string;
    company: string;
    role: string;
    city: string;
    workMode: string;
    rating: number;
    tags: string[];
    body: string;
    author: string;
    createdAt: string;
    isSample: boolean;
    /** Replies from AuratTech admins. */
    responses?: Reply[];
};

const TABS: HubTab[] = ["discussions", "qa", "safety", "projects"];
const TOPICS = ["Career", "Tech", "Campus", "Data & AI", "Fellowship", "Community"];
const WARNING_TAG = /warning|unsafe|night|no transport|unclear|harass|late|unpaid|toxic/i;
const SHIELD_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#E9B84C" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>';

const TAB_COPY: Record<HubTab, {
    kicker: string;
    title: string;
    text: string;
    action: string;
    searchLabel: string;
    searchPlaceholder: string;
    filterLabel: string;
    emptyTitle: string;
    emptyText: string;
}> = {
    discussions: {
        kicker: "DISCUSSIONS",
        title: "Conversations, experiences & updates",
        text: "Share a win, swap experiences, or start a conversation with fellow alumnae.",
        action: "+ Start a Discussion",
        searchLabel: "Search discussions",
        searchPlaceholder: "Search titles, people or topics...",
        filterLabel: "Topic",
        emptyTitle: "No discussions found",
        emptyText: "Try another topic or start the first conversation."
    },
    qa: {
        kicker: "PEER Q&A",
        title: "Ask for help, answer a peer",
        text: "Questions only. Mark your question as solved once you get the answer you needed.",
        action: "+ Ask a Question",
        searchLabel: "Search questions",
        searchPlaceholder: "Search questions or answers...",
        filterLabel: "Status",
        emptyTitle: "No questions found",
        emptyText: "Try another status filter or ask the first question."
    },
    safety: {
        kicker: "COMPANY SAFETY · WORKPLACE PULSE",
        title: "Safe workplaces, shared honestly",
        text: "Anonymous reviews of workplace safety, culture and hours from fellow alumnae.",
        action: "+ Add Safety Review",
        searchLabel: "Search companies",
        searchPlaceholder: "Search company, city, role or tags...",
        filterLabel: "Minimum rating",
        emptyTitle: "No safety reviews found",
        emptyText: "Try a lower rating filter or add the first review."
    },
    projects: {
        kicker: "PROJECT SHOWCASE",
        title: "See what alumnae are building",
        text: "Approved projects from across the network. Share yours and it appears here once an admin approves it.",
        action: "+ Share a Project",
        searchLabel: "Search projects",
        searchPlaceholder: "Search title, author or tech...",
        filterLabel: "Tech",
        emptyTitle: "No projects found",
        emptyText: "Try another tech filter, or share the first project."
    }
};

const SORT_OPTIONS: Record<HubTab, [string, string][]> = {
    discussions: [["newest", "Most recent"], ["replies", "Most replies"], ["likes", "Most liked"]],
    qa: [["newest", "Most recent"], ["unanswered", "Unanswered first"], ["answers", "Most answers"]],
    safety: [["newest", "Most recent"], ["highest", "Highest rated"], ["lowest", "Lowest rated"]],
    projects: [["newest", "Most recent"], ["az", "Title A–Z"]]
};

let activeTab: HubTab = "discussions";
let currentUserId = "";
let currentUserName = "Alumni Member";
let threads: Thread[] = [];
let reviews: SafetyReview[] = [];
let loadError = "";
/** Thread ids whose inline reply box is open, so it stays open across re-renders. */
const openReplies = new Set<string>();

const SAMPLE_REPLY_KEY = "aurattech-sample-replies";

function readSampleReplies(): Record<string, Reply[]> {
    try {
        const parsed = JSON.parse(sessionStorage.getItem(SAMPLE_REPLY_KEY) || "{}");
        return parsed && typeof parsed === "object" ? parsed as Record<string, Reply[]> : {};
    } catch {
        return {};
    }
}

function saveSampleReply(threadId: string, reply: Reply) {
    const all = readSampleReplies();
    all[threadId] = [...(all[threadId] || []), reply];
    try {
        sessionStorage.setItem(SAMPLE_REPLY_KEY, JSON.stringify(all));
    } catch {
        /* Storage full or blocked: the reply still shows until the page reloads. */
    }
}

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
const threadPanel = byId("hubPanelThreads");
const safetyPanel = byId("hubPanelSafety");
const projectsPanel = byId("hubPanelProjects");
let projects: GalleryProject[] = [];
let projectsState: "idle" | "loading" | "ready" = "idle";
let projectsError = "";

/** Projects load the first time the Projects tab opens. */
async function ensureProjects() {
    if (projectsState !== "idle") return;
    projectsState = "loading";
    if (projectsPanel) projectsPanel.innerHTML = skeletonCards(3, "is-project");
    const result = await loadGalleryProjects();
    projects = result.projects;
    projectsError = result.error;
    projectsState = "ready";
    setText("hubCountProjects", String(projects.length));
    if (activeTab === "projects") {
        fillProjectFilter();
        renderActive();
    }
}

function fillProjectFilter() {
    const counts = new Map<string, number>();
    projects.forEach(project => projectTech(project).forEach(tag => counts.set(tag, (counts.get(tag) || 0) + 1)));
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([tag]) => [tag, tag] as [string, string]);
    fillSelect(filterSelect, [["all", "All tech"], ...top]);
}
const emptyState = byId("hubEmptyState");
const searchInput = byId<HTMLInputElement>("hubSearch");
const filterSelect = byId<HTMLSelectElement>("hubFilter");
const sortSelect = byId<HTMLSelectElement>("hubSort");

function setText(id: string, text: string) {
    const element = byId(id);
    if (element) element.textContent = text;
}

function flash(text: string, tone: "success" | "error" = "success") {
    setText("hubMessage", text);
    showToast(text, tone);
    if (text) window.setTimeout(() => setText("hubMessage", ""), 5000);
}

function metaText(item: PortalContent, key: string, fallback = ""): string {
    const value = item.metadata?.[key];
    return typeof value === "string" && value.trim() ? value : fallback;
}

function initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "AT";
}

function threadKind(item: PortalContent): ThreadKind {
    const kind = item.metadata?.post_kind;
    if (kind === "qa" || kind === "discussion") return kind;
    const category = metaText(item, "category").toLowerCase();
    return category.includes("q&a") || category.includes("question") ? "qa" : "discussion";
}

function threadTopic(item: PortalContent): string {
    const topic = metaText(item, "topic");
    if (topic) return topic;
    const category = metaText(item, "category");
    // Older posts stored the type ("Peer Q&A" / "Discussion") as the category.
    return category && !/q&a|question|^discussion$/i.test(category) ? category : "Community";
}

function stars(rating: number): string {
    const value = Math.max(0, Math.min(5, Math.round(rating)));
    return `<span class="star-display" role="img" aria-label="${value} out of 5 stars">${"★".repeat(value)}<span class="star-empty">${"★".repeat(5 - value)}</span></span>`;
}

/* =========================================================
   Data loading
   ========================================================= */

async function loadUser() {
    void hydratePortalHeader();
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
        "Alumni Member";
}

let firstLoad = true;

async function loadCommunity() {
    if (firstLoad) {
        firstLoad = false;
        if (threadPanel) threadPanel.innerHTML = skeletonCards(3, "is-thread");
        if (safetyPanel) safetyPanel.innerHTML = skeletonCards(3, "is-review");
    }
    const columns = "id, type, created_by, title, body, status, metadata, created_at";
    const [threadResult, replyResult, safetyResult] = await Promise.all([
        supabase.from("portal_content").select(columns)
            .eq("type", "discussion_thread").eq("status", "published")
            .order("created_at", { ascending: false }),
        supabase.from("portal_content").select(columns)
            .eq("type", "discussion_reply")
            .order("created_at", { ascending: true }),
        supabase.from("portal_content").select(columns)
            .eq("type", "safety_review").eq("status", "published")
            .order("created_at", { ascending: false })
    ]);
    const firstError = threadResult.error || replyResult.error || safetyResult.error;
    loadError = firstError?.message || "";

    const rows = (threadResult.data || []) as PortalContent[];
    const replyRows = (replyResult.data || []) as PortalContent[];
    const threadIds = rows.map(row => row.id);

    let likeCounts = new Map<string, number>();
    let likedIds = new Set<string>();
    if (threadIds.length) {
        const [allReactions, ownReactions] = await Promise.all([
            supabase.from("portal_reactions").select("content_id").in("content_id", threadIds),
            currentUserId
                ? supabase.from("portal_reactions").select("content_id").eq("user_id", currentUserId).in("content_id", threadIds)
                : Promise.resolve({ data: [], error: null })
        ]);
        likeCounts = ((allReactions.data || []) as { content_id: string }[]).reduce((map, row) => {
            map.set(row.content_id, (map.get(row.content_id) || 0) + 1);
            return map;
        }, new Map<string, number>());
        likedIds = new Set(((ownReactions.data || []) as { content_id: string }[]).map(row => row.content_id));
    }

    // Admin flags are only honoured for authors verified as admins.
    const adminIds = await verifiedAdminIds(replyRows);
    const pinnedThreads = new Set<string>();
    const responsesByReview = new Map<string, Reply[]>();
    const repliesByThread = new Map<string, Reply[]>();
    replyRows.forEach(reply => {
        const isAdmin = isAdminFlagged(reply) && adminIds.has(reply.created_by);
        const threadId = metaText(reply, "thread_id");
        const reviewId = metaText(reply, "review_id");
        if (isPinMarker(reply)) {
            if (isAdmin && threadId) pinnedThreads.add(threadId);
            return;
        }
        const entry: Reply = {
            id: reply.id,
            author: isAdmin ? ADMIN_AUTHOR_NAME : metaText(reply, "author_name", "Alumni member"),
            text: reply.body,
            createdAt: reply.created_at,
            isAdmin,
            official: isAdmin && isOfficial(reply),
            editedAt: isAdmin ? metaText(reply, "edited_at") || undefined : undefined
        };
        if (reviewId) {
            // Only admins respond to safety reviews.
            if (!isAdmin) return;
            responsesByReview.set(reviewId, [...(responsesByReview.get(reviewId) || []), entry]);
            return;
        }
        if (!threadId) return;
        repliesByThread.set(threadId, [...(repliesByThread.get(threadId) || []), entry]);
    });

    threads = rows.map(row => ({
        id: row.id,
        createdBy: row.created_by,
        kind: threadKind(row),
        title: row.title,
        body: row.body,
        author: metaText(row, "author_name", "Alumni member"),
        role: metaText(row, "role", "Alumni Member"),
        topic: threadTopic(row),
        solved: row.metadata?.solved === true,
        replies: repliesByThread.get(row.id) || [],
        likes: likeCounts.get(row.id) || 0,
        likedByMe: likedIds.has(row.id),
        createdAt: row.created_at,
        metadata: row.metadata || {},
        isSample: false,
        pinned: pinnedThreads.has(row.id)
    }));

    reviews = ((safetyResult.data || []) as PortalContent[]).map(row => {
        const rating = Number(row.metadata?.rating);
        return {
            id: row.id,
            company: metaText(row, "company_name", "Workplace"),
            role: metaText(row, "role"),
            city: metaText(row, "city"),
            workMode: metaText(row, "work_mode"),
            rating: Number.isFinite(rating) ? rating : 0,
            tags: toSkillList(row.metadata?.tags),
            body: row.body,
            author: row.metadata?.anonymous === false ? metaText(row, "author_name", "Alumni member") : "Anonymous alumna",
            createdAt: row.created_at,
            isSample: false,
            responses: responsesByReview.get(row.id) || []
        };
    });

    renderAll();
}

/* ---------- Samples (labeled, browser-only) ---------- */

const sampleThreadCache = new Map<ThreadKind, Thread[]>();

function sampleThreadsFor(kind: ThreadKind): Thread[] {
    // Cached so replies added in this session stay attached to the same objects.
    const cached = sampleThreadCache.get(kind);
    if (cached) return cached;
    const localReplies = readSampleReplies();
    const built = SAMPLE_THREADS
        .filter(sample => (sample.category === "Peer Q&A" ? "qa" : "discussion") === kind)
        .map(sample => ({
            id: sample.id,
            createdBy: "",
            kind,
            title: sample.title,
            body: sample.body,
            author: sample.author,
            role: sample.role,
            topic: sample.topic,
            solved: Boolean(sample.solved),
            replies: [
                ...sample.replies.map(reply => ({ ...reply, createdAt: sample.created_at })),
                ...(localReplies[sample.id] || [])
            ],
            likes: sample.likes,
            likedByMe: false,
            createdAt: sample.created_at,
            metadata: {},
            isSample: true
        }));
    sampleThreadCache.set(kind, built);
    return built;
}

function findThread(id: string): Thread | undefined {
    return threads.find(thread => thread.id === id) ||
        sampleThreadsFor("qa").find(thread => thread.id === id) ||
        sampleThreadsFor("discussion").find(thread => thread.id === id);
}

function threadsFor(kind: ThreadKind): Thread[] {
    const real = threads.filter(thread => thread.kind === kind);
    return !loadError && shouldShowSamples(real.length) ? [...real, ...sampleThreadsFor(kind)] : real;
}

function allReviews(): SafetyReview[] {
    if (loadError || !shouldShowSamples(reviews.length)) return reviews;
    return [...reviews, ...SAMPLE_SAFETY_REVIEWS.map(sample => ({
        id: sample.id,
        company: sample.company_name,
        role: sample.role,
        city: sample.city,
        workMode: sample.work_mode,
        rating: sample.rating,
        tags: sample.tags,
        body: sample.body,
        author: "Sample review",
        createdAt: sample.created_at,
        isSample: true
    }))];
}

/* =========================================================
   Rendering
   ========================================================= */

function sampleTag(isSample: boolean): string {
    return isSample ? '<span class="sample-tag">Sample</span>' : "";
}

function countLabel(count: number, singular: string, plural: string): string {
    return `${count} ${count === 1 ? singular : plural}`;
}

function replyTime(value: string): string {
    return formatDate(value, { dateStyle: "medium", timeStyle: "short" });
}

function replyListMarkup(replies: Reply[], label: string): string {
    // Official admin responses come first; everything else stays in time order.
    const ordered = [...replies].sort((a, b) => Number(Boolean(b.official)) - Number(Boolean(a.official)));
    return `
        <ol class="hub-reply-list" aria-label="${escapeHtml(label)}">
            ${ordered.map(reply => `
                <li class="hub-reply${reply.local ? " is-local" : ""}${reply.isAdmin ? " is-admin" : ""}${reply.official ? " is-official" : ""}">
                    <span class="hub-reply-avatar" aria-hidden="true">${escapeHtml(initials(reply.author))}</span>
                    <div class="hub-reply-content">
                        <div class="hub-reply-meta">
                            <strong>${escapeHtml(reply.author)}</strong>
                            ${reply.isAdmin ? adminBadge() : ""}
                            ${reply.official ? officialBadge() : ""}
                            ${reply.isAdmin
                                ? adminReplyTime(reply.createdAt, reply.editedAt)
                                : `<time datetime="${escapeHtml(reply.createdAt)}">${escapeHtml(replyTime(reply.createdAt))}</time>`}
                            ${reply.local ? '<span class="hub-reply-local">Only visible to you</span>' : ""}
                        </div>
                        <p>${escapeHtml(reply.text)}</p>
                    </div>
                </li>
            `).join("")}
        </ol>
    `;
}

function repliesMarkup(thread: Thread, emptyText: string, label: string): string {
    if (!thread.replies.length) {
        return emptyText ? `<p class="hub-no-replies">${escapeHtml(emptyText)}</p>` : "";
    }
    return replyListMarkup(thread.replies, label);
}

function replyForm(thread: Thread, placeholder: string, submitLabel: string): string {
    const id = escapeHtml(thread.id);
    const inputId = `reply-input-${id}`;
    return `
        <form class="reply-form hub-reply-form" data-reply-form="${id}" ${openReplies.has(thread.id) ? "" : "hidden"}>
            <label class="sr-only" for="${inputId}">${escapeHtml(placeholder)}</label>
            <textarea id="${inputId}" class="reply-input" rows="2" maxlength="600" placeholder="${escapeHtml(placeholder)}" required></textarea>
            <div class="hub-reply-form-row">
                <span class="hub-reply-hint">${thread.isSample
                    ? "Sample post: your reply stays in this browser only."
                    : "Press Ctrl + Enter to post."}</span>
                <button type="button" class="hub-btn subtle" data-cancel-reply="${id}">Cancel</button>
                <button type="submit" class="hub-btn primary">${escapeHtml(submitLabel)}</button>
            </div>
        </form>
    `;
}

function replyToggle(thread: Thread, label: string, primary: boolean): string {
    const open = openReplies.has(thread.id);
    return `<button type="button" class="hub-btn${primary ? " primary" : ""}" data-toggle-reply="${escapeHtml(thread.id)}" aria-expanded="${open}">${escapeHtml(label)}</button>`;
}

function qaCard(thread: Thread): string {
    const id = escapeHtml(thread.id);
    const answers = thread.replies.length;
    const isOwner = !thread.isSample && Boolean(currentUserId) && thread.createdBy === currentUserId;
    return `
        <article class="thread-card hub-card qa-card${thread.solved ? " is-solved" : ""}${thread.isSample ? " is-sample" : ""}" data-thread-id="${id}">
            <div class="thread-body">
                <div class="thread-header">
                    <div class="thread-author"><div class="thread-avatar">${escapeHtml(initials(thread.author))}</div><div><strong>${escapeHtml(thread.author)}</strong><span>${escapeHtml(thread.role)} · ${escapeHtml(formatDate(thread.createdAt, { dateStyle: "medium" }))}</span></div></div>
                    <div class="thread-tags">${sampleTag(thread.isSample)}${thread.pinned ? pinnedBadge() : ""}<span class="qa-status ${thread.solved ? "solved" : "open"}">${thread.solved ? "✓ Solved" : "● Open"}</span></div>
                </div>
                <h3><span class="qa-mark" aria-hidden="true">Q</span>${escapeHtml(thread.title)}</h3>
                <p>${escapeHtml(thread.body)}</p>
                <div class="hub-meta-row">
                    <span class="topic-tag">${escapeHtml(thread.topic)}</span>
                    <span class="answer-pill" data-count-pill>${countLabel(answers, "answer", "answers")}</span>
                </div>
                <div class="replies-box qa-answers">${repliesMarkup(thread, "No answers yet. Be the first to help!", "Answers")}</div>
                <div class="hub-card-actions">
                    ${replyToggle(thread, "Answer Question", true)}
                    ${isOwner
                        ? `<button type="button" class="hub-btn" data-toggle-solved="${id}">${thread.solved ? "Reopen Question" : "Mark as Solved"}</button>`
                        : ""}
                    ${thread.isSample ? "" : `<button type="button" class="hub-btn subtle" data-report="${id}">Report</button>`}
                </div>
                ${replyForm(thread, "Write a helpful answer...", "Post Answer")}
            </div>
        </article>
    `;
}

function discussionCard(thread: Thread): string {
    const id = escapeHtml(thread.id);
    const replies = thread.replies.length;
    const likeButton = thread.isSample
        ? `<span class="hub-btn static">♡ ${thread.likes} likes</span>`
        : `<button type="button" class="hub-btn${thread.likedByMe ? " liked" : ""}" data-like="${id}" aria-pressed="${thread.likedByMe}">${thread.likedByMe ? "♥" : "♡"} Like · ${thread.likes}</button>`;
    return `
        <article class="thread-card hub-card discussion-card${thread.isSample ? " is-sample" : ""}" data-thread-id="${id}">
            <div class="card-ajrak-accent" aria-hidden="true"></div>
            <div class="thread-body">
                <div class="thread-header">
                    <div class="thread-author"><div class="thread-avatar">${escapeHtml(initials(thread.author))}</div><div><strong>${escapeHtml(thread.author)}</strong><span>${escapeHtml(thread.role)} · ${escapeHtml(formatDate(thread.createdAt, { dateStyle: "medium" }))}</span></div></div>
                    <div class="thread-tags">${sampleTag(thread.isSample)}${thread.pinned ? pinnedBadge() : ""}<span class="topic-tag">${escapeHtml(thread.topic)}</span></div>
                </div>
                <h3>${escapeHtml(thread.title)}</h3>
                <p>${escapeHtml(thread.body)}</p>
                <div class="hub-meta-row">
                    <span class="answer-pill reply-pill" data-count-pill>${countLabel(replies, "reply", "replies")}</span>
                </div>
                ${replies ? `<div class="replies-box conversation">${repliesMarkup(thread, "", "Replies")}</div>` : ""}
                <div class="hub-card-actions conversation-bar">
                    ${likeButton}
                    ${replyToggle(thread, "💬 Reply", false)}
                    ${thread.isSample ? "" : `<button type="button" class="hub-btn subtle" data-report="${id}">Report</button>`}
                </div>
                ${replyForm(thread, "Write a reply...", "Reply")}
            </div>
        </article>
    `;
}

function safetyCard(review: SafetyReview): string {
    const id = escapeHtml(review.id);
    const meta = [review.role, review.city, review.workMode].filter(Boolean).map(escapeHtml).join(" · ");
    const tone = review.rating >= 4 ? "good" : review.rating >= 3 ? "mixed" : "caution";
    return `
        <article class="hub-card safety-review-card tone-${tone}${review.isSample ? " is-sample" : ""}" data-review-id="${id}">
            <div class="safety-review-head">
                <div class="safety-company-icon" aria-hidden="true">${SHIELD_ICON}</div>
                <div class="safety-company">
                    <h3>${escapeHtml(review.company)}</h3>
                    ${meta ? `<span>${meta}</span>` : ""}
                </div>
                ${sampleTag(review.isSample)}
            </div>
            <div class="safety-rating-row">${stars(review.rating)}<span class="safety-rating-value">${review.rating}/5</span></div>
            ${review.tags.length ? `<ul class="safety-tag-list" aria-label="Workplace tags">${review.tags.map(tag => `<li class="${WARNING_TAG.test(tag) ? "warn" : "ok"}">${WARNING_TAG.test(tag) ? "⚠ " : ""}${escapeHtml(tag)}</li>`).join("")}</ul>` : ""}
            <p class="safety-review-body">${escapeHtml(review.body)}</p>
            ${review.responses?.length ? `<div class="replies-box safety-responses">${replyListMarkup(review.responses, "Responses from AuratTech")}</div>` : ""}
            <div class="hub-card-actions safety-actions">
                <span class="safety-author">${escapeHtml(review.author)} · ${escapeHtml(formatDate(review.createdAt, { dateStyle: "medium" }))}</span>
                ${review.isSample ? "" : `<button type="button" class="hub-btn subtle" data-report="${id}">Report</button>`}
            </div>
        </article>
    `;
}

function sortThreads(list: Thread[], sort: string): Thread[] {
    return [...list].sort((a, b) => {
        if (a.isSample !== b.isSample) return a.isSample ? 1 : -1;
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        if (sort === "replies" || sort === "answers") return b.replies.length - a.replies.length;
        if (sort === "likes") return b.likes - a.likes;
        if (sort === "unanswered") {
            const aScore = (a.solved ? 2 : 0) + (a.replies.length ? 1 : 0);
            const bScore = (b.solved ? 2 : 0) + (b.replies.length ? 1 : 0);
            if (aScore !== bScore) return aScore - bScore;
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
}

function renderAll() {
    const discussionCount = threadsFor("discussion").length;
    const qaCount = threadsFor("qa").length;
    const safetyCount = allReviews().length;
    setText("hubCountDiscussions", String(discussionCount));
    setText("hubCountQa", String(qaCount));
    setText("hubCountSafety", String(safetyCount));
    renderActive();
}

function renderActive() {
    renderFilterPills();
    const query = (searchInput?.value || "").trim().toLowerCase();
    const filter = filterSelect?.value || "all";
    const sort = sortSelect?.value || "newest";
    let shown = 0;
    let total = 0;
    let samples = 0;

    if (activeTab === "projects") {
        const visible = projects
            .filter(project => filter === "all" || projectTech(project).includes(filter))
            .filter(project => !query || [project.title, project.body, String(project.metadata?.author_name || ""), ...projectTech(project)].join(" ").toLowerCase().includes(query))
            .sort((a, b) => sort === "az" ? a.title.localeCompare(b.title) : new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        if (projectsPanel && projectsState === "ready") projectsPanel.innerHTML = visible.map(project => projectCardMarkup(project)).join("");
        shown = projectsState === "ready" ? visible.length : 1;
        total = projects.length;
        samples = projects.filter(project => isSampleId(project.id)).length;
    } else if (activeTab === "safety") {
        const source = allReviews();
        const minRating = filter === "all" ? 0 : Number(filter);
        const visible = source
            .filter(review => review.rating >= minRating)
            .filter(review => !query || [review.company, review.role, review.city, review.workMode, review.body, ...review.tags]
                .join(" ").toLowerCase().includes(query))
            .sort((a, b) => {
                if (a.isSample !== b.isSample) return a.isSample ? 1 : -1;
                if (sort === "highest") return b.rating - a.rating;
                if (sort === "lowest") return a.rating - b.rating;
                return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
            });
        if (safetyPanel) safetyPanel.innerHTML = visible.map(safetyCard).join("");
        shown = visible.length;
        total = source.length;
        samples = source.filter(review => review.isSample).length;
    } else {
        const kind: ThreadKind = activeTab === "qa" ? "qa" : "discussion";
        const source = threadsFor(kind);
        const visible = sortThreads(source.filter(thread => {
            if (activeTab === "qa") {
                if (filter === "open" && thread.solved) return false;
                if (filter === "solved" && !thread.solved) return false;
            } else if (filter !== "all" && thread.topic !== filter) {
                return false;
            }
            if (!query) return true;
            return [thread.title, thread.body, thread.author, thread.topic, ...thread.replies.map(reply => `${reply.author} ${reply.text}`)]
                .join(" ").toLowerCase().includes(query);
        }), sort);
        if (threadPanel) threadPanel.innerHTML = visible.map(kind === "qa" ? qaCard : discussionCard).join("");
        shown = visible.length;
        total = source.length;
        samples = source.filter(thread => thread.isSample).length;
    }

    if (threadPanel) threadPanel.hidden = activeTab === "safety" || activeTab === "projects";
    if (safetyPanel) safetyPanel.hidden = activeTab !== "safety";
    if (projectsPanel) projectsPanel.hidden = activeTab !== "projects";
    if (emptyState) emptyState.hidden = shown > 0;

    const noun = activeTab === "projects" ? "projects" : activeTab === "safety" ? "safety reviews" : activeTab === "qa" ? "questions" : "discussions";
    if (activeTab === "projects" && projectsState !== "ready") {
        setText("hubSummary", "Loading projects…");
        return;
    }
    setText("hubSummary", activeTab === "projects" && projectsError ? projectsError : loadError
        ? loadError
        : `Showing ${shown} of ${total} ${noun}${samples ? ` (including ${samples} sample${samples === 1 ? "" : "s"})` : ""}`);
}

/** Quick filter pills that mirror the topic / rating dropdown. */
function renderFilterPills() {
    const container = document.getElementById("hubFilterPills");
    if (!container || !filterSelect) return;
    const current = filterSelect.value || "all";
    container.innerHTML = Array.from(filterSelect.options).map(option => `
        <button type="button" class="filter-pill${option.value === current ? " is-active" : ""}" data-filter-pill="${escapeHtml(option.value)}" aria-pressed="${option.value === current}">${escapeHtml(option.textContent || option.value)}</button>
    `).join("");
}

document.getElementById("hubFilterPills")?.addEventListener("click", event => {
    const target = event.target;
    if (!(target instanceof Element) || !filterSelect) return;
    const pill = target.closest<HTMLButtonElement>("[data-filter-pill]");
    if (!pill) return;
    filterSelect.value = pill.dataset.filterPill || "all";
    renderActive();
});

function fillSelect(select: HTMLSelectElement | null, options: [string, string][]) {
    if (!select) return;
    select.innerHTML = options.map(([value, label]) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`).join("");
}

function selectTab(tab: HubTab, focus = false) {
    activeTab = tab;
    const copy = TAB_COPY[tab];
    document.querySelectorAll<HTMLButtonElement>("[data-community-tab]").forEach(button => {
        const selected = button.dataset.communityTab === tab;
        button.classList.toggle("active", selected);
        button.setAttribute("aria-selected", String(selected));
        button.tabIndex = selected ? 0 : -1;
        if (selected && focus) button.focus();
    });
    const panel = tab === "safety" ? safetyPanel : tab === "projects" ? projectsPanel : threadPanel;
    panel?.setAttribute("aria-labelledby", tab === "safety" ? "hubTabSafety" : tab === "projects" ? "hubTabProjects" : tab === "qa" ? "hubTabQa" : "hubTabDiscussions");
    document.body.dataset.communityTab = tab;

    setText("hubIntroKicker", copy.kicker);
    setText("hubIntroTitle", copy.title);
    setText("hubIntroText", copy.text);
    setText("hubPrimaryAction", copy.action);
    setText("hubSearchLabel", copy.searchLabel);
    setText("hubFilterLabel", copy.filterLabel);
    setText("hubEmptyTitle", copy.emptyTitle);
    setText("hubEmptyText", copy.emptyText);
    if (searchInput) {
        searchInput.placeholder = copy.searchPlaceholder;
        searchInput.value = "";
    }
    if (tab === "projects") fillProjectFilter();
    else fillSelect(filterSelect, tab === "safety"
        ? [["all", "Any rating"], ["4", "4★ and above"], ["3", "3★ and above"], ["2", "2★ and above"]]
        : tab === "qa"
            ? [["all", "All questions"], ["open", "Open"], ["solved", "Solved"]]
            : [["all", "All topics"], ...TOPICS.map(topic => [topic, topic] as [string, string])]);
    fillSelect(sortSelect, SORT_OPTIONS[tab]);

    if (window.location.hash.slice(1) !== tab) history.replaceState(null, "", `#${tab}`);
    renderActive();
    if (tab === "projects") void ensureProjects();
}

/* =========================================================
   Interactions
   ========================================================= */

document.querySelectorAll<HTMLButtonElement>("[data-community-tab]").forEach(button => {
    button.addEventListener("click", () => selectTab(button.dataset.communityTab as HubTab));
    button.addEventListener("keydown", event => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        const index = TABS.indexOf(activeTab);
        const next = TABS[(index + (event.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
        selectTab(next, true);
    });
});

searchInput?.addEventListener("input", renderActive);
filterSelect?.addEventListener("change", renderActive);
sortSelect?.addEventListener("change", renderActive);

window.addEventListener("hashchange", () => {
    const tab = window.location.hash.slice(1) as HubTab;
    if (TABS.includes(tab) && tab !== activeTab) selectTab(tab);
});

/* ---------- Dialog helpers ---------- */

let lastTrigger: HTMLElement | null = null;

function openDialog(id: string) {
    const dialog = byId<HTMLDialogElement>(id);
    if (!dialog) return;
    lastTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("input:not([type=hidden]), textarea, select")?.focus();
}

document.querySelectorAll<HTMLDialogElement>("dialog.project-modal").forEach(dialog => {
    dialog.addEventListener("close", () => {
        lastTrigger?.focus();
        lastTrigger = null;
    });
    dialog.addEventListener("click", event => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const inside = event.clientX >= rect.left && event.clientX <= rect.right &&
            event.clientY >= rect.top && event.clientY <= rect.bottom;
        if (!inside) dialog.close();
    });
});

document.querySelectorAll<HTMLButtonElement>("[data-close-dialog]").forEach(button => {
    button.addEventListener("click", () => byId<HTMLDialogElement>(button.dataset.closeDialog || "")?.close());
});

/* ---------- Post / question composer ---------- */

function openPostDialog(kind: ThreadKind) {
    const form = byId<HTMLFormElement>("postForm");
    form?.reset();
    setText("postFormMessage", "");
    const kindInput = byId<HTMLInputElement>("postKind");
    if (kindInput) kindInput.value = kind;
    const isQa = kind === "qa";
    setText("postDialogKicker", isQa ? "PEER Q&A" : "NEW DISCUSSION");
    setText("postDialogTitle", isQa ? "Ask a Question" : "Start a Discussion");
    setText("postDialogHint", isQa
        ? "Ask one clear question. Peers can answer, and you can mark it solved later."
        : "Share an experience, update or idea with the community.");
    setText("postSubmit", isQa ? "Post Question" : "Publish Discussion");
    const title = byId<HTMLInputElement>("postTitle");
    if (title) title.placeholder = isQa ? "e.g., How should I prepare for a SQL interview?" : "What would you like to share?";
    const body = byId<HTMLTextAreaElement>("postBody");
    if (body) body.placeholder = isQa ? "Add the context peers need to answer well..." : "Add context or a helpful takeaway...";
    openDialog("postDialog");
}

byId<HTMLFormElement>("postForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const kind = (byId<HTMLInputElement>("postKind")?.value === "qa" ? "qa" : "discussion") as ThreadKind;
    const title = byId<HTMLInputElement>("postTitle")?.value.trim() || "";
    const topic = byId<HTMLSelectElement>("postTopic")?.value || "Community";
    const body = byId<HTMLTextAreaElement>("postBody")?.value.trim() || "";
    if (!title || !body) {
        setText("postFormMessage", "Add a title and some details before publishing.");
        return;
    }
    if (!currentUserId) {
        setText("postFormMessage", "Sign in again to post.");
        return;
    }
    const submit = byId<HTMLButtonElement>("postSubmit");
    if (submit) submit.disabled = true;
    const { error } = await supabase.from("portal_content").insert({
        type: "discussion_thread",
        created_by: currentUserId,
        title,
        body,
        status: "published",
        metadata: {
            post_kind: kind,
            category: kind === "qa" ? "Peer Q&A" : "Discussion",
            topic,
            solved: false,
            author_name: currentUserName,
            role: "Alumni Member"
        }
    });
    if (submit) submit.disabled = false;
    if (error) {
        setText("postFormMessage", error.message);
        return;
    }
    byId<HTMLDialogElement>("postDialog")?.close();
    await loadCommunity();
    selectTab(kind === "qa" ? "qa" : "discussions");
    flash(kind === "qa" ? "Your question is live. Peers can now answer it." : "Your discussion is live.");
});

/* ---------- Safety review composer ---------- */

const safetyTags = (() => {
    const root = byId("safetyTagInput");
    const chips = byId("safetyTagChips");
    const entry = byId<HTMLInputElement>("safetyTagEntry");
    if (!root || !chips || !entry) return null;
    return createSkillTagInput({
        root,
        chips,
        entry,
        addButton: byId<HTMLButtonElement>("safetyTagAdd"),
        status: byId("safetyTagStatus"),
        maxSkills: 8,
        maxLength: 32,
        noun: "tag"
    });
})();

byId("safetyTagSuggestions")?.addEventListener("click", event => {
    const target = event.target;
    if (!(target instanceof Element) || !safetyTags) return;
    const tag = target.closest<HTMLButtonElement>("[data-suggest-tag]")?.dataset.suggestTag;
    if (!tag) return;
    safetyTags.setSkills([...safetyTags.getSkills(), tag]);
});

function openSafetyDialog() {
    byId<HTMLFormElement>("safetyForm")?.reset();
    safetyTags?.clear();
    setText("safetyFormMessage", "");
    openDialog("safetyDialog");
}

byId<HTMLFormElement>("safetyForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const company = byId<HTMLInputElement>("safetyCompany")?.value.trim() || "";
    const role = byId<HTMLInputElement>("safetyRole")?.value.trim() || "";
    const city = byId<HTMLInputElement>("safetyCity")?.value.trim() || "";
    const workMode = byId<HTMLSelectElement>("safetyMode")?.value || "";
    const rating = Number(document.querySelector<HTMLInputElement>('input[name="safetyRating"]:checked')?.value || 0);
    const notes = byId<HTMLTextAreaElement>("safetyNotes")?.value.trim() || "";
    const anonymous = byId<HTMLInputElement>("safetyAnonymous")?.checked ?? true;
    if (safetyTags && !safetyTags.commitPending()) {
        setText("safetyFormMessage", "Check the tag you are adding, then try again.");
        return;
    }
    if (!company || !city || !notes || rating < 1 || rating > 5) {
        setText("safetyFormMessage", "Add the company, city, a 1–5 star rating and your experience.");
        return;
    }
    if (!currentUserId) {
        setText("safetyFormMessage", "Sign in again to add a review.");
        return;
    }
    const submit = byId<HTMLButtonElement>("safetySubmit");
    if (submit) submit.disabled = true;
    const { error } = await supabase.from("portal_content").insert({
        type: "safety_review",
        created_by: currentUserId,
        title: `Safety review: ${company}`,
        body: notes,
        status: "published",
        metadata: {
            company_name: company,
            role,
            city,
            work_mode: workMode,
            rating,
            tags: safetyTags?.getSkills() || [],
            anonymous,
            ...(anonymous ? {} : { author_name: currentUserName })
        }
    });
    if (submit) submit.disabled = false;
    if (error) {
        setText("safetyFormMessage", error.message);
        return;
    }
    byId<HTMLDialogElement>("safetyDialog")?.close();
    await loadCommunity();
    selectTab("safety");
    flash("Thank you! Your safety review is now live.");
});

byId("hubPrimaryAction")?.addEventListener("click", () => {
    if (activeTab === "projects") window.location.href = "project-showcase.html#submit";
    else if (activeTab === "safety") openSafetyDialog();
    else openPostDialog(activeTab === "qa" ? "qa" : "discussion");
});

/* ---------- Card actions ---------- */

async function handleCardClick(event: Event) {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const toggle = target.closest<HTMLButtonElement>("[data-toggle-reply]");
    if (toggle) {
        setReplyOpen(toggle.dataset.toggleReply || "", !openReplies.has(toggle.dataset.toggleReply || ""));
        return;
    }

    const cancel = target.closest<HTMLButtonElement>("[data-cancel-reply]");
    if (cancel) {
        const threadId = cancel.dataset.cancelReply || "";
        setReplyOpen(threadId, false);
        threadPanel?.querySelector<HTMLButtonElement>(`[data-toggle-reply="${CSS.escape(threadId)}"]`)?.focus();
        return;
    }

    const like = target.closest<HTMLButtonElement>("[data-like]");
    if (like) {
        const thread = threads.find(item => item.id === like.dataset.like);
        if (!thread || !currentUserId) return;
        like.disabled = true;
        const { error } = thread.likedByMe
            ? await supabase.from("portal_reactions").delete().eq("content_id", thread.id).eq("user_id", currentUserId)
            : await supabase.from("portal_reactions").insert({ content_id: thread.id, user_id: currentUserId });
        if (error) {
            like.disabled = false;
            flash(error.message, "error");
            return;
        }
        await loadCommunity();
        return;
    }

    const solvedToggle = target.closest<HTMLButtonElement>("[data-toggle-solved]");
    if (solvedToggle) {
        const thread = threads.find(item => item.id === solvedToggle.dataset.toggleSolved);
        if (!thread || thread.createdBy !== currentUserId) return;
        solvedToggle.disabled = true;
        const { error } = await supabase
            .from("portal_content")
            .update({ metadata: { ...thread.metadata, solved: !thread.solved } })
            .eq("id", thread.id)
            .eq("created_by", currentUserId);
        if (error) {
            solvedToggle.disabled = false;
            flash(error.code === "42501"
                ? "Questions can't be marked as solved yet. An admin needs to apply the latest database rules (supabase/setup.sql)."
                : error.message, "error");
            return;
        }
        await loadCommunity();
        flash(thread.solved ? "Question reopened." : "Marked as solved. Thank you for closing the loop!");
        return;
    }

    const report = target.closest<HTMLButtonElement>("[data-report]");
    if (report) {
        const contentId = report.dataset.report || "";
        if (!contentId || isSampleId(contentId)) return;
        const reason = window.prompt("Why are you reporting this post? (3–500 characters)");
        if (!reason || reason.trim().length < 3) return;
        report.disabled = true;
        try {
            await reportContent(contentId, reason.trim().slice(0, 500));
            report.textContent = "Reported";
            flash("Thank you. An admin will review this post.");
        } catch (error) {
            report.disabled = false;
            flash(error instanceof Error ? error.message : "Could not submit the report.", "error");
        }
    }
}

threadPanel?.addEventListener("click", handleCardClick);
safetyPanel?.addEventListener("click", handleCardClick);

function setReplyOpen(threadId: string, open: boolean) {
    if (!threadId) return;
    if (open) openReplies.add(threadId);
    else openReplies.delete(threadId);
    const form = threadPanel?.querySelector<HTMLFormElement>(`[data-reply-form="${CSS.escape(threadId)}"]`);
    const toggle = threadPanel?.querySelector<HTMLButtonElement>(`[data-toggle-reply="${CSS.escape(threadId)}"]`);
    if (form) form.hidden = !open;
    toggle?.setAttribute("aria-expanded", String(open));
    if (open) form?.querySelector<HTMLTextAreaElement>("textarea")?.focus();
}

function focusReplyBox(threadId: string) {
    const card = threadPanel?.querySelector<HTMLElement>(`[data-thread-id="${CSS.escape(threadId)}"]`);
    card?.querySelector<HTMLTextAreaElement>(".hub-reply-form textarea")?.focus({ preventScroll: true });
    card?.querySelector(".hub-reply:last-child")?.classList.add("is-new");
}

// Ctrl/Cmd + Enter posts the reply; plain Enter keeps adding new lines.
threadPanel?.addEventListener("keydown", event => {
    const field = event.target;
    if (!(field instanceof HTMLTextAreaElement) || event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    field.form?.requestSubmit();
});

threadPanel?.addEventListener("submit", async event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.dataset.replyForm) return;
    event.preventDefault();
    const threadId = form.dataset.replyForm;
    const field = form.querySelector<HTMLTextAreaElement>("textarea");
    const text = field?.value.trim() || "";
    const thread = findThread(threadId);
    if (!text || !thread) return;
    const isAnswer = thread.kind === "qa";

    if (thread.isSample || isSampleId(threadId)) {
        const reply: Reply = {
            id: `local-${Date.now()}`,
            author: currentUserName,
            text,
            createdAt: new Date().toISOString(),
            local: true
        };
        thread.replies.push(reply);
        saveSampleReply(threadId, reply);
        renderAll();
        focusReplyBox(threadId);
        flash("Reply added. Sample posts keep replies in this browser only.");
        return;
    }

    if (!currentUserId) {
        flash("Sign in again to reply.", "error");
        return;
    }
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (submit) submit.disabled = true;
    const { data, error } = await supabase.from("portal_content").insert({
        type: "discussion_reply",
        created_by: currentUserId,
        title: isAnswer ? "Answer" : "Discussion reply",
        body: text,
        status: "published",
        metadata: { thread_id: threadId, author_name: currentUserName }
    }).select("id, created_at").single();
    if (submit) submit.disabled = false;
    if (error) {
        flash(error.message, "error");
        return;
    }
    // Show the new reply straight away instead of waiting for a full reload.
    thread.replies.push({
        id: data?.id || `new-${Date.now()}`,
        author: currentUserName,
        text,
        createdAt: data?.created_at || new Date().toISOString()
    });
    renderAll();
    focusReplyBox(threadId);
    flash(isAnswer ? "Thank you for answering!" : "Reply posted.");
});

/* =========================================================
   Start
   ========================================================= */

const initialTab = window.location.hash.slice(1) as HubTab;
selectTab(TABS.includes(initialTab) ? initialTab : "discussions");

void (async () => {
    await loadUser();
    try {
        await loadCommunity();
    } catch (error) {
        loadError = error instanceof Error ? error.message : "Could not load the community.";
        renderActive();
    }
})();
