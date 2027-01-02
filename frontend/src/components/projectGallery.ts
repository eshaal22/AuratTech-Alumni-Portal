import { supabase } from "../lib/supabaseClient";
import { escapeHtml, safeHttpUrl } from "../lib/portalData";
import { isSampleId, SAMPLE_PROJECTS, shouldShowSamples } from "../lib/sampleContent";
import { toSkillList } from "./skillTagInput";

// Read-only project cards for the Community "Projects" tab and the
// "My projects" block on My Profile. Submitting and editing stay on
// project-showcase.html (linked as #submit and #mine).

export type GalleryProject = {
    id: string;
    created_by: string;
    title: string;
    body: string;
    status: "published" | "pending" | "approved" | "rejected";
    metadata: Record<string, unknown>;
    created_at: string;
};

const COLUMNS = "id, created_by, title, body, status, metadata, created_at";
const REPO_HOSTS = ["github.com", "gitlab.com", "bitbucket.org", "huggingface.co"];
const STATUS_LABEL: Record<GalleryProject["status"], string> = { approved: "Approved", published: "Approved", pending: "Pending review", rejected: "Needs changes" };

const text = (project: GalleryProject, key: string) => {
    const value = project.metadata?.[key];
    return typeof value === "string" ? value : "";
};

export function projectTech(project: GalleryProject): string[] {
    return toSkillList(project.metadata?.tech_stack);
}

function repoLink(value: string): string {
    const safe = safeHttpUrl(value);
    if (!safe) return "";
    try {
        const url = new URL(safe);
        const host = url.hostname.replace(/^www\./, "").toLowerCase();
        return url.protocol === "https:" && REPO_HOSTS.includes(host) && url.pathname.split("/").filter(Boolean).length >= 1 ? safe : "";
    } catch {
        return "";
    }
}

function initials(title: string): string {
    return title.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]?.toUpperCase()).join("") || "AT";
}

/** Approved projects, topped up with labelled samples while the gallery is sparse. */
export async function loadGalleryProjects(): Promise<{ projects: GalleryProject[]; error: string }> {
    const { data, error } = await supabase.from("portal_content").select(COLUMNS).eq("type", "project").eq("status", "approved").order("created_at", { ascending: false });
    const approved = (data || []) as GalleryProject[];
    if (error) return { projects: [], error: error.message };
    return { projects: shouldShowSamples(approved.length) ? [...approved, ...(SAMPLE_PROJECTS as GalleryProject[])] : approved, error: "" };
}

export async function loadOwnProjects(userId: string): Promise<{ projects: GalleryProject[]; error: string }> {
    const { data, error } = await supabase.from("portal_content").select(COLUMNS).eq("type", "project").eq("created_by", userId).order("created_at", { ascending: false });
    return { projects: (data || []) as GalleryProject[], error: error?.message || "" };
}

export function projectCardMarkup(project: GalleryProject, options: { showStatus?: boolean; editLink?: boolean } = {}): string {
    const title = project.title || "Alumni Project";
    const sample = isSampleId(project.id);
    const author = text(project, "author_name") || "AuratTech Alumna";
    const live = safeHttpUrl(text(project, "live_link"));
    const repo = repoLink(text(project, "github_link"));
    const cover = safeHttpUrl(text(project, "cover_image_url"));
    const tags = projectTech(project);
    const status = STATUS_LABEL[project.status] ? project.status : "pending";
    const badge = sample
        ? '<span class="project-status-badge sample">Sample</span>'
        : options.showStatus ? `<span class="project-status-badge ${escapeHtml(status === "published" ? "approved" : status)}">${escapeHtml(STATUS_LABEL[status])}</span>` : "";
    return `
        <article class="project-card${sample ? " is-sample" : ""}" data-project-id="${escapeHtml(project.id)}">
            <div class="project-card-cover">
                <span class="project-card-mark" aria-hidden="true">${escapeHtml(initials(title))}</span>
                ${cover && !sample ? `<img src="${escapeHtml(cover)}" alt="${escapeHtml(title)} cover image" loading="lazy" referrerpolicy="no-referrer">` : ""}
                ${badge}
            </div>
            <div class="project-card-body">
                <h3>${escapeHtml(title)}</h3>
                <span class="project-card-author">By ${escapeHtml(author)}</span>
                <p class="project-card-desc">${escapeHtml(project.body)}</p>
                ${tags.length ? `<ul class="project-stack" aria-label="Tech stack">${tags.map(tag => `<li>${escapeHtml(tag)}</li>`).join("")}</ul>` : ""}
            </div>
            <div class="project-card-footer">
                ${sample ? '<span class="project-btn sample-note">Sample project for demo purposes</span>' : ""}
                ${live && !sample ? `<a class="project-btn live" href="${escapeHtml(live)}" target="_blank" rel="noopener noreferrer" aria-label="Open live version of ${escapeHtml(title)}">Live ↗</a>` : ""}
                ${repo && !sample ? `<a class="project-btn github" href="${escapeHtml(repo)}" target="_blank" rel="noopener noreferrer" aria-label="Open the code for ${escapeHtml(title)}">GitHub</a>` : ""}
                ${options.editLink && !sample ? `<a class="project-btn edit" href="project-showcase.html#mine" aria-label="Edit ${escapeHtml(title)} in Project Showcase">Edit</a>` : ""}
            </div>
        </article>`;
}
