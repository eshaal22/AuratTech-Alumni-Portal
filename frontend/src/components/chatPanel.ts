import { supabase } from "../lib/supabaseClient";
import { escapeHtml } from "../lib/portalData";
import { showToast } from "../utils/feedback";

// Shared private-messaging UI for alumni (messages.html) and company
// partners (company.html). Database rules decide who may message whom.

export type ChatContact = { id: string; name: string; subtitle?: string };

type DirectMessage = {
    id: string;
    sender_id: string;
    recipient_id: string;
    body: string;
    created_at: string;
    read_at: string | null;
};

type ChatOptions = {
    root: HTMLElement;
    userId: string;
    /** Looks up display names for user ids that are not yet known. */
    resolveContacts: (ids: string[]) => Promise<ChatContact[]>;
    /** Contacts to list even before any message is exchanged. */
    extraContacts?: ChatContact[];
    emptyText?: string;
};

export type ChatController = {
    open: (contactId: string) => Promise<void>;
    addContacts: (contacts: ChatContact[]) => void;
    refresh: () => Promise<void>;
};

const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

function when(value: string): string {
    const date = new Date(value);
    return date.toDateString() === new Date().toDateString() ? timeFormat.format(date) : dayFormat.format(date);
}

function initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "A";
}

export function mountChat(options: ChatOptions): ChatController {
    const { root, userId } = options;
    const contacts = new Map<string, ChatContact>();
    let messages: DirectMessage[] = [];
    let activeId = "";

    root.classList.add("at-chat");
    root.innerHTML = `
        <aside class="at-chat-list" aria-label="Conversations">
            <div class="at-chat-list-items" role="list"></div>
        </aside>
        <section class="at-chat-thread" aria-live="polite">
            <header class="at-chat-thread-head"><button type="button" class="at-chat-back" aria-label="Back to conversations">←</button><div><strong class="at-chat-thread-name">Your messages</strong><span class="at-chat-thread-sub"></span></div></header>
            <div class="at-chat-messages"></div>
            <form class="at-chat-composer" hidden>
                <label class="sr-only" for="chatInput">Write a message</label>
                <textarea id="chatInput" rows="1" maxlength="2000" placeholder="Write a message…" required></textarea>
                <button type="submit" class="at-chat-send">Send</button>
            </form>
        </section>
        <dialog class="at-chat-report" aria-labelledby="chatReportTitle">
            <form method="dialog" class="at-chat-report-form">
                <h2 id="chatReportTitle">Report this message</h2>
                <p>The AuratTech team will review it. The sender is not told who reported it.</p>
                <label>What is wrong?<textarea name="reason" rows="3" minlength="3" maxlength="500" required placeholder="For example: harassment, spam or a request for personal details"></textarea></label>
                <div class="at-chat-report-actions"><button type="button" value="cancel" class="at-chat-report-cancel">Cancel</button><button type="submit" value="report" class="at-chat-report-submit">Send report</button></div>
            </form>
        </dialog>`;

    const list = root.querySelector<HTMLElement>(".at-chat-list-items")!;
    const thread = root.querySelector<HTMLElement>(".at-chat-messages")!;
    const threadName = root.querySelector<HTMLElement>(".at-chat-thread-name")!;
    const threadSub = root.querySelector<HTMLElement>(".at-chat-thread-sub")!;
    const composer = root.querySelector<HTMLFormElement>(".at-chat-composer")!;
    const input = root.querySelector<HTMLTextAreaElement>("#chatInput")!;
    const reportDialog = root.querySelector<HTMLDialogElement>(".at-chat-report")!;
    const reportForm = root.querySelector<HTMLFormElement>(".at-chat-report-form")!;
    let reportingId = "";

    const otherOf = (message: DirectMessage) => message.sender_id === userId ? message.recipient_id : message.sender_id;

    function addContacts(next: ChatContact[]) {
        next.forEach(contact => contacts.set(contact.id, { ...contacts.get(contact.id), ...contact }));
    }
    addContacts(options.extraContacts || []);

    async function ensureNames(ids: string[]) {
        const missing = [...new Set(ids)].filter(id => !contacts.has(id));
        if (missing.length) addContacts(await options.resolveContacts(missing));
    }

    function renderList() {
        const latest = new Map<string, DirectMessage>();
        const unread = new Map<string, number>();
        messages.forEach(message => {
            const other = otherOf(message);
            latest.set(other, message);
            if (message.recipient_id === userId && !message.read_at) unread.set(other, (unread.get(other) || 0) + 1);
        });
        const ids = [...new Set([...latest.keys(), ...contacts.keys()])]
            .filter(id => latest.has(id) || (options.extraContacts || []).some(contact => contact.id === id) || id === activeId)
            .sort((a, b) => (latest.get(b)?.created_at || "").localeCompare(latest.get(a)?.created_at || ""));
        list.innerHTML = ids.length ? ids.map(id => {
            const contact = contacts.get(id) || { id, name: "AuratTech member" };
            const last = latest.get(id);
            const count = unread.get(id) || 0;
            return `<button type="button" role="listitem" class="at-chat-contact${id === activeId ? " is-active" : ""}" data-chat-open="${escapeHtml(id)}">
                <span class="at-chat-avatar" aria-hidden="true">${escapeHtml(initials(contact.name))}</span>
                <span class="at-chat-contact-text"><strong>${escapeHtml(contact.name)}</strong><span>${escapeHtml(last ? `${last.sender_id === userId ? "You: " : ""}${last.body}` : contact.subtitle || "Say hello")}</span></span>
                <span class="at-chat-contact-meta">${last ? `<time>${escapeHtml(when(last.created_at))}</time>` : ""}${count ? `<span class="at-chat-unread" aria-label="${count} unread">${count}</span>` : ""}</span>
            </button>`;
        }).join("") : `<p class="at-chat-empty">${escapeHtml(options.emptyText || "No conversations yet.")}</p>`;
    }

    function renderThread() {
        if (!activeId) {
            thread.innerHTML = `<div class="at-chat-placeholder"><span aria-hidden="true">💬</span><p>Pick a conversation to start chatting.</p></div>`;
            composer.hidden = true;
            return;
        }
        const contact = contacts.get(activeId) || { id: activeId, name: "AuratTech member" };
        threadName.textContent = contact.name;
        threadSub.textContent = contact.subtitle || "";
        composer.hidden = false;
        const conversation = messages.filter(message => otherOf(message) === activeId);
        thread.innerHTML = conversation.length ? conversation.map(message => {
            const mine = message.sender_id === userId;
            return `<div class="at-chat-bubble${mine ? " is-mine" : ""}">
                <p>${escapeHtml(message.body)}</p>
                <span class="at-chat-bubble-meta"><time>${escapeHtml(when(message.created_at))}</time>${mine ? "" : `<button type="button" class="at-chat-report-btn" data-chat-report="${escapeHtml(message.id)}">Report</button>`}</span>
            </div>`;
        }).join("") : `<div class="at-chat-placeholder"><span aria-hidden="true">👋</span><p>No messages yet. Say hello to ${escapeHtml(contact.name.split(" ")[0] || "them")}!</p></div>`;
        thread.scrollTop = thread.scrollHeight;
    }

    async function markRead() {
        const unreadIds = messages.filter(message => message.recipient_id === userId && otherOf(message) === activeId && !message.read_at).map(message => message.id);
        if (!unreadIds.length) return;
        const now = new Date().toISOString();
        messages.forEach(message => { if (unreadIds.includes(message.id)) message.read_at = now; });
        await supabase.from("direct_messages").update({ read_at: now }).in("id", unreadIds);
    }

    async function refresh() {
        const { data, error } = await supabase
            .from("direct_messages")
            .select("id, sender_id, recipient_id, body, created_at, read_at")
            .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
            .order("created_at", { ascending: true })
            .limit(1000);
        if (error) {
            list.innerHTML = `<p class="at-chat-empty">${escapeHtml(error.message)}</p>`;
            return;
        }
        messages = (data || []) as DirectMessage[];
        await ensureNames(messages.map(otherOf));
        renderList();
        renderThread();
    }

    async function open(contactId: string) {
        activeId = contactId;
        await ensureNames([contactId]);
        root.classList.add("is-thread-open");
        renderList();
        renderThread();
        void markRead().then(renderList);
        input.focus();
    }

    list.addEventListener("click", event => {
        const button = (event.target as Element).closest<HTMLElement>("[data-chat-open]");
        if (button?.dataset.chatOpen) void open(button.dataset.chatOpen);
    });
    root.querySelector(".at-chat-back")?.addEventListener("click", () => root.classList.remove("is-thread-open"));

    input.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            composer.requestSubmit();
        }
    });

    composer.addEventListener("submit", async event => {
        event.preventDefault();
        const body = input.value.trim();
        if (!body || !activeId) return;
        const button = composer.querySelector<HTMLButtonElement>("button[type=submit]")!;
        button.disabled = true;
        const { data, error } = await supabase
            .from("direct_messages")
            .insert({ sender_id: userId, recipient_id: activeId, body })
            .select("id, sender_id, recipient_id, body, created_at, read_at")
            .single();
        button.disabled = false;
        if (error) {
            showToast(error.message.includes("row-level security")
                ? "You can't message this person yet."
                : error.message, "error");
            return;
        }
        input.value = "";
        if (!messages.some(message => message.id === (data as DirectMessage).id)) messages.push(data as DirectMessage);
        renderList();
        renderThread();
    });

    thread.addEventListener("click", event => {
        const button = (event.target as Element).closest<HTMLElement>("[data-chat-report]");
        if (!button?.dataset.chatReport) return;
        reportingId = button.dataset.chatReport;
        reportForm.reset();
        reportDialog.showModal();
    });
    root.querySelector(".at-chat-report-cancel")?.addEventListener("click", () => reportDialog.close());
    reportForm.addEventListener("submit", async event => {
        event.preventDefault();
        const reason = String(new FormData(reportForm).get("reason") || "").trim();
        if (reason.length < 3 || !reportingId) return;
        const { error } = await supabase.from("message_reports").insert({ message_id: reportingId, reporter_id: userId, reason });
        reportDialog.close();
        showToast(error
            ? (error.code === "23505" ? "You have already reported this message." : error.message)
            : "Thanks. The AuratTech team will review this message.", error && error.code !== "23505" ? "error" : "success");
    });

    // Live delivery of new messages; a refresh on focus covers missed events.
    supabase
        .channel(`dm-${userId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "direct_messages", filter: `recipient_id=eq.${userId}` }, async payload => {
            const message = payload.new as DirectMessage;
            if (messages.some(item => item.id === message.id)) return;
            messages.push(message);
            await ensureNames([message.sender_id]);
            if (message.sender_id === activeId && document.visibilityState === "visible") await markRead();
            renderList();
            if (message.sender_id === activeId) renderThread();
        })
        .subscribe();
    window.addEventListener("focus", () => void refresh());

    renderThread();
    void refresh();
    return { open, addContacts, refresh };
}
