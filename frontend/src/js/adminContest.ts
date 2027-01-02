import { supabase } from "../lib/supabaseClient";
import { escapeHtml, formatDate, safeHttpUrl } from "../lib/portalData";
import { showToast } from "../utils/feedback";

// Admin tabs for the contest features: Forms & Surveys, Company Partners
// (approvals) and reported private messages. admin.ts handles the tab
// switching and the admin route guard.

type PortalForm = { id: string; title: string; description: string; kind: string; url: string; deadline: string | null; status: string; created_at: string };
type Company = { id: string; company_name: string; website: string | null; industry: string | null; contact_name: string; contact_role: string | null; about: string; status: "pending" | "approved" | "rejected"; created_at: string };
type MessageReport = {
    id: string;
    reason: string;
    status: string;
    created_at: string;
    message_id: string;
    direct_messages: { id: string; body: string; sender_id: string; recipient_id: string; created_at: string } | null;
};

const formList = document.getElementById("adminFormList");
const companyList = document.getElementById("adminCompanyList");
const companyCounts = document.getElementById("companyCounts");
const companyNavCount = document.getElementById("pendingCompanyNavCount");
const reportList = document.getElementById("adminMessageReports");

let forms: PortalForm[] = [];
let companies: Company[] = [];
let reports: MessageReport[] = [];
let names = new Map<string, string>();

const STATUS_ORDER: Record<Company["status"], number> = { pending: 0, approved: 1, rejected: 2 };
const value = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null)?.value.trim() || "";

function setupMissing(list: HTMLElement | null, error: { message: string }) {
    if (list) list.innerHTML = `<div class="feature-item"><p>Run <code>supabase/contest-features.sql</code> in the Supabase SQL Editor to turn this on. (${escapeHtml(error.message)})</p></div>`;
}

function renderForms() {
    if (!formList) return;
    formList.innerHTML = forms.length ? forms.map(form => {
        const url = safeHttpUrl(form.url);
        const open = form.status === "published";
        return `<article class="feature-item">
            <div><h3>${escapeHtml(form.title)}</h3><p>${escapeHtml(form.kind[0].toUpperCase() + form.kind.slice(1))}${form.deadline ? ` · due ${escapeHtml(formatDate(form.deadline, { dateStyle: "medium" }))}` : ""}${url ? ` · <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Open link</a>` : ""}</p>${form.description ? `<p>${escapeHtml(form.description)}</p>` : ""}</div>
            <div class="feature-actions"><span class="feature-status ${open ? "pinned" : ""}">${open ? "Live" : "Closed"}</span><button type="button" data-form-toggle="${escapeHtml(form.id)}">${open ? "Close" : "Reopen"}</button><button type="button" data-form-delete="${escapeHtml(form.id)}">Delete</button></div>
        </article>`;
    }).join("") : '<div class="feature-item"><p>No forms shared yet. Add the first one above.</p></div>';
}

function renderCompanies() {
    const pending = companies.filter(company => company.status === "pending").length;
    if (companyNavCount) {
        companyNavCount.textContent = String(pending);
        companyNavCount.hidden = !pending;
    }
    if (companyCounts) {
        companyCounts.innerHTML = (["pending", "approved", "rejected"] as const)
            .map(status => `<span class="admin-count-chip ${status}">${companies.filter(company => company.status === status).length} ${status}</span>`).join("");
    }
    if (!companyList) return;
    const sorted = [...companies].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.created_at.localeCompare(a.created_at));
    companyList.innerHTML = sorted.length ? sorted.map(company => {
        const site = safeHttpUrl(company.website);
        const actions = company.status === "pending"
            ? `<button type="button" data-company-status="approved" data-company-id="${escapeHtml(company.id)}">Approve</button><button type="button" data-company-status="rejected" data-company-id="${escapeHtml(company.id)}">Reject</button>`
            : company.status === "approved"
                ? `<button type="button" data-company-status="rejected" data-company-id="${escapeHtml(company.id)}">Revoke access</button>`
                : `<button type="button" data-company-status="approved" data-company-id="${escapeHtml(company.id)}">Approve</button>`;
        return `<article class="feature-item">
            <div><h3>${escapeHtml(company.company_name)}</h3>
            <p>${escapeHtml([company.industry, [company.contact_name, company.contact_role].filter(Boolean).join(", ")].filter(Boolean).join(" · "))}${site ? ` · <a href="${escapeHtml(site)}" target="_blank" rel="noopener noreferrer">Website</a>` : ""}</p>
            ${company.about ? `<p>${escapeHtml(company.about)}</p>` : ""}
            <span class="feature-meta">Registered ${escapeHtml(formatDate(company.created_at, { dateStyle: "medium" }))}</span></div>
            <div class="feature-actions"><span class="feature-status ${company.status === "approved" ? "pinned" : ""}">${escapeHtml(company.status[0].toUpperCase() + company.status.slice(1))}</span>${actions}</div>
        </article>`;
    }).join("") : '<div class="feature-item"><p>No companies have registered yet. Share the Company Partners page with employers.</p></div>';
}

function renderReports() {
    if (!reportList) return;
    const open = reports.filter(report => report.status === "pending");
    reportList.innerHTML = open.length ? open.map(report => {
        const message = report.direct_messages;
        const from = message ? names.get(message.sender_id) || "Unknown sender" : "Deleted message";
        const to = message ? names.get(message.recipient_id) || "Unknown recipient" : "";
        return `<article class="feature-item">
            <div><h3>${escapeHtml(from)}${to ? ` → ${escapeHtml(to)}` : ""}</h3>
            <p class="admin-report-quote">“${escapeHtml(message?.body || "This message was already removed.")}”</p>
            <p><strong>Reason:</strong> ${escapeHtml(report.reason)}</p>
            <span class="feature-meta">Reported ${escapeHtml(formatDate(report.created_at, { dateStyle: "medium", timeStyle: "short" }))}</span></div>
            <div class="feature-actions">${message ? `<button type="button" data-report-remove="${escapeHtml(report.id)}" data-message-id="${escapeHtml(message.id)}">Remove message</button>` : ""}<button type="button" data-report-dismiss="${escapeHtml(report.id)}">Dismiss</button></div>
        </article>`;
    }).join("") : '<div class="feature-item"><p>No reported messages. 🎉</p></div>';
}

async function loadNames(ids: string[]) {
    const unique = [...new Set(ids)].filter(Boolean);
    if (!unique.length) return;
    const [profiles, companyRows] = await Promise.all([
        supabase.from("profiles").select("id, full_name").in("id", unique),
        supabase.from("company_accounts").select("id, company_name").in("id", unique)
    ]);
    ((profiles.data || []) as { id: string; full_name: string }[]).forEach(row => names.set(row.id, row.full_name));
    ((companyRows.data || []) as { id: string; company_name: string }[]).forEach(row => names.set(row.id, `${row.company_name} (company)`));
}

async function loadAll() {
    const { data: userData } = await supabase.auth.getUser();
    if (userData.user?.app_metadata?.role !== "admin") return;
    const [formResult, companyResult, reportResult] = await Promise.all([
        supabase.from("portal_forms").select("id, title, description, kind, url, deadline, status, created_at").order("created_at", { ascending: false }),
        supabase.from("company_accounts").select("id, company_name, website, industry, contact_name, contact_role, about, status, created_at").order("created_at", { ascending: false }),
        supabase.from("message_reports").select("id, reason, status, created_at, message_id, direct_messages(id, body, sender_id, recipient_id, created_at)").order("created_at", { ascending: false })
    ]);
    if (formResult.error) setupMissing(formList, formResult.error); else { forms = formResult.data as PortalForm[]; renderForms(); }
    if (companyResult.error) setupMissing(companyList, companyResult.error); else { companies = companyResult.data as Company[]; renderCompanies(); }
    if (reportResult.error) setupMissing(reportList, reportResult.error);
    else {
        reports = reportResult.data as unknown as MessageReport[];
        names = new Map();
        await loadNames(reports.flatMap(report => report.direct_messages ? [report.direct_messages.sender_id, report.direct_messages.recipient_id] : []));
        renderReports();
    }
}

document.getElementById("portalFormForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const url = safeHttpUrl(value("portalFormUrl"));
    if (!url) {
        showToast("Add a link that starts with https://", "error");
        return;
    }
    const { data, error } = await supabase.from("portal_forms").insert({
        title: value("portalFormTitle"),
        kind: value("portalFormKind") || "form",
        url,
        description: value("portalFormDescription"),
        deadline: value("portalFormDeadline") || null
    }).select("id, title, description, kind, url, deadline, status, created_at").single();
    if (error) {
        showToast(error.message, "error");
        return;
    }
    forms.unshift(data as PortalForm);
    renderForms();
    form.reset();
    showToast("Shared. Alumni can now find it under Forms & Surveys.");
});

formList?.addEventListener("click", async event => {
    const target = event.target as Element;
    const toggle = target.closest<HTMLElement>("[data-form-toggle]");
    const remove = target.closest<HTMLElement>("[data-form-delete]");
    if (toggle?.dataset.formToggle) {
        const form = forms.find(item => item.id === toggle.dataset.formToggle);
        if (!form) return;
        const status = form.status === "published" ? "closed" : "published";
        const { error } = await supabase.from("portal_forms").update({ status }).eq("id", form.id);
        if (error) return showToast(error.message, "error");
        form.status = status;
        renderForms();
    }
    if (remove?.dataset.formDelete) {
        if (!window.confirm("Delete this form from the portal? Alumni will no longer see it.")) return;
        const { error } = await supabase.from("portal_forms").delete().eq("id", remove.dataset.formDelete);
        if (error) return showToast(error.message, "error");
        forms = forms.filter(item => item.id !== remove.dataset.formDelete);
        renderForms();
    }
});

companyList?.addEventListener("click", async event => {
    const button = (event.target as Element).closest<HTMLElement>("[data-company-status]");
    if (!button?.dataset.companyId) return;
    const status = button.dataset.companyStatus as Company["status"];
    const { error } = await supabase.from("company_accounts").update({ status }).eq("id", button.dataset.companyId);
    if (error) return showToast(error.message, "error");
    const company = companies.find(item => item.id === button.dataset.companyId);
    if (company) company.status = status;
    renderCompanies();
    showToast(status === "approved" ? `${company?.company_name || "Company"} can now search alumni.` : `${company?.company_name || "Company"} no longer has access.`);
});

reportList?.addEventListener("click", async event => {
    const target = event.target as Element;
    const dismiss = target.closest<HTMLElement>("[data-report-dismiss]");
    const remove = target.closest<HTMLElement>("[data-report-remove]");
    const reportId = dismiss?.dataset.reportDismiss || remove?.dataset.reportRemove;
    if (!reportId) return;
    if (remove?.dataset.messageId) {
        if (!window.confirm("Remove this message for both people? This can't be undone.")) return;
        const { error } = await supabase.from("direct_messages").delete().eq("id", remove.dataset.messageId);
        if (error) return showToast(error.message, "error");
        // The report is removed with the message (on delete cascade).
        reports = reports.filter(report => report.id !== reportId);
        renderReports();
        showToast("Message removed.");
        return;
    }
    const { error } = await supabase.from("message_reports").update({ status: "dismissed" }).eq("id", reportId);
    if (error) return showToast(error.message, "error");
    const report = reports.find(item => item.id === reportId);
    if (report) report.status = "dismissed";
    renderReports();
});

void loadAll();
