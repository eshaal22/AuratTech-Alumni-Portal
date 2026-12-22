import { supabase } from "../lib/supabaseClient";
import { routeGuard } from "../lib/routeGuard";
import { escapeHtml, hydratePortalHeader, PortalContent } from "../lib/portalData";
import { SAMPLE_THREADS, shouldShowSamples } from "../lib/sampleContent";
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

void routeGuard;

type DiscussionThread = PortalContent & {
    author: string;
    role: string;
    category: string;
    replies: { id: string; author: string; text: string; isAdmin?: boolean; official?: boolean; createdAt?: string; editedAt?: string }[];
    likes: number;
    likedByMe: boolean;
    isSample?: boolean;
    /** Pinned to the top by an admin. */
    pinned?: boolean;
};

const sampleThreads: DiscussionThread[] = SAMPLE_THREADS.map(sample => ({
    id: sample.id,
    type: "discussion_thread",
    created_by: "",
    title: sample.title,
    body: sample.body,
    status: "published",
    metadata: { is_sample: true },
    created_at: sample.created_at,
    author: sample.author,
    role: sample.role,
    category: sample.category,
    replies: sample.replies,
    likes: sample.likes,
    likedByMe: false,
    isSample: true
}));

/** Real threads, topped up with labeled sample threads while the feed is quiet. */
function allThreads(): DiscussionThread[] {
    return shouldShowSamples(threads.length) ? [...threads, ...sampleThreads] : threads;
}

const threadsList = document.getElementById("threadsList");
const emptyThreadsState = document.getElementById("emptyThreadsState");
const activeThreadsCount = document.getElementById("activeThreadsCount");
const threadsSummary = document.getElementById("threadsSummary");
const filterStatusPill = document.getElementById("filterStatusPill");
const searchInput = document.getElementById("searchDiscussionsInput") as HTMLInputElement | null;
const categoryFilter = document.getElementById("categoryFilter") as HTMLSelectElement | null;
const sortSelect = document.getElementById("sortDiscussionsSelect") as HTMLSelectElement | null;
const composerCard = document.getElementById("composerCard");
const newDiscussionForm = document.getElementById("newDiscussionForm") as HTMLFormElement | null;
const postTitleInput = document.getElementById("postTitleInput") as HTMLInputElement | null;
const postCategoryInput = document.getElementById("postCategoryInput") as HTMLSelectElement | null;
const postBodyInput = document.getElementById("postBodyInput") as HTMLTextAreaElement | null;
let currentUserId = "";
let currentUserName = "";
let threads: DiscussionThread[] = [];
let communityFilter: "all" | "qa" | "discussion" = "all";

function metadataText(item: PortalContent, key: string, fallback = "") {
    const value = item.metadata[key];
    return typeof value === "string" ? value : fallback;
}

function initials(name: string) {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join("") || "AT";
}

async function loadThreads() {
    void hydratePortalHeader();
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) throw new Error(authError?.message || "Sign in to join community discussions.");
    currentUserId = userData.user.id;
    const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", currentUserId)
        .maybeSingle();
    if (profileError) throw profileError;
    currentUserName = profile?.full_name || userData.user.email || "Alumni Member";
    const nameElement = document.getElementById("topName");
    const avatarElement = document.getElementById("topAvatar");
    if (nameElement) nameElement.textContent = currentUserName;
    if (avatarElement) avatarElement.textContent = initials(currentUserName);
    const dateElement = document.getElementById("currentDate");
    if (dateElement) dateElement.textContent = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

    const [threadResult, replyResult] = await Promise.all([
        supabase
            .from("portal_content")
            .select("id, type, created_by, title, body, status, metadata, created_at")
            .eq("type", "discussion_thread")
            .eq("status", "published")
            .order("created_at", { ascending: false }),
        supabase
            .from("portal_content")
            .select("id, type, created_by, title, body, status, metadata, created_at")
            .eq("type", "discussion_reply")
            .order("created_at", { ascending: true })
    ]);
    if (threadResult.error || replyResult.error) throw threadResult.error || replyResult.error;
    const rows = (threadResult.data || []) as PortalContent[];
    const replies = (replyResult.data || []) as PortalContent[];
    const threadIds = rows.map(thread => thread.id);
    let counts = new Map<string, number>();
    let likedIds = new Set<string>();
    if (threadIds.length) {
        const [allReactions, ownReactions] = await Promise.all([
            supabase.from("portal_reactions").select("content_id, user_id").in("content_id", threadIds),
            supabase.from("portal_reactions").select("content_id").eq("user_id", currentUserId).in("content_id", threadIds)
        ]);
        if (allReactions.error || ownReactions.error) throw allReactions.error || ownReactions.error;
        counts = ((allReactions.data || []) as { content_id: string }[]).reduce((result, reaction) => {
            result.set(reaction.content_id, (result.get(reaction.content_id) || 0) + 1);
            return result;
        }, new Map<string, number>());
        likedIds = new Set(((ownReactions.data || []) as { content_id: string }[]).map(reaction => reaction.content_id));
    }
    // Admin flags are only honoured for authors verified as admins.
    const adminIds = await verifiedAdminIds(replies);
    const pinnedThreads = new Set<string>();
    const repliesByThread = new Map<string, DiscussionThread["replies"]>();
    replies.forEach(reply => {
        const threadId = metadataText(reply, "thread_id");
        if (!threadId) return;
        const isAdmin = isAdminFlagged(reply) && adminIds.has(reply.created_by);
        if (isPinMarker(reply)) {
            if (isAdmin) pinnedThreads.add(threadId);
            return;
        }
        const threadReplies = repliesByThread.get(threadId) || [];
        threadReplies.push({
            id: reply.id,
            author: isAdmin ? ADMIN_AUTHOR_NAME : metadataText(reply, "author_name", "Alumni member"),
            text: reply.body,
            isAdmin,
            official: isAdmin && isOfficial(reply),
            createdAt: reply.created_at,
            editedAt: isAdmin ? metadataText(reply, "edited_at") || undefined : undefined
        });
        repliesByThread.set(threadId, threadReplies);
    });
    threads = rows.map(thread => ({
        ...thread,
        author: metadataText(thread, "author_name", "Alumni member"),
        role: metadataText(thread, "role", "Alumni Member"),
        category: metadataText(thread, "category", "Community"),
        replies: (repliesByThread.get(thread.id) || [])
            .sort((a, b) => Number(Boolean(b.official)) - Number(Boolean(a.official))),
        pinned: pinnedThreads.has(thread.id),
        likes: counts.get(thread.id) || 0,
        likedByMe: likedIds.has(thread.id)
    }));
    renderThreads();
}

function filteredThreads() {
    const query = searchInput?.value.trim().toLowerCase() || "";
    const category = categoryFilter?.value || "all";
    const sort = sortSelect?.value || "newest";
    const filtered = allThreads().filter(thread => {
        const matchesCategory = category === "all" || thread.category === category;
        const postType = thread.category.toLowerCase().includes("q&a") || thread.category.toLowerCase().includes("question")
            ? "qa"
            : "discussion";
        const matchesCommunityTab = communityFilter === "all" || postType === communityFilter;
        const text = [thread.title, thread.body, thread.author, thread.category, ...thread.replies.map(reply => `${reply.author} ${reply.text}`)].join(" ").toLowerCase();
        return matchesCategory && matchesCommunityTab && (!query || text.includes(query));
    });
    filtered.sort((a, b) => {
        // Real member posts always come before sample posts.
        if (Boolean(a.isSample) !== Boolean(b.isSample)) return a.isSample ? 1 : -1;
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        if (sort === "replies") return b.replies.length - a.replies.length;
        if (sort === "likes") return b.likes - a.likes;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
    return filtered;
}

function renderThreads() {
    const visible = filteredThreads();
    const total = allThreads().length;
    const sampleCount = total - threads.length;
    const filtered = Boolean(searchInput?.value.trim()) || (categoryFilter?.value || "all") !== "all";
    if (activeThreadsCount) activeThreadsCount.textContent = String(threads.length);
    if (threadsSummary) {
        threadsSummary.textContent = `Showing ${visible.length} of ${total} community threads` +
            (sampleCount ? ` (including ${sampleCount} sample post${sampleCount === 1 ? "" : "s"})` : "");
    }
    if (filterStatusPill) filterStatusPill.hidden = !filtered;
    if (!threadsList) return;
    if (!visible.length) {
        threadsList.innerHTML = "";
        if (emptyThreadsState) emptyThreadsState.hidden = false;
        return;
    }
    if (emptyThreadsState) emptyThreadsState.hidden = true;
    threadsList.innerHTML = visible.map(thread => {
        const id = escapeHtml(thread.id);
        const replyCount = `💬 ${thread.replies.length} ${thread.replies.length === 1 ? "Reply" : "Replies"}`;
        const likeControl = thread.isSample
            ? `<span class="thread-action-btn is-static">♡ Appreciated (${thread.likes})</span>`
            : `<button type="button" class="thread-action-btn like-btn" data-id="${id}" aria-pressed="${thread.likedByMe}">${thread.likedByMe ? "♥" : "♡"} Appreciate (${thread.likes})</button>`;
        const replyControl = thread.isSample
            ? '<p class="sample-thread-note">Sample post for demo purposes. Replies are turned off.</p>'
            : `<form class="reply-form" data-id="${id}"><input type="text" class="reply-input" placeholder="Write a helpful reply..." aria-label="Write a reply" required><button type="submit" class="primary-action">Reply</button></form>`;
        return `
        <article class="thread-card${thread.isSample ? " is-sample" : ""}" data-thread-id="${id}">
            <div class="card-ajrak-accent" aria-hidden="true"></div>
            <div class="thread-body">
                <div class="thread-header"><div class="thread-author"><div class="thread-avatar">${escapeHtml(initials(thread.author))}</div><div><strong>${escapeHtml(thread.author)}</strong><span>${escapeHtml(thread.role)}</span></div></div><div class="thread-tags">${thread.isSample ? '<span class="sample-tag">Sample</span>' : ""}${thread.pinned ? pinnedBadge() : ""}<span class="category-tag">${escapeHtml(thread.category)}</span></div></div>
                <h3>${escapeHtml(thread.title)}</h3><p>${escapeHtml(thread.body)}</p>
                <div class="thread-footer">${likeControl}<span class="thread-action-btn is-static">${replyCount}</span></div>
                <div class="replies-box">${thread.replies.map(reply => reply.isAdmin
                    ? `<div class="reply-item is-admin${reply.official ? " is-official" : ""}"><div class="admin-reply-meta"><strong>${escapeHtml(reply.author)}</strong>${adminBadge()}${reply.official ? officialBadge() : ""}${reply.createdAt ? adminReplyTime(reply.createdAt, reply.editedAt) : ""}</div><p>${escapeHtml(reply.text)}</p></div>`
                    : `<div class="reply-item"><strong>${escapeHtml(reply.author)}:</strong> ${escapeHtml(reply.text)}</div>`).join("")}${replyControl}</div>
            </div>
        </article>
    `;
    }).join("");
}

function openComposer() {
    if (composerCard) composerCard.hidden = false;
    postTitleInput?.focus();
}

function closeComposer() {
    if (composerCard) composerCard.hidden = true;
    newDiscussionForm?.reset();
}

function resetFilters() {
    if (searchInput) searchInput.value = "";
    if (categoryFilter) categoryFilter.value = "all";
    if (sortSelect) sortSelect.value = "newest";
    renderThreads();
}

[searchInput, categoryFilter, sortSelect].forEach(element => {
    element?.addEventListener("input", renderThreads);
    element?.addEventListener("change", renderThreads);
});
document.getElementById("openNewPostBtn")?.addEventListener("click", openComposer);
document.getElementById("closeComposerBtn")?.addEventListener("click", closeComposer);
document.getElementById("cancelComposerBtn")?.addEventListener("click", closeComposer);
document.getElementById("resetFiltersBtn")?.addEventListener("click", resetFilters);
document.getElementById("emptyResetBtn")?.addEventListener("click", resetFilters);

document.querySelectorAll<HTMLButtonElement>("[data-community-filter]").forEach(button => {
    button.addEventListener("click", () => {
        const filter = button.dataset.communityFilter;
        if (filter !== "all" && filter !== "qa" && filter !== "discussion") return;
        communityFilter = filter;
        document.querySelectorAll<HTMLButtonElement>("[data-community-filter]").forEach(tab => {
            const isActive = tab === button;
            tab.classList.toggle("active", isActive);
            tab.setAttribute("aria-selected", String(isActive));
        });
        renderThreads();
    });
});

threadsList?.addEventListener("click", async event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>(".like-btn");
    const threadId = button?.dataset.id;
    const thread = threads.find(item => item.id === threadId);
    if (!button || !threadId || !thread || !currentUserId) return;
    button.disabled = true;
    const { error } = thread.likedByMe
        ? await supabase.from("portal_reactions").delete().eq("content_id", threadId).eq("user_id", currentUserId)
        : await supabase.from("portal_reactions").insert({ content_id: threadId, user_id: currentUserId });
    if (error) {
        button.disabled = false;
        if (threadsSummary) threadsSummary.textContent = error.message;
        return;
    }
    await loadThreads();
});

threadsList?.addEventListener("submit", async event => {
    const target = event.target;
    if (!(target instanceof HTMLFormElement) || !target.matches(".reply-form")) return;
    event.preventDefault();
    const threadId = target.dataset.id;
    const input = target.querySelector<HTMLInputElement>(".reply-input");
    const text = input?.value.trim() || "";
    if (!threadId || !text || !currentUserId) return;
    const submit = target.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (submit) submit.disabled = true;
    const { error } = await supabase.from("portal_content").insert({
        type: "discussion_reply",
        created_by: currentUserId,
        title: "Discussion reply",
        body: text,
        status: "published",
        metadata: { thread_id: threadId, author_name: currentUserName }
    });
    if (error) {
        if (submit) submit.disabled = false;
        if (threadsSummary) threadsSummary.textContent = error.message;
        return;
    }
    await loadThreads();
});

newDiscussionForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const title = postTitleInput?.value.trim() || "";
    const category = postCategoryInput?.value || "Data & AI";
    const body = postBodyInput?.value.trim() || "";
    if (!title || !body || !currentUserId) return;
    const { error } = await supabase.from("portal_content").insert({
        type: "discussion_thread",
        created_by: currentUserId,
        title,
        body,
        status: "published",
        metadata: { category, author_name: currentUserName, role: "Alumni Member" }
    });
    if (error) {
        if (threadsSummary) threadsSummary.textContent = error.message;
        return;
    }
    closeComposer();
    await loadThreads();
});

void loadThreads().catch(error => {
    const message = error instanceof Error ? error.message : "Could not load community discussions.";
    if (threadsSummary) threadsSummary.textContent = message;
});
