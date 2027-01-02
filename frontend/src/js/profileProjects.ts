import { supabase } from "../lib/supabaseClient";
import { escapeHtml, safeHttpUrl } from "../lib/portalData";
import { GalleryProject, loadOwnProjects, projectTech } from "../components/projectGallery";

// "My projects" block on My Profile (edit mode). Project Showcase keeps the
// full submit and edit flow; this block lists her projects and links there.

const STATUS: Record<GalleryProject["status"], [string, string]> = {
    approved: ["Live in Community", "is-approved"],
    published: ["Live in Community", "is-approved"],
    pending: ["Pending review", "is-pending"],
    rejected: ["Needs changes", "is-rejected"]
};

async function initProfileProjects() {
    const block = document.getElementById("myProjectsBlock");
    const list = document.getElementById("myProjectsList");
    if (!block || !list || new URLSearchParams(window.location.search).get("mode") !== "edit") return;
    const { data } = await supabase.auth.getUser();
    if (!data.user) return;
    block.hidden = false;
    const { projects, error } = await loadOwnProjects(data.user.id);
    if (error) {
        list.innerHTML = `<p class="pf-projects-empty">${escapeHtml(error)}</p>`;
        return;
    }
    const count = document.getElementById("myProjectsCount");
    if (count) count.textContent = String(projects.length);
    list.innerHTML = projects.length ? projects.map(project => {
        const [label, tone] = STATUS[project.status] || STATUS.pending;
        const live = safeHttpUrl(project.metadata?.live_link);
        const tech = projectTech(project).slice(0, 4);
        return `<li class="pf-project">
            <div class="pf-project-main">
                <strong>${escapeHtml(project.title || "Untitled project")}</strong>
                ${tech.length ? `<span class="pf-project-tech">${tech.map(tag => escapeHtml(tag)).join(" · ")}</span>` : ""}
            </div>
            <span class="pf-project-status ${tone}">${label}</span>
            ${live ? `<a class="pf-project-link" href="${escapeHtml(live)}" target="_blank" rel="noopener noreferrer">Live ↗<span class="sr-only"> (opens in a new tab)</span></a>` : ""}
        </li>`;
    }).join("") : '<li class="pf-projects-empty">No projects yet. Share one and it will appear in Community once an admin approves it.</li>';
}

void initProfileProjects();
