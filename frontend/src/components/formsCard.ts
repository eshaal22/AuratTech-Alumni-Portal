import { supabase } from "../lib/supabaseClient";
import { escapeHtml, formatDate, safeHttpUrl } from "../lib/portalData";
import { showToast } from "../utils/feedback";

// Compact "Forms & Surveys" card on Home: the next open forms she hasn't
// done yet, soonest deadline first. The full list stays on forms.html.

type FormRow = { id: string; title: string; kind: "form" | "survey" | "application"; url: string; deadline: string | null; status: string };
const KIND: Record<FormRow["kind"], string> = { form: "Form", survey: "Survey", application: "Application" };

function daysLeft(deadline: string | null): number | null {
    if (!deadline) return null;
    return Math.ceil((new Date(`${deadline}T23:59:59`).getTime() - Date.now()) / 86_400_000);
}

export async function renderFormsCard(userId: string): Promise<void> {
    const card = document.getElementById("homeFormsCard");
    const list = document.getElementById("homeFormsList");
    if (!card || !list) return;
    const [forms, done] = await Promise.all([
        supabase.from("portal_forms").select("id, title, kind, url, deadline, status").eq("status", "published"),
        supabase.from("form_completions").select("form_id").eq("user_id", userId)
    ]);
    if (forms.error) {
        card.hidden = true; // Forms aren't set up in this database yet.
        return;
    }
    const completed = new Set(((done.data || []) as { form_id: string }[]).map(row => row.form_id));
    const open = ((forms.data || []) as FormRow[])
        .filter(form => (daysLeft(form.deadline) ?? 1) >= 0)
        .sort((a, b) => (a.deadline || "9999").localeCompare(b.deadline || "9999"));
    const todo = open.filter(form => !completed.has(form.id));
    const count = document.getElementById("homeFormsCount");
    if (count) {
        count.textContent = String(todo.length);
        count.hidden = !todo.length;
    }
    card.hidden = false;
    if (!todo.length) {
        list.innerHTML = `<li class="at-home-form is-clear"><span aria-hidden="true">🎉</span> ${open.length ? "You're all caught up. Thank you!" : "No open forms right now. New ones will show up here."}</li>`;
        return;
    }
    list.innerHTML = todo.slice(0, 3).map(form => {
        const left = daysLeft(form.deadline);
        const url = safeHttpUrl(form.url);
        const due = form.deadline ? (left === 0 ? "Due today" : left !== null && left <= 3 ? `${left} day${left === 1 ? "" : "s"} left` : `Due ${formatDate(form.deadline, { day: "numeric", month: "short" })}`) : "No deadline";
        return `<li class="at-home-form">
            <span class="at-kind-badge is-${form.kind}">${KIND[form.kind]}</span>
            <span class="at-home-form-title">${escapeHtml(form.title)}</span>
            <span class="at-form-due${left !== null && left <= 3 ? " is-urgent" : ""}">${escapeHtml(due)}</span>
            <span class="at-home-form-actions">
                ${url ? `<a class="at-primary-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Open <span aria-hidden="true">↗</span><span class="sr-only"> ${escapeHtml(form.title)} (opens in a new tab)</span></a>` : ""}
                <button type="button" class="at-done-toggle" data-home-form-done="${escapeHtml(form.id)}" aria-pressed="false">Mark as done</button>
            </span>
        </li>`;
    }).join("");
    list.onclick = async event => {
        const button = (event.target as Element).closest<HTMLButtonElement>("[data-home-form-done]");
        if (!button?.dataset.homeFormDone) return;
        button.disabled = true;
        const { error } = await supabase.from("form_completions").insert({ form_id: button.dataset.homeFormDone, user_id: userId });
        if (error) {
            button.disabled = false;
            showToast(error.message, "error");
            return;
        }
        showToast("Marked as done. Thank you!");
        await renderFormsCard(userId);
    };
}
