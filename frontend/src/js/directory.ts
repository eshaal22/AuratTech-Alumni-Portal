import { supabase } from "../lib/supabaseClient";
import { routeGuard } from "../lib/routeGuard";
import { escapeHtml, hydratePortalHeader, safeHttpUrl } from "../lib/portalData";
import { MatchProfile, scoreMatch } from "../utils/aiHelpers";
import { skeletonCards } from "../utils/feedback";

void routeGuard;

type AlumniProfile = {
    id: string;
    full_name: string;
    university: string | null;
    city: string | null;
    cluster: string | null;
    fellowship_track: string | null;
    current_role: string | null;
    skills: string[] | null;
    bio: string | null;
    linkedin_url: string | null;
    work_mode: string | null;
    open_to: string[] | null;
};

type AlumniRecord = {
    id: string;
    fullName: string;
    role: string;
    university: string;
    city: string;
    cluster: string;
    track: string;
    skills: string[];
    bio: string;
    linkedin: string;
    workMode: string;
    /** "Open to" choices from the profile, e.g. Mentorship or Referrals. */
    openTo: string[];
};

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
const searchInput = byId<HTMLInputElement>("searchInput");
const cityFilter = byId<HTMLSelectElement>("cityFilter");
const clusterFilter = byId<HTMLSelectElement>("clusterFilter");
const skillFilter = byId<HTMLSelectElement>("skillFilter");
const skillTagFilter = byId<HTMLSelectElement>("skillTagFilter");
const sortSelect = byId<HTMLSelectElement>("sortSelect");
const alumniGrid = byId<HTMLDivElement>("alumniGrid");
const emptyState = byId<HTMLElement>("emptyState");
const directoryCount = byId<HTMLElement>("directoryCount");
const resultsSummary = byId<HTMLElement>("resultsSummary");
const demoNoticeText = byId<HTMLElement>("demoNoticeText");
const profileModal = byId<HTMLElement>("profileModal");
let alumni: AlumniRecord[] = [];
let currentUserId = "";
let currentMatchProfile: MatchProfile = {};
/** Members with the most published community posts, answers, projects and reviews. */
let topContributors = new Set<string>();

async function loadTopContributors(): Promise<void> {
    const { data, error } = await supabase
        .from("portal_content")
        .select("created_by")
        .eq("status", "published")
        .in("type", ["discussion_thread", "discussion_reply", "project", "safety_review", "community_post"])
        .limit(2000);
    if (error || !data) return;
    const counts = new Map<string, number>();
    (data as { created_by: string }[]).forEach(row => counts.set(row.created_by, (counts.get(row.created_by) || 0) + 1));
    topContributors = new Set(Array.from(counts)
        .filter(([, count]) => count >= 3)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([id]) => id));
}

function initials(name: string) {
    return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join("") || "A";
}

function normalizeCluster(value: string | null) {
    return value?.match(/[1-5]/)?.[0] || "";
}

function toRecord(profile: AlumniProfile): AlumniRecord {
    const track = String(profile.fellowship_track || "").trim();
    const skills = Array.isArray(profile.skills) ? profile.skills : [];
    return {
        id: profile.id,
        fullName: String(profile.full_name || "").trim(),
        role: String(profile.current_role || "").trim() || track,
        university: String(profile.university || "").trim(),
        city: String(profile.city || "").trim(),
        cluster: normalizeCluster(profile.cluster),
        track,
        skills: Array.from(new Set([...skills, track].map(value => value.trim()).filter(Boolean))),
        bio: String(profile.bio || "").trim(),
        linkedin: safeHttpUrl(profile.linkedin_url),
        workMode: String(profile.work_mode || "").trim(),
        openTo: Array.isArray(profile.open_to) ? profile.open_to.map(value => String(value).trim()).filter(Boolean) : []
    };
}

function fillOptions(select: HTMLSelectElement | null, values: string[]) {
    if (!select) return;
    const firstOption = select.options[0]?.outerHTML || '<option value="all">All</option>';
    select.innerHTML = firstOption;
    values.forEach(value => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        select.appendChild(option);
    });
}

function filteredAlumni() {
    const query = searchInput?.value.trim().toLowerCase() || "";
    const city = cityFilter?.value || "all";
    const cluster = clusterFilter?.value || "all";
    const track = skillFilter?.value || "all";
    const skill = (skillTagFilter?.value || "all").toLowerCase();
    const sort = sortSelect?.value || "name-asc";
    const filtered = alumni.filter(person => {
        if (city !== "all" && person.city !== city) return false;
        if (cluster !== "all" && person.cluster !== cluster) return false;
        if (track !== "all" && person.track.toLowerCase() !== track.toLowerCase()) return false;
        if (skill !== "all" && !person.skills.some(value => value.toLowerCase() === skill)) return false;
        const searchable = [person.fullName, person.role, person.university, person.city, person.track, ...person.skills].join(" ").toLowerCase();
        return !query || searchable.includes(query);
    });
    filtered.sort((a, b) => {
        if (sort === "name-desc") return b.fullName.localeCompare(a.fullName);
        if (sort === "cluster-asc") return Number(a.cluster) - Number(b.cluster) || a.fullName.localeCompare(b.fullName);
        if (sort === "cluster-desc") return Number(b.cluster) - Number(a.cluster) || a.fullName.localeCompare(b.fullName);
        if (sort === "city-asc") return a.city.localeCompare(b.city) || a.fullName.localeCompare(b.fullName);
        return a.fullName.localeCompare(b.fullName);
    });
    return filtered;
}

function openProfile(person: AlumniRecord) {
    const textFields: Record<string, string> = {
        modalClusterTag: person.cluster ? `Cluster ${person.cluster}` : "Alumni member",
        modalAlumniName: person.fullName,
        modalRole: person.role || "Role not provided",
        modalUniversity: person.university || "University not provided",
        modalCity: person.city || "City not provided",
        modalTrack: person.track || "Track not provided",
        modalBio: person.bio || "No bio has been added."
    };
    Object.entries(textFields).forEach(([id, value]) => {
        const element = byId<HTMLElement>(id);
        if (element) element.textContent = value;
    });
    const avatar = byId<HTMLElement>("modalAvatar");
    if (avatar) avatar.textContent = initials(person.fullName);
    const skills = byId<HTMLElement>("modalSkills");
    if (skills) {
        skills.replaceChildren();
        (person.skills.length ? person.skills : ["No skills listed"]).forEach(skill => {
            const tag = document.createElement("span");
            tag.className = "skill-tag";
            tag.textContent = skill;
            skills.appendChild(tag);
        });
    }
    const linkedIn = byId<HTMLAnchorElement>("modalLinkedInLink");
    if (linkedIn) {
        if (person.linkedin) {
            linkedIn.href = person.linkedin;
            linkedIn.textContent = "View LinkedIn ↗";
        } else {
            linkedIn.removeAttribute("href");
            linkedIn.textContent = "No LinkedIn Added";
        }
    }
    if (profileModal) profileModal.hidden = false;
}

/** Top alumni indicators: Mentor, Hiring Now (open to referrals) and Top Contributor. */
function openToBadges(person: AlumniRecord): string {
    const values = person.openTo.map(value => value.toLowerCase());
    const badges: [string, string, string][] = [
        values.some(value => value.startsWith("mentor")) ? ["Mentor", "is-mentor", "Happy to mentor you"] : ["", "", ""],
        values.some(value => value.startsWith("referral")) ? ["Hiring Now", "is-hiring", "Open to referring alumni for roles"] : ["", "", ""],
        topContributors.has(person.id) ? ["Top Contributor", "is-top", "One of the most active voices in the community"] : ["", "", ""]
    ];
    const shown = badges.filter(([label]) => label);
    return shown.length
        ? `<div class="open-to-badges">${shown.map(([label, tone, hint]) => `<span class="open-to-badge ${tone}" title="${escapeHtml(hint)}">${escapeHtml(label)}</span>`).join("")}</div>`
        : "";
}

function renderAlumni() {
    const list = filteredAlumni();
    if (directoryCount) directoryCount.textContent = String(list.length);
    if (resultsSummary) resultsSummary.textContent = `Showing ${list.length} of ${alumni.length} member profiles`;
    if (!alumniGrid) return;
    alumniGrid.innerHTML = list.map(person => {
        const matchScore = scoreMatch(currentMatchProfile, person);
        return `
        <article class="alumni-card">
            <div class="card-ajrak-accent" aria-hidden="true"></div>
            <div class="alumni-card-body">
                <div class="alumni-top">
                    <div class="alumni-avatar">${escapeHtml(initials(person.fullName))}</div>
                    <div class="alumni-identity">
                        <span class="cluster-badge">${person.cluster ? `Cluster ${escapeHtml(person.cluster)}` : "Alumni"}</span>
                        <span class="cluster-badge" aria-label="Profile match score ${matchScore}%">Match ${matchScore}%</span>
                        <h3>${escapeHtml(person.fullName)}</h3>
                        <div class="alumni-role">${escapeHtml(person.role || "Role not provided")}</div>
                    </div>
                </div>
                ${openToBadges(person)}
                <div class="alumni-meta"><span><strong>University:</strong> ${escapeHtml(person.university || "Not provided")}</span><span><strong>City:</strong> ${escapeHtml(person.city || "Not provided")}</span></div>
                <div class="skill-tags">${person.skills.map(skill => `<span class="skill-tag">${escapeHtml(skill)}</span>`).join("")}</div>
                <div class="alumni-card-footer">
                    <button type="button" class="view-profile-btn" data-profile-id="${escapeHtml(person.id)}">View Profile</button>
                    ${person.id !== currentUserId ? `<a class="message-alumna-link" href="messages.html?to=${encodeURIComponent(person.id)}">Message</a>` : ""}
                    ${person.linkedin ? `<a class="linkedin-link" href="${escapeHtml(person.linkedin)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>` : '<span class="linkedin-disabled">No LinkedIn</span>'}
                </div>
            </div>
        </article>
    `;
    }).join("");
    if (emptyState) emptyState.hidden = list.length > 0;
    alumniGrid.hidden = list.length === 0;
}

async function initDirectory() {
    void hydratePortalHeader();
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) {
        if (demoNoticeText) {
            demoNoticeText.hidden = false;
            demoNoticeText.textContent = authError?.message || "Sign in to view the alumni directory.";
        }
        return;
    }
    currentUserId = userData.user.id;
    const { data: currentProfile, error: currentError } = await supabase
        .from("profiles")
        .select("id, full_name, open_to, skills, fellowship_track, current_role, city, work_mode")
        .eq("id", currentUserId)
        .maybeSingle();
    if (currentError) throw currentError;
    currentMatchProfile = {
        skills: Array.isArray(currentProfile?.skills)
            ? currentProfile.skills.filter((value: unknown): value is string => typeof value === "string")
            : [],
        track: typeof currentProfile?.fellowship_track === "string" ? currentProfile.fellowship_track : "",
        currentRole: typeof currentProfile?.current_role === "string" ? currentProfile.current_role : "",
        city: typeof currentProfile?.city === "string" ? currentProfile.city : "",
        workMode: typeof currentProfile?.work_mode === "string" ? currentProfile.work_mode : ""
    };
    const name = currentProfile?.full_name || userData.user.email || "Alumni Member";
    const topName = byId<HTMLElement>("topName");
    const topAvatar = byId<HTMLElement>("topAvatar");
    if (topName) topName.textContent = name;
    if (topAvatar) topAvatar.textContent = initials(name);
    const date = byId<HTMLElement>("currentDate");
    if (date) date.textContent = new Date().toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" });

    if (alumniGrid) {
        alumniGrid.hidden = false;
        alumniGrid.innerHTML = skeletonCards(3, "is-alumni");
    }
    const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, university, city, cluster, fellowship_track, current_role, skills, bio, linkedin_url, work_mode, open_to")
        .eq("approval_status", "approved")
        .eq("profile_completed", true)
        .order("full_name");
    if (error) throw error;
    alumni = ((data || []) as AlumniProfile[]).map(toRecord);
    const majorCities = ["Karachi", "Lahore", "Islamabad", "Rawalpindi", "Peshawar", "Quetta", "Multan", "Faisalabad", "Hyderabad", "Sialkot", "Skardu", "Gilgit"];
    const recordCities = alumni.map(person => person.city).filter(Boolean);
    fillOptions(cityFilter, Array.from(new Set([...majorCities, ...recordCities])).sort((a, b) => a.localeCompare(b)));
    if (clusterFilter) {
        clusterFilter.innerHTML = '<option value="all">All Clusters</option>';
        for (let cluster = 1; cluster <= 5; cluster += 1) {
            const option = document.createElement("option");
            option.value = String(cluster);
            option.textContent = `Cluster ${cluster}`;
            clusterFilter.appendChild(option);
        }
    }
    if (skillFilter) {
        skillFilter.innerHTML = '<option value="all">All Tracks</option>';
        ["AI Engineering", "Data Analytics", "Data Engineering"].forEach(track => {
            const option = document.createElement("option");
            option.value = track;
            option.textContent = track;
            skillFilter.appendChild(option);
        });
    }
    if (skillTagFilter) {
        const tracks = new Set(alumni.map(person => person.track.toLowerCase()).filter(Boolean));
        const skills = Array.from(new Set(alumni.flatMap(person => person.skills)
            .filter(value => !tracks.has(value.toLowerCase()))))
            .sort((a, b) => a.localeCompare(b));
        fillOptions(skillTagFilter, skills);
    }
    if (demoNoticeText) {
        demoNoticeText.hidden = false;
        demoNoticeText.textContent = "Only approved alumni with complete profiles appear here.";
    }
    [searchInput, cityFilter, clusterFilter, skillFilter, skillTagFilter, sortSelect]
        .forEach(element => {
            element?.addEventListener("input", renderAlumni);
            element?.addEventListener("change", renderAlumni);
        });
    document.getElementById("resetFiltersBtn")?.addEventListener("click", resetFilters);
    document.getElementById("emptyResetBtn")?.addEventListener("click", resetFilters);
    alumniGrid?.addEventListener("click", event => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const button = target.closest<HTMLButtonElement>("[data-profile-id]");
        const person = alumni.find(record => record.id === button?.dataset.profileId);
        if (person) openProfile(person);
    });
    document.getElementById("closeModalBtn")?.addEventListener("click", closeProfile);
    document.getElementById("modalDoneBtn")?.addEventListener("click", closeProfile);
    profileModal?.addEventListener("click", event => {
        if (event.target === profileModal) closeProfile();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && profileModal && !profileModal.hidden) closeProfile();
    });
    renderAlumni();
    // Top Contributor badges appear once the activity counts arrive.
    void loadTopContributors().then(() => { if (topContributors.size) renderAlumni(); });
}

function closeProfile() {
    if (profileModal) profileModal.hidden = true;
}

function resetFilters() {
    if (searchInput) searchInput.value = "";
    [cityFilter, clusterFilter, skillFilter, skillTagFilter].forEach(select => {
        if (select) select.value = "all";
    });
    if (sortSelect) sortSelect.value = "name-asc";
    renderAlumni();
}

void initDirectory().catch(error => {
    const message = error instanceof Error ? error.message : "Could not load the alumni directory.";
    if (demoNoticeText) {
        demoNoticeText.hidden = false;
        demoNoticeText.textContent = message;
    }
});
