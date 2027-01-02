import { supabase } from "../lib/supabaseClient";
import { routeGuard } from "../lib/routeGuard";
import { escapeHtml, formatDate, hydratePortalHeader, safeHttpUrl } from "../lib/portalData";
import { showToast, skeletonCards } from "../utils/feedback";

void routeGuard;

type PortalForm = {
    id: string;
    title: string;
    description: string;
    kind: "form" | "survey" | "application";
    url: string;
    deadline: string | null;
    status: "published" | "closed";
    created_at: string;
};

const KIND_LABEL: Record<PortalForm["kind"], string> = { form: "Form", survey: "Survey", application: "Application" };
const list = document.getElementById("formList");
const summary = document.getElementById("formSummary");
let forms: PortalForm[] = [];
let done = new Set<string>();
let filter = "all";
let userId = "";

function daysLeft(deadline: string | null): number | null {
    if (!deadline) return null;
    const end = new Date(`${deadline}T23:59:59`);
    return Math.ceil((end.getTime() - Date.now()) / 86_400_000);
}

function render() {
    if (!list) return;
    const open = forms.filter(form => form.status === "published" && (daysLeft(form.deadline) ?? 1) >= 0);
    const todo = open.filter(form => !done.has(form.id)).length;
    if (summary) summary.textContent = forms.length ? `${todo} still to do · ${done.size} completed` : "";
    const visible = forms.filter(form => filter === "all" || form.kind === filter);
    if (!visible.length) {
        list.innerHTML = `<div class="at-empty-card"><span aria-hidden="true">📋</span><h3>Nothing here yet</h3><p>New AuratTech forms and surveys will appear here as soon as they're shared.</p></div>`;
        return;
    }
    list.innerHTML = visible.map(form => {
        const left = daysLeft(form.deadline);
        const closed = form.status === "closed" || (left !== null && left < 0);
        const completed = done.has(form.id);
        const due = form.deadline
            ? closed ? "Closed" : left === 0 ? "Due today" : `Due ${formatDate(form.deadline, { dateStyle: "medium" })}${left !== null && left <= 3 ? ` · ${left} day${left === 1 ? "" : "s"} left` : ""}`
            : closed ? "Closed" : "No deadline";
        const url = safeHttpUrl(form.url);
        return `<article class="at-form-card is-${form.kind}${completed ? " is-done" : ""}${closed ? " is-closed" : ""}">
            <div class="at-form-top"><span class="at-kind-badge is-${form.kind}">${KIND_LABEL[form.kind]}</span><span class="at-form-due${left !== null && left <= 3 && !closed ? " is-urgent" : ""}">${escapeHtml(due)}</span></div>
            <h3>${escapeHtml(form.title)}</h3>
            ${form.description ? `<p>${escapeHtml(form.description)}</p>` : ""}
            <div class="at-form-actions">
                ${url && !closed ? `<a class="at-primary-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Open ${KIND_LABEL[form.kind].toLowerCase()} <span aria-hidden="true">↗</span><span class="sr-only"> (opens in a new tab)</span></a>` : ""}
                <button type="button" class="at-done-toggle" data-form-done="${escapeHtml(form.id)}" aria-pressed="${completed}">${completed ? "✓ Done" : "Mark as done"}</button>
            </div>
        </article>`;
    }).join("");
}

async function toggleDone(id: string) {
    const completed = done.has(id);
    const { error } = completed
        ? await supabase.from("form_completions").delete().eq("form_id", id).eq("user_id", userId)
        : await supabase.from("form_completions").insert({ form_id: id, user_id: userId });
    if (error) {
        showToast(error.message, "error");
        return;
    }
    if (completed) done.delete(id); else done.add(id);
    render();
    if (!completed) showToast("Marked as done. Thank you!");
}

async function initForms() {
    void hydratePortalHeader();
    if (list) list.innerHTML = skeletonCards(3, "is-form");
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return;
    userId = userData.user.id;
    const [formResult, doneResult] = await Promise.all([
        supabase.from("portal_forms").select("id, title, description, kind, url, deadline, status, created_at").order("created_at", { ascending: false }),
        supabase.from("form_completions").select("form_id").eq("user_id", userId)
    ]);
    if (formResult.error) {
        if (list) list.innerHTML = `<div class="at-empty-card"><h3>Forms aren't available yet</h3><p>${escapeHtml(formResult.error.message)}</p></div>`;
        return;
    }
    // Open forms first (soonest deadline on top), then closed ones.
    forms = ((formResult.data || []) as PortalForm[]).sort((a, b) => {
        const closedA = a.status === "closed" || (daysLeft(a.deadline) ?? 1) < 0;
        const closedB = b.status === "closed" || (daysLeft(b.deadline) ?? 1) < 0;
        if (closedA !== closedB) return closedA ? 1 : -1;
        return (a.deadline || "9999").localeCompare(b.deadline || "9999");
    });
    done = new Set(((doneResult.data || []) as { form_id: string }[]).map(row => row.form_id));
    render();
}

document.querySelectorAll<HTMLButtonElement>("[data-form-filter]").forEach(button => {
    button.addEventListener("click", () => {
        filter = button.dataset.formFilter || "all";
        document.querySelectorAll<HTMLButtonElement>("[data-form-filter]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
        render();
    });
});
list?.addEventListener("click", event => {
    const button = (event.target as Element).closest<HTMLElement>("[data-form-done]");
    if (button?.dataset.formDone) void toggleDone(button.dataset.formDone);
});

void initForms();
