import { supabase } from "../lib/supabaseClient";
import { escapeHtml, formatDate } from "../lib/portalData";
import { showToast, skeletonCards } from "../utils/feedback";

// Gigs & Skill-share Teams: the "Gigs & Teams" tab of Opportunities.
// opportunities.ts imports this module the first time the tab opens.

type Gig = { id: string; created_by: string; kind: "offer" | "request"; title: string; description: string; skills: string[]; budget: string; status: "open" | "closed"; created_at: string };
type Team = { id: string; created_by: string; title: string; description: string; needed_skills: string[]; fee: string; status: "open" | "full" | "closed"; created_at: string };
type TeamMember = { team_id: string; user_id: string; role: string; share_percent: number; status: "requested" | "accepted" | "declined" };

const gigList = document.getElementById("gigList");
const teamList = document.getElementById("teamList");
const gigSearch = document.getElementById("gigSearch") as HTMLInputElement | null;

let userId = "";
let gigs: Gig[] = [];
let teams: Team[] = [];
let members: TeamMember[] = [];
const names = new Map<string, string>();
let gigFilter = "all";

const value = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null)?.value.trim() || "";
const splitSkills = (text: string) => [...new Set(text.split(",").map(skill => skill.trim()).filter(Boolean))].slice(0, 8);
const nameOf = (id: string) => id === userId ? "You" : names.get(id) || "AuratTech alumna";
const SHARE_COLOURS = ["#E83488", "#58338A", "#FFC21A", "#9950F6", "#2EC4B6", "#FF6B3D"];

function setupMessage(error: { message: string }): string {
    return `<div class="at-empty-card"><h3>Not available yet</h3><p>Ask the AuratTech team to run the latest database update. (${escapeHtml(error.message)})</p></div>`;
}

async function loadNames(ids: string[]) {
    const missing = [...new Set(ids)].filter(id => id && !names.has(id));
    if (!missing.length) return;
    const { data } = await supabase.from("profiles").select("id, full_name").in("id", missing);
    ((data || []) as { id: string; full_name: string }[]).forEach(row => names.set(row.id, row.full_name));
}

// ---------- Gigs ----------
function renderGigs() {
    if (!gigList) return;
    const term = gigSearch?.value.trim().toLowerCase() || "";
    const visible = gigs.filter(gig =>
        (gig.status === "open" || gig.created_by === userId)
        && (gigFilter === "all" || gig.kind === gigFilter)
        && (!term || `${gig.title} ${gig.description} ${gig.skills.join(" ")}`.toLowerCase().includes(term)));
    if (!visible.length) {
        gigList.innerHTML = gigs.length
            ? '<div class="at-empty-card"><span aria-hidden="true">🔍</span><h3>No gigs match</h3><p>Try another skill or clear the filter.</p></div>'
            : '<div class="at-empty-card"><span aria-hidden="true">✨</span><h3>No gigs yet — be the first to share!</h3><p>Offer a service you are good at, or post work you need help with.</p></div>';
        return;
    }
    gigList.innerHTML = visible.map(gig => {
        const mine = gig.created_by === userId;
        return `<article class="at-gig-card is-${gig.kind}${gig.status === "closed" ? " is-closed" : ""}">
            <div class="at-gig-top"><span class="at-kind-badge is-${gig.kind}">${gig.kind === "offer" ? "Service offered" : "Work wanted"}</span>${gig.budget ? `<span class="at-gig-budget">${escapeHtml(gig.budget)}</span>` : ""}</div>
            <h3>${escapeHtml(gig.title)}</h3>
            ${gig.description ? `<p>${escapeHtml(gig.description)}</p>` : ""}
            ${gig.skills.length ? `<div class="at-skill-chips">${gig.skills.map(skill => `<span>${escapeHtml(skill)}</span>`).join("")}</div>` : ""}
            <div class="at-gig-foot">
                <span class="at-gig-by">${escapeHtml(nameOf(gig.created_by))} · ${escapeHtml(formatDate(gig.created_at, { dateStyle: "medium" }))}</span>
                ${mine
                    ? `<button type="button" class="at-ghost-btn" data-gig-toggle="${escapeHtml(gig.id)}">${gig.status === "open" ? "Mark as filled" : "Reopen"}</button>`
                    : `<a class="at-primary-link" href="messages.html?to=${encodeURIComponent(gig.created_by)}">Message <span aria-hidden="true">→</span></a>`}
            </div>
        </article>`;
    }).join("");
}

async function loadGigs() {
    if (gigList) gigList.innerHTML = skeletonCards(2, "is-gig");
    const { data, error } = await supabase.from("gig_listings").select("id, created_by, kind, title, description, skills, budget, status, created_at").order("created_at", { ascending: false }).limit(200);
    if (error) {
        if (gigList) gigList.innerHTML = setupMessage(error);
        return;
    }
    gigs = (data || []) as Gig[];
    await loadNames(gigs.map(gig => gig.created_by));
    renderGigs();
}

document.getElementById("gigForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const kind = (form.querySelector<HTMLInputElement>('input[name="gigKind"]:checked')?.value || "offer") as Gig["kind"];
    const { data, error } = await supabase.from("gig_listings").insert({
        created_by: userId,
        kind,
        title: value("gigTitle"),
        description: value("gigDescription"),
        skills: splitSkills(value("gigSkills")),
        budget: value("gigBudget")
    }).select("id, created_by, kind, title, description, skills, budget, status, created_at").single();
    if (error) return showToast(error.message, "error");
    gigs.unshift(data as Gig);
    form.reset();
    renderGigs();
    showToast(kind === "offer" ? "Your service is live. Alumni and approved companies can message you." : "Posted. Alumni with the right skills can message you.");
});

gigList?.addEventListener("click", async event => {
    const button = (event.target as Element).closest<HTMLElement>("[data-gig-toggle]");
    const gig = gigs.find(item => item.id === button?.dataset.gigToggle);
    if (!gig) return;
    const status = gig.status === "open" ? "closed" : "open";
    const { error } = await supabase.from("gig_listings").update({ status }).eq("id", gig.id);
    if (error) return showToast(error.message, "error");
    gig.status = status;
    renderGigs();
});

document.querySelectorAll<HTMLButtonElement>("[data-gig-filter]").forEach(button => {
    button.addEventListener("click", () => {
        gigFilter = button.dataset.gigFilter || "all";
        document.querySelectorAll<HTMLButtonElement>("[data-gig-filter]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
        renderGigs();
    });
});
gigSearch?.addEventListener("input", renderGigs);

// ---------- Skill-share teams ----------
function shareBar(accepted: TeamMember[]): string {
    const total = accepted.reduce((sum, member) => sum + member.share_percent, 0);
    const open = Math.max(0, 100 - total);
    const segments = accepted.map((member, index) => `<span style="width:${member.share_percent}%;background:${SHARE_COLOURS[index % SHARE_COLOURS.length]}" title="${escapeHtml(nameOf(member.user_id))}: ${member.share_percent}%"></span>`).join("");
    const legend = accepted.map((member, index) => `<li><span class="at-dot" style="background:${SHARE_COLOURS[index % SHARE_COLOURS.length]}" aria-hidden="true"></span>${escapeHtml(nameOf(member.user_id))}${member.role ? ` (${escapeHtml(member.role)})` : ""} · <strong>${member.share_percent}%</strong></li>`).join("");
    return `<div class="at-share" aria-label="Fee split">
        <div class="at-share-bar">${segments}${open ? `<span class="is-open" style="width:${open}%" title="Unassigned: ${open}%"></span>` : ""}</div>
        <ul class="at-share-legend">${legend}${open ? `<li><span class="at-dot is-open" aria-hidden="true"></span>Still open · <strong>${open}%</strong></li>` : ""}</ul>
    </div>`;
}

function renderTeams() {
    if (!teamList) return;
    const visible = teams.filter(team => team.status !== "closed" || team.created_by === userId);
    if (!visible.length) {
        teamList.innerHTML = '<div class="at-empty-card"><span aria-hidden="true">🤝</span><h3>No teams yet — start the first one!</h3><p>Got a gig that needs more than one skill? Start a team and set the fee split.</p></div>';
        return;
    }
    teamList.innerHTML = visible.map(team => {
        const teamMembers = members.filter(member => member.team_id === team.id);
        const accepted = teamMembers.filter(member => member.status === "accepted");
        const requests = teamMembers.filter(member => member.status === "requested");
        const mine = team.created_by === userId;
        const myRow = teamMembers.find(member => member.user_id === userId);
        const open = Math.max(0, 100 - accepted.reduce((sum, member) => sum + member.share_percent, 0));
        let action = "";
        if (mine) action = `<button type="button" class="at-ghost-btn" data-team-status="${escapeHtml(team.id)}">${team.status === "open" ? "Mark team as full" : "Reopen team"}</button>`;
        else if (myRow?.status === "requested") action = `<span class="at-request-status">Request sent</span><button type="button" class="at-ghost-btn" data-team-leave="${escapeHtml(team.id)}">Cancel</button>`;
        else if (myRow?.status === "accepted") action = `<span class="at-request-status">You're in</span><button type="button" class="at-ghost-btn" data-team-leave="${escapeHtml(team.id)}">Leave</button>`;
        else if (team.status === "open") action = `<form class="at-join-form" data-team-join="${escapeHtml(team.id)}"><label class="sr-only" for="join-${escapeHtml(team.id)}">Your role</label><input id="join-${escapeHtml(team.id)}" name="role" maxlength="80" placeholder="Your role, e.g. Designer" required><button type="submit" class="at-primary-btn">Ask to join</button></form>`;
        const requestRows = mine && requests.length ? `<div class="at-team-requests"><h4>Join requests</h4>${requests.map(request => `
            <form class="at-team-request" data-team-accept="${escapeHtml(team.id)}" data-user="${escapeHtml(request.user_id)}">
                <span><strong>${escapeHtml(nameOf(request.user_id))}</strong>${request.role ? ` · ${escapeHtml(request.role)}` : ""}</span>
                <label>Share (%)<input name="share" type="number" min="0" max="${open}" value="${Math.min(open, 25)}"></label>
                <button type="submit" class="at-primary-btn">Accept</button>
                <button type="button" class="at-ghost-btn" data-team-decline="${escapeHtml(team.id)}" data-user="${escapeHtml(request.user_id)}">Decline</button>
            </form>`).join("")}</div>` : "";
        return `<article class="at-team-card${team.status !== "open" ? " is-full" : ""}">
            <div class="at-gig-top"><span class="at-kind-badge is-team">${team.status === "open" ? "Looking for teammates" : team.status === "full" ? "Team full" : "Closed"}</span>${team.fee ? `<span class="at-gig-budget">${escapeHtml(team.fee)}</span>` : ""}</div>
            <h3>${escapeHtml(team.title)}</h3>
            ${team.description ? `<p>${escapeHtml(team.description)}</p>` : ""}
            ${team.needed_skills.length ? `<div class="at-skill-chips"><span class="at-chip-label">Needs</span>${team.needed_skills.map(skill => `<span>${escapeHtml(skill)}</span>`).join("")}</div>` : ""}
            ${shareBar(accepted)}
            ${requestRows}
            <div class="at-gig-foot"><span class="at-gig-by">Started by ${escapeHtml(nameOf(team.created_by))}</span><div class="at-team-actions">${action}${!mine ? `<a class="at-primary-link" href="messages.html?to=${encodeURIComponent(team.created_by)}">Message <span aria-hidden="true">→</span></a>` : ""}</div></div>
        </article>`;
    }).join("");
}

async function loadTeams() {
    if (teamList) teamList.innerHTML = skeletonCards(2, "is-team");
    const [teamResult, memberResult] = await Promise.all([
        supabase.from("skill_teams").select("id, created_by, title, description, needed_skills, fee, status, created_at").order("created_at", { ascending: false }).limit(100),
        supabase.from("skill_team_members").select("team_id, user_id, role, share_percent, status")
    ]);
    if (teamResult.error || memberResult.error) {
        if (teamList) teamList.innerHTML = setupMessage((teamResult.error || memberResult.error)!);
        return;
    }
    teams = (teamResult.data || []) as Team[];
    members = (memberResult.data || []) as TeamMember[];
    await loadNames([...teams.map(team => team.created_by), ...members.map(member => member.user_id)]);
    renderTeams();
}

document.getElementById("teamForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const share = Math.min(100, Math.max(0, Number(value("teamShare")) || 0));
    const { data, error } = await supabase.from("skill_teams").insert({
        created_by: userId,
        title: value("teamTitle"),
        description: value("teamDescription"),
        needed_skills: splitSkills(value("teamSkills")),
        fee: value("teamFee")
    }).select("id, created_by, title, description, needed_skills, fee, status, created_at").single();
    if (error) return showToast(error.message, "error");
    const team = data as Team;
    const owner: TeamMember = { team_id: team.id, user_id: userId, role: value("teamRole"), share_percent: share, status: "accepted" };
    const { error: memberError } = await supabase.from("skill_team_members").insert(owner);
    if (memberError) showToast(memberError.message, "error"); else members.push(owner);
    teams.unshift(team);
    form.reset();
    renderTeams();
    showToast("Team started. Alumni can now ask to join.");
});

teamList?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    if (form.dataset.teamJoin) {
        const row: TeamMember = { team_id: form.dataset.teamJoin, user_id: userId, role: String(new FormData(form).get("role") || "").trim(), share_percent: 0, status: "requested" };
        const { error } = await supabase.from("skill_team_members").insert(row);
        if (error) return showToast(error.message, "error");
        members.push(row);
        renderTeams();
        showToast("Request sent. The team lead will set your share when they accept.");
    }
    if (form.dataset.teamAccept && form.dataset.user) {
        const share = Number(new FormData(form).get("share")) || 0;
        const { error } = await supabase.from("skill_team_members").update({ status: "accepted", share_percent: share }).eq("team_id", form.dataset.teamAccept).eq("user_id", form.dataset.user);
        if (error) return showToast(error.message.includes("100") ? "Shares can't add up to more than 100%." : error.message, "error");
        const member = members.find(item => item.team_id === form.dataset.teamAccept && item.user_id === form.dataset.user);
        if (member) Object.assign(member, { status: "accepted", share_percent: share });
        renderTeams();
    }
});

teamList?.addEventListener("click", async event => {
    const target = event.target as Element;
    const decline = target.closest<HTMLElement>("[data-team-decline]");
    const leave = target.closest<HTMLElement>("[data-team-leave]");
    const statusButton = target.closest<HTMLElement>("[data-team-status]");
    if (decline?.dataset.teamDecline && decline.dataset.user) {
        const { error } = await supabase.from("skill_team_members").update({ status: "declined" }).eq("team_id", decline.dataset.teamDecline).eq("user_id", decline.dataset.user);
        if (error) return showToast(error.message, "error");
        const member = members.find(item => item.team_id === decline.dataset.teamDecline && item.user_id === decline.dataset.user);
        if (member) member.status = "declined";
        renderTeams();
    }
    if (leave?.dataset.teamLeave) {
        const { error } = await supabase.from("skill_team_members").delete().eq("team_id", leave.dataset.teamLeave).eq("user_id", userId);
        if (error) return showToast(error.message, "error");
        members = members.filter(item => !(item.team_id === leave.dataset.teamLeave && item.user_id === userId));
        renderTeams();
    }
    if (statusButton?.dataset.teamStatus) {
        const team = teams.find(item => item.id === statusButton.dataset.teamStatus);
        if (!team) return;
        const status = team.status === "open" ? "full" : "open";
        const { error } = await supabase.from("skill_teams").update({ status }).eq("id", team.id);
        if (error) return showToast(error.message, "error");
        team.status = status;
        renderTeams();
    }
});

// ---------- Tabs ----------
const tabs = [document.getElementById("tabGigs"), document.getElementById("tabTeams")].filter(Boolean) as HTMLButtonElement[];
function selectTab(tab: HTMLButtonElement) {
    tabs.forEach(item => {
        const selected = item === tab;
        item.setAttribute("aria-selected", String(selected));
        item.tabIndex = selected ? 0 : -1;
        const panel = document.getElementById(item.getAttribute("aria-controls") || "");
        if (panel) panel.hidden = !selected;
    });
    history.replaceState(null, "", tab.id === "tabTeams" ? "#teams" : "#gigs");
}
export function showTeamsTab() {
    if (tabs[1]) selectTab(tabs[1]);
}
tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", event => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        const next = tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
        next.focus();
        selectTab(next);
    });
});
if (window.location.hash === "#teams" && tabs[1]) selectTab(tabs[1]);

let started = false;
export async function initGigs() {
    if (started) return;
    started = true;
    const { data } = await supabase.auth.getUser();
    if (!data.user) return;
    userId = data.user.id;
    await Promise.all([loadGigs(), loadTeams()]);
}
