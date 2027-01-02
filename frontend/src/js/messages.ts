import { supabase } from "../lib/supabaseClient";
import { routeGuard } from "../lib/routeGuard";
import { escapeHtml, hydratePortalHeader } from "../lib/portalData";
import { ChatContact, ChatController, mountChat } from "../components/chatPanel";
import { showToast } from "../utils/feedback";

void routeGuard;

type Member = { id: string; full_name: string; current_role: string | null; city: string | null };
type ContactRequest = {
    id: string;
    company_id: string;
    role_title: string;
    message: string;
    status: "pending" | "accepted" | "declined";
    created_at: string;
    company_accounts: { company_name: string; industry: string | null; website: string | null } | null;
};

const chatRoot = document.getElementById("chatRoot");
const requestsPanel = document.getElementById("companyRequestsPanel");
const requestsList = document.getElementById("companyRequests");
const search = document.getElementById("newChatSearch") as HTMLInputElement | null;
const results = document.getElementById("newChatResults");
const pageAlert = document.getElementById("pageAlert");

let members: Member[] = [];
let requests: ContactRequest[] = [];
let chat: ChatController | null = null;

function memberContact(member: Member): ChatContact {
    return { id: member.id, name: member.full_name || "AuratTech alumna", subtitle: [member.current_role, member.city].filter(Boolean).join(" · ") };
}

async function resolveContacts(ids: string[]): Promise<ChatContact[]> {
    const [profiles, companies] = await Promise.all([
        supabase.from("profiles").select("id, full_name, current_role, city").in("id", ids),
        supabase.from("company_accounts").select("id, company_name, industry").in("id", ids)
    ]);
    const found: ChatContact[] = ((profiles.data || []) as Member[]).map(memberContact);
    ((companies.data || []) as { id: string; company_name: string; industry: string | null }[]).forEach(company => {
        found.push({ id: company.id, name: company.company_name, subtitle: `Company partner${company.industry ? ` · ${company.industry}` : ""}` });
    });
    return found;
}

function renderRequests() {
    if (!requestsPanel || !requestsList) return;
    const visible = requests.filter(request => request.status !== "declined");
    requestsPanel.hidden = !visible.length;
    requestsList.innerHTML = visible.map(request => {
        const company = request.company_accounts?.company_name || "A company partner";
        const meta = [request.company_accounts?.industry, request.role_title].filter(Boolean).join(" · ");
        const actions = request.status === "pending"
            ? `<button type="button" class="at-request-accept" data-request-accept="${escapeHtml(request.id)}">Accept &amp; chat</button><button type="button" class="at-request-decline" data-request-decline="${escapeHtml(request.id)}">Decline</button>`
            : `<span class="at-request-status">Accepted</span><button type="button" class="at-request-accept" data-request-open="${escapeHtml(request.company_id)}">Open chat</button>`;
        return `<article class="at-request-card">
            <div><h3>${escapeHtml(company)} <span class="at-verified" title="Approved by AuratTech">✓ Verified</span></h3><p class="at-request-meta">${escapeHtml(meta)}</p><p>${escapeHtml(request.message)}</p></div>
            <div class="at-request-actions">${actions}</div>
        </article>`;
    }).join("");
}

async function answerRequest(id: string, status: "accepted" | "declined") {
    const { error } = await supabase
        .from("company_contact_requests")
        .update({ status, responded_at: new Date().toISOString() })
        .eq("id", id);
    if (error) {
        showToast(error.message, "error");
        return;
    }
    const request = requests.find(item => item.id === id);
    if (request) request.status = status;
    renderRequests();
    if (status === "accepted" && request) {
        showToast(`You can now chat with ${request.company_accounts?.company_name || "this company"}.`);
        chat?.addContacts([{ id: request.company_id, name: request.company_accounts?.company_name || "Company partner", subtitle: "Company partner" }]);
        await chat?.open(request.company_id);
    } else {
        showToast("Request declined. The company won't be able to message you.");
    }
}

function renderResults() {
    if (!search || !results) return;
    const term = search.value.trim().toLowerCase();
    if (!term) {
        results.hidden = true;
        return;
    }
    const matches = members.filter(member => `${member.full_name} ${member.current_role || ""} ${member.city || ""}`.toLowerCase().includes(term)).slice(0, 8);
    results.hidden = false;
    results.innerHTML = matches.length
        ? matches.map(member => `<button type="button" role="option" class="at-newchat-option" data-new-chat="${escapeHtml(member.id)}"><strong>${escapeHtml(member.full_name)}</strong><span>${escapeHtml([member.current_role, member.city].filter(Boolean).join(" · "))}</span></button>`).join("")
        : '<p class="at-newchat-none">No alumni match that name.</p>';
}

async function initMessages() {
    void hydratePortalHeader();
    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user || !chatRoot) return;

    const [memberResult, requestResult] = await Promise.all([
        supabase.from("profiles").select("id, full_name, current_role, city").eq("approval_status", "approved").eq("profile_completed", true).neq("id", user.id).order("full_name").limit(500),
        supabase.from("company_contact_requests").select("id, company_id, role_title, message, status, created_at, company_accounts(company_name, industry, website)").eq("alumni_id", user.id).order("created_at", { ascending: false })
    ]);
    members = (memberResult.data || []) as Member[];
    if (requestResult.error && pageAlert) {
        pageAlert.textContent = "Company requests aren't available yet. Ask the AuratTech team to run the latest database update.";
        pageAlert.hidden = false;
    }
    requests = (requestResult.data || []) as unknown as ContactRequest[];
    renderRequests();

    const acceptedCompanies: ChatContact[] = requests
        .filter(request => request.status === "accepted")
        .map(request => ({ id: request.company_id, name: request.company_accounts?.company_name || "Company partner", subtitle: "Company partner" }));

    chat = mountChat({
        root: chatRoot,
        userId: user.id,
        resolveContacts,
        extraContacts: acceptedCompanies,
        emptyText: "No conversations yet. Search for an alumna above to say hello."
    });

    const to = new URLSearchParams(window.location.search).get("to");
    if (to && to !== user.id) void chat.open(to);
}

requestsList?.addEventListener("click", event => {
    const target = event.target as Element;
    const accept = target.closest<HTMLElement>("[data-request-accept]");
    const decline = target.closest<HTMLElement>("[data-request-decline]");
    const open = target.closest<HTMLElement>("[data-request-open]");
    if (accept?.dataset.requestAccept) void answerRequest(accept.dataset.requestAccept, "accepted");
    if (decline?.dataset.requestDecline) void answerRequest(decline.dataset.requestDecline, "declined");
    if (open?.dataset.requestOpen) void chat?.open(open.dataset.requestOpen);
});

search?.addEventListener("input", renderResults);
search?.addEventListener("keydown", event => {
    if (event.key === "Escape" && results) results.hidden = true;
});
results?.addEventListener("click", event => {
    const option = (event.target as Element).closest<HTMLElement>("[data-new-chat]");
    const member = members.find(item => item.id === option?.dataset.newChat);
    if (!member || !search || !results) return;
    chat?.addContacts([memberContact(member)]);
    void chat?.open(member.id);
    search.value = "";
    results.hidden = true;
});

void initMessages().catch(error => {
    if (pageAlert) {
        pageAlert.textContent = error instanceof Error ? error.message : "Could not load your messages.";
        pageAlert.hidden = false;
    }
});
