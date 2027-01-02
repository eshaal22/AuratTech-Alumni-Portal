import { supabase } from "../lib/supabaseClient";
import { escapeHtml, safeHttpUrl } from "../lib/portalData";
import { ChatContact, ChatController, mountChat } from "../components/chatPanel";
import { showToast, skeletonCards } from "../utils/feedback";

// Company Partners page: company sign-in and registration, the approval
// wait, talent search, connection requests and messages. It uses its own
// sign-in so alumni sign-in (login.ts) and the alumni route guard stay as
// they are. Database rules make sure only approved companies can search
// and that they can message an alumna only after she accepts.

type Company = { id: string; company_name: string; status: "pending" | "approved" | "rejected" };
type Alumna = {
    id: string;
    full_name: string;
    city: string | null;
    fellowship_track: string | null;
    current_role: string | null;
    work_mode: string | null;
    skills: string[] | null;
    bio: string | null;
    open_to: string[] | null;
};
type SentRequest = { id: string; alumni_id: string; role_title: string; message: string; status: "pending" | "accepted" | "declined"; created_at: string };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
const value = (id: string) => ($<HTMLInputElement>(id)?.value || "").trim();

const authSection = $("companyAuth");
const statusSection = $("companyStatus");
const appSection = $("companyApp");
const alertBox = $("companyAlert");
const who = $("companyWho");
const signOutButton = $<HTMLButtonElement>("companySignOut");
const alumniLink = $("alumniLink");
const talentList = $("talentList");
const requestList = $("requestList");
const requestDialog = $<HTMLDialogElement>("requestDialog");

let userId = "";
let alumni: Alumna[] = [];
let requests: SentRequest[] = [];
let requestTarget = "";
let chat: ChatController | null = null;

function showAlert(text: string) {
    if (!alertBox) return;
    alertBox.textContent = text;
    alertBox.hidden = !text;
}

function show(section: "auth" | "status" | "app") {
    if (authSection) authSection.hidden = section !== "auth";
    if (statusSection) statusSection.hidden = section !== "status";
    if (appSection) appSection.hidden = section !== "app";
    const signedIn = section !== "auth";
    if (signOutButton) signOutButton.hidden = !signedIn;
    if (alumniLink) alumniLink.hidden = signedIn;
    if (who) who.hidden = !signedIn;
}

function showStatus(icon: string, title: string, text: string) {
    if (statusSection) statusSection.innerHTML = `<span aria-hidden="true">${icon}</span><h2>${escapeHtml(title)}</h2><p>${escapeHtml(text)}</p>`;
    show("status");
}

function bindTabs(ids: string[]) {
    const tabs = ids.map(id => $<HTMLButtonElement>(id)).filter(Boolean) as HTMLButtonElement[];
    const select = (tab: HTMLButtonElement) => tabs.forEach(item => {
        const selected = item === tab;
        item.setAttribute("aria-selected", String(selected));
        item.tabIndex = selected ? 0 : -1;
        const panel = $(item.getAttribute("aria-controls") || "");
        if (panel) panel.hidden = !selected;
    });
    tabs.forEach((tab, index) => {
        tab.addEventListener("click", () => select(tab));
        tab.addEventListener("keydown", event => {
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
            const next = tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
            next.focus();
            select(next);
        });
    });
    return select;
}
bindTabs(["tabSignIn", "tabRegister"]);
const selectAppTab = bindTabs(["tabTalent", "tabRequests", "tabChat"]);

// ---------- Talent search ----------
function fillSelect(id: string, values: (string | null)[]) {
    const select = $<HTMLSelectElement>(id);
    if (!select) return;
    [...new Set(values.map(item => (item || "").trim()).filter(Boolean))].sort().forEach(item => {
        const option = document.createElement("option");
        option.value = item;
        option.textContent = item;
        select.append(option);
    });
}

function renderTalent() {
    if (!talentList) return;
    const term = value("talentSearch").toLowerCase();
    const city = value("talentCity");
    const track = value("talentTrack");
    const matches = alumni.filter(person =>
        (!city || person.city === city)
        && (!track || person.fellowship_track === track)
        && (!term || `${person.full_name} ${person.current_role || ""} ${(person.skills || []).join(" ")} ${person.bio || ""}`.toLowerCase().includes(term)));
    const summary = $("talentSummary");
    if (summary) summary.textContent = `${matches.length} alumna${matches.length === 1 ? "" : "e"} found`;
    if (!matches.length) {
        talentList.innerHTML = '<div class="at-empty-card"><span aria-hidden="true">🔍</span><h3>No matches yet</h3><p>Try a broader skill or clear a filter.</p></div>';
        return;
    }
    talentList.innerHTML = matches.map(person => {
        const request = requests.find(item => item.alumni_id === person.id);
        const openTo = (person.open_to || []).filter(Boolean);
        const action = !request
            ? `<button type="button" class="at-primary-btn" data-request="${escapeHtml(person.id)}">Invite to connect</button>`
            : request.status === "accepted"
                ? `<button type="button" class="at-primary-btn" data-chat="${escapeHtml(person.id)}">Open chat</button>`
                : `<span class="at-request-status">${request.status === "pending" ? "Request sent" : "Not available"}</span>`;
        return `<article class="at-talent-card">
            <div class="at-talent-head"><span class="at-chat-avatar" aria-hidden="true">${escapeHtml((person.full_name || "A").split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase())}</span><div><h3>${escapeHtml(person.full_name)}</h3><p>${escapeHtml([person.current_role, person.city].filter(Boolean).join(" · "))}</p></div></div>
            ${person.fellowship_track ? `<p class="at-talent-track">${escapeHtml(person.fellowship_track)}${person.work_mode ? ` · ${escapeHtml(person.work_mode)}` : ""}</p>` : ""}
            ${person.bio ? `<p class="at-talent-bio">${escapeHtml(person.bio.slice(0, 180))}${person.bio.length > 180 ? "…" : ""}</p>` : ""}
            ${(person.skills || []).length ? `<div class="at-skill-chips">${(person.skills || []).slice(0, 6).map(skill => `<span>${escapeHtml(skill)}</span>`).join("")}</div>` : ""}
            ${openTo.length ? `<p class="at-talent-open">Open to: ${escapeHtml(openTo.join(", "))}</p>` : ""}
            <div class="at-gig-foot">${action}</div>
        </article>`;
    }).join("");
}

// ---------- Requests ----------
function renderRequests() {
    if (!requestList) return;
    if (!requests.length) {
        requestList.innerHTML = '<div class="at-empty-card"><span aria-hidden="true">✉️</span><h3>No requests yet</h3><p>Find someone in Talent search and invite her to connect.</p></div>';
        return;
    }
    const nameOf = (id: string) => alumni.find(person => person.id === id)?.full_name || "AuratTech alumna";
    requestList.innerHTML = requests.map(request => `<article class="at-request-card">
        <div><h3>${escapeHtml(nameOf(request.alumni_id))}</h3><p class="at-request-meta">${escapeHtml(request.role_title)}</p><p>${escapeHtml(request.message)}</p></div>
        <div class="at-request-actions">${request.status === "accepted"
            ? `<span class="at-request-status is-accepted">Accepted</span><button type="button" class="at-request-accept" data-chat="${escapeHtml(request.alumni_id)}">Open chat</button>`
            : request.status === "pending"
                ? `<span class="at-request-status">Waiting for reply</span><button type="button" class="at-request-decline" data-withdraw="${escapeHtml(request.id)}">Withdraw</button>`
                : '<span class="at-request-status">Declined</span>'}</div>
    </article>`).join("");
}

function acceptedContacts(): ChatContact[] {
    return requests.filter(request => request.status === "accepted").map(request => {
        const person = alumni.find(item => item.id === request.alumni_id);
        return { id: request.alumni_id, name: person?.full_name || "AuratTech alumna", subtitle: request.role_title };
    });
}

async function openChat(alumnaId: string) {
    selectAppTab($<HTMLButtonElement>("tabChat")!);
    await chat?.open(alumnaId);
}

async function loadApp(company: Company) {
    if (who) who.textContent = company.company_name;
    show("app");
    if (talentList) talentList.innerHTML = skeletonCards(3, "is-alumni");
    const [people, sent] = await Promise.all([
        supabase.from("profiles").select("id, full_name, city, fellowship_track, current_role, work_mode, skills, bio, open_to").eq("approval_status", "approved").eq("profile_completed", true).order("full_name").limit(1000),
        supabase.from("company_contact_requests").select("id, alumni_id, role_title, message, status, created_at").eq("company_id", userId).order("created_at", { ascending: false })
    ]);
    if (people.error) showAlert(people.error.message);
    alumni = (people.data || []) as Alumna[];
    requests = (sent.data || []) as SentRequest[];
    fillSelect("talentCity", alumni.map(person => person.city));
    fillSelect("talentTrack", alumni.map(person => person.fellowship_track));
    renderTalent();
    renderRequests();
    chat = mountChat({
        root: $("companyChat")!,
        userId,
        extraContacts: acceptedContacts(),
        emptyText: "Once an alumna accepts your request, your chat appears here.",
        resolveContacts: async ids => alumni.filter(person => ids.includes(person.id)).map(person => ({ id: person.id, name: person.full_name, subtitle: person.current_role || "" }))
    });
}

// ---------- Session ----------
async function route() {
    showAlert("");
    const { data } = await supabase.auth.getUser();
    const user = data.user;
    if (!user) {
        show("auth");
        return;
    }
    userId = user.id;
    if (user.app_metadata?.role === "admin") {
        showStatus("🔑", "You're signed in as an AuratTech admin", "Company approvals are in the admin panel under Company Partners.");
        return;
    }
    const [{ data: profile }, companyResult] = await Promise.all([
        supabase.from("profiles").select("id").eq("id", user.id).maybeSingle(),
        supabase.from("company_accounts").select("id, company_name, status").eq("id", user.id).maybeSingle<Company>()
    ]);
    if (profile) {
        showStatus("🌸", "This page is for company partners", "You're signed in with an alumni account. Head back to your dashboard to see opportunities and messages.");
        if (statusSection) statusSection.insertAdjacentHTML("beforeend", '<a class="at-primary-link" href="dashboard.html">Go to your dashboard →</a>');
        return;
    }
    if (companyResult.error) {
        showStatus("⚙️", "Company partners aren't open yet", "The AuratTech team is finishing the setup. Please try again soon.");
        return;
    }
    let company = companyResult.data;
    // First sign-in after confirming the email: create the company record from sign-up details.
    const meta = user.user_metadata || {};
    if (!company && meta.account_type === "company") {
        const { data: created, error } = await supabase.from("company_accounts").insert({
            id: user.id,
            company_name: String(meta.company_name || "").slice(0, 120),
            website: safeHttpUrl(meta.website) || null,
            industry: String(meta.industry || "") || null,
            contact_name: String(meta.contact_name || ""),
            contact_role: String(meta.contact_role || "") || null,
            about: String(meta.about || "").slice(0, 1000)
        }).select("id, company_name, status").single<Company>();
        if (error) {
            showAlert(error.message);
            show("auth");
            return;
        }
        company = created;
    }
    if (!company) {
        showStatus("❓", "No company account found", "This sign-in isn't linked to a company. Register your company to request access.");
        return;
    }
    if (who) who.textContent = company.company_name;
    if (company.status === "pending") {
        showStatus("⏳", `Thanks, ${company.company_name}!`, "The AuratTech team is reviewing your company. Once you're approved, you can search alumni profiles here.");
        return;
    }
    if (company.status === "rejected") {
        showStatus("🔒", "Access not approved", "Your company doesn't have access right now. Contact the AuratTech team if you think this is a mistake.");
        return;
    }
    await loadApp(company);
}

$("companySignInForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const button = (event.currentTarget as HTMLFormElement).querySelector<HTMLButtonElement>("button[type=submit]");
    if (button) button.disabled = true;
    const { error } = await supabase.auth.signInWithPassword({ email: value("signInEmail"), password: $<HTMLInputElement>("signInPassword")?.value || "" });
    if (button) button.disabled = false;
    if (error) return showAlert(error.message);
    await route();
});

$("companyRegisterForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const button = form.querySelector<HTMLButtonElement>("button[type=submit]");
    const details = {
        account_type: "company",
        company_name: value("regCompany"),
        website: value("regWebsite"),
        industry: value("regIndustry"),
        contact_name: value("regContact"),
        contact_role: value("regRole"),
        about: value("regAbout")
    };
    if (button) button.disabled = true;
    const { data, error } = await supabase.auth.signUp({
        email: value("regEmail"),
        password: $<HTMLInputElement>("regPassword")?.value || "",
        options: { data: details, emailRedirectTo: `${window.location.origin}/company.html` }
    });
    if (button) button.disabled = false;
    if (error) return showAlert(error.message);
    if (!data.session) {
        form.reset();
        showStatus("📧", "Check your inbox", "We sent you a link to confirm your email. After confirming, sign in here and your company goes to the AuratTech team for review.");
        return;
    }
    await route();
});

signOutButton?.addEventListener("click", async () => {
    await supabase.auth.signOut();
    window.location.reload();
});

["talentSearch", "talentCity", "talentTrack"].forEach(id => $(id)?.addEventListener(id === "talentSearch" ? "input" : "change", renderTalent));

document.addEventListener("click", async event => {
    const target = event.target as Element;
    const invite = target.closest<HTMLElement>("[data-request]");
    const chatButton = target.closest<HTMLElement>("[data-chat]");
    const withdraw = target.closest<HTMLElement>("[data-withdraw]");
    if (invite?.dataset.request) {
        requestTarget = invite.dataset.request;
        const name = $("requestName");
        if (name) name.textContent = alumni.find(person => person.id === requestTarget)?.full_name.split(" ")[0] || "this alumna";
        ($("requestForm") as HTMLFormElement | null)?.reset();
        requestDialog?.showModal();
    }
    if (chatButton?.dataset.chat) await openChat(chatButton.dataset.chat);
    if (withdraw?.dataset.withdraw) {
        const { error } = await supabase.from("company_contact_requests").delete().eq("id", withdraw.dataset.withdraw);
        if (error) return showToast(error.message, "error");
        requests = requests.filter(request => request.id !== withdraw.dataset.withdraw);
        renderRequests();
        renderTalent();
    }
});

$("requestCancel")?.addEventListener("click", () => requestDialog?.close());
$("requestForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const { data, error } = await supabase.from("company_contact_requests").insert({
        company_id: userId,
        alumni_id: requestTarget,
        role_title: value("requestRole"),
        message: value("requestMessage")
    }).select("id, alumni_id, role_title, message, status, created_at").single();
    if (error) return showToast(error.code === "23505" ? "You've already invited her." : error.message, "error");
    requests.unshift(data as SentRequest);
    requestDialog?.close();
    renderTalent();
    renderRequests();
    showToast("Request sent. She'll see it in her Messages.");
});

void route();
