import { supabase } from "../lib/supabaseClient";
import { routeGuard } from "../lib/routeGuard";
import { escapeHtml, formatDate, hydratePortalHeader, PortalContent, safeHttpUrl } from "../lib/portalData";
import { mountAlumniCopilot } from "../components/alumniCopilot";
import { openAnnouncementDetail } from "../components/announcementDetail";

void routeGuard;

let currentUserId = "";
let opportunities: PortalContent[] = [];
let events: PortalContent[] = [];
let announcements: PortalContent[] = [];
let eventRsvps: { event_id: string }[] = [];
let myRsvps = new Set<string>();

function showDataError(id: string, error: string) {
    const element = document.getElementById(id);
    if (element) element.textContent = error;
}

function getMetadataText(item: PortalContent, key: string, fallback = ""): string {
    const value = item.metadata[key];
    return typeof value === "string" ? value : fallback;
}

function renderList(id: string, entries: PortalContent[], emptyText: string, markup: (item: PortalContent) => string) {
    const container = document.getElementById(id);
    if (!container) return;
    container.innerHTML = entries.length
        ? entries.map(markup).join("")
        : `<div class="feature-item"><p>${escapeHtml(emptyText)}</p></div>`;
}

function renderDashboardEvents() {
    const upcoming = events
        .filter(item => new Date(getMetadataText(item, "starts_at")).getTime() >= Date.now())
        .sort((a, b) => new Date(getMetadataText(a, "starts_at")).getTime() - new Date(getMetadataText(b, "starts_at")).getTime())
        .slice(0, 3);
    const counts = new Map<string, number>();
    eventRsvps.forEach(rsvp => counts.set(rsvp.event_id, (counts.get(rsvp.event_id) || 0) + 1));
    renderList("dashboardEvents", upcoming, "No upcoming events or workshops yet.", item => {
        const startsAt = getMetadataText(item, "starts_at");
        const recent = Date.now() - new Date(item.created_at).getTime() < 14 * 24 * 60 * 60 * 1000;
        const joined = myRsvps.has(item.id);
        const count = counts.get(item.id) || 0;
        return `<article class="feature-item"><div>${recent ? '<span class="event-live-badge">NEW EVENT</span>' : ""}<h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(formatDate(startsAt, { dateStyle: "medium", timeStyle: "short" }))} · ${escapeHtml(getMetadataText(item, "format", "Community event"))}</p><span class="feature-meta">${count} RSVP${count === 1 ? "" : "s"}</span></div><div class="feature-actions"><button type="button" class="dashboard-rsvp-btn" data-dashboard-rsvp="${escapeHtml(item.id)}" aria-pressed="${joined}">${joined ? "Cancel RSVP" : "RSVP"}</button></div></article>`;
    });
}

async function loadDashboardContent() {
    const { data, error } = await supabase
        .from("portal_content")
        .select("id, type, created_by, title, body, status, metadata, created_at")
        .in("type", ["announcement", "opportunity", "event"])
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(50);
    if (error) {
        showDataError("dashboardPinnedNews", error.message);
        showDataError("dashboardLatestOpportunities", error.message);
        showDataError("dashboardEvents", error.message);
        return;
    }
    const items = (data || []) as PortalContent[];
    announcements = items.filter(item => item.type === "announcement" && item.metadata.pinned === true).slice(0, 3);
    opportunities = items.filter(item => item.type === "opportunity").slice(0, 3);
    events = items.filter(item => item.type === "event");
    const eventIds = events.map(item => item.id);
    if (eventIds.length) {
        const [rsvpResult, ownRsvpResult] = await Promise.all([
            supabase.from("event_rsvps").select("event_id").in("event_id", eventIds),
            supabase.from("event_rsvps").select("event_id").eq("user_id", currentUserId).in("event_id", eventIds)
        ]);
        if (rsvpResult.error || ownRsvpResult.error) {
            showDataError("dashboardEvents", rsvpResult.error?.message || ownRsvpResult.error?.message || "Could not load event RSVPs.");
            return;
        }
        eventRsvps = (rsvpResult.data || []) as { event_id: string }[];
        myRsvps = new Set(((ownRsvpResult.data || []) as { event_id: string }[]).map(rsvp => rsvp.event_id));
    } else {
        eventRsvps = [];
        myRsvps = new Set();
    }

    renderList("dashboardPinnedNews", announcements, "No pinned announcements yet.", item =>
        `<article class="feature-item announcement-card" data-announcement-id="${escapeHtml(item.id)}" tabindex="0" aria-haspopup="dialog" aria-label="${escapeHtml(item.title)}: read full announcement"><div><h3>${escapeHtml(item.title)}</h3><p class="announcement-card-preview">${escapeHtml(item.body)}</p><div class="announcement-card-foot"><span class="feature-meta">${escapeHtml(formatDate(item.created_at, { dateStyle: "medium" }))}</span><span class="announcement-read-more" aria-hidden="true">Read more →</span></div></div></article>`
    );
    renderList("dashboardLatestOpportunities", opportunities, "New verified opportunities will appear here.", item =>
        `<article class="feature-item"><div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(getMetadataText(item, "category", "Opportunity"))} · ${escapeHtml(getMetadataText(item, "organization"))}</p><span class="feature-meta">${escapeHtml(getMetadataText(item, "work_mode", "Work mode not specified"))}</span><a class="feature-button secondary" href="opportunities.html">View opportunity</a></div></article>`
    );
    renderDashboardEvents();
}

// ---- Pinned announcement detail on click / Enter / Space ----
function openAnnouncementFromEvent(event: Event) {
    const target = event.target;
    if (!(target instanceof Element) || target.closest("a, button")) return;
    const card = target.closest<HTMLElement>(".announcement-card");
    const item = card ? announcements.find(entry => entry.id === card.dataset.announcementId) : undefined;
    if (!card || !item) return;
    // Optional link / attachment, only when the record already carries one.
    const attachment = safeHttpUrl(item.metadata.attachment_url);
    const link = safeHttpUrl(item.metadata.link) || safeHttpUrl(item.metadata.url) || attachment;
    openAnnouncementDetail({
        category: getMetadataText(item, "category", "Announcement"),
        title: item.title,
        date: formatDate(item.created_at, { dateStyle: "long" }),
        body: item.body,
        link,
        linkLabel: link && link === attachment ? "Open attachment" : "Open link"
    }, card);
}

const pinnedNews = document.getElementById("dashboardPinnedNews");
pinnedNews?.addEventListener("click", openAnnouncementFromEvent);
pinnedNews?.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (!(event.target instanceof HTMLElement) || !event.target.matches(".announcement-card")) return;
    event.preventDefault();
    openAnnouncementFromEvent(event);
});

async function loadDashboard() {
    void hydratePortalHeader();
    void import("../components/impactStrip").then(module => module.renderImpactStrip());
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) {
        showDataError("dashboardPinnedNews", authError?.message || "Sign in to view your dashboard.");
        return;
    }
    currentUserId = userData.user.id;
    void import("../components/formsCard").then(module => module.renderFormsCard(currentUserId));
    const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("full_name, skills, fellowship_track, current_role, work_mode, bio, open_to")
        .eq("id", currentUserId)
        .maybeSingle();
    if (profileError) {
        showDataError("dashboardPinnedNews", profileError.message);
        return;
    }

    mountAlumniCopilot({
        supabase,
        userId: currentUserId,
        userEmail: userData.user.email,
        profile: profile || undefined
    });

    const fullName = String(profile?.full_name || userData.user.email || "Alumni Member").trim();
    const firstName = fullName.split(/\s+/)[0] || "Alumni";
    const nameElement = document.getElementById("memberName");
    const topName = document.getElementById("topName");
    const topAvatar = document.getElementById("topAvatar");
    if (nameElement) nameElement.textContent = firstName;
    if (topName) topName.textContent = fullName;
    if (topAvatar) {
        const initials = fullName.split(/\s+/).filter(Boolean).map(part => part[0]).slice(0, 2).join("").toUpperCase();
        const { data: privateProfile, error: privateError } = await supabase
            .from("profile_private")
            .select("photo_path")
            .eq("id", currentUserId)
            .maybeSingle();
        if (privateError) {
            showDataError("dashboardPinnedNews", privateError.message);
            return;
        }
        if (privateProfile?.photo_path) {
            const { data, error } = await supabase.storage.from("avatars").createSignedUrl(privateProfile.photo_path, 300);
            if (error) {
                showDataError("dashboardPinnedNews", error.message);
                return;
            }
            const image = document.createElement("img");
            image.src = data.signedUrl;
            image.alt = fullName;
            image.style.width = "100%";
            image.style.height = "100%";
            image.style.objectFit = "cover";
            image.style.borderRadius = "inherit";
            topAvatar.textContent = "";
            topAvatar.appendChild(image);
        } else {
            topAvatar.textContent = initials || "A";
        }
    }
    const dateElement = document.getElementById("currentDate");
    if (dateElement) {
        dateElement.textContent = new Date().toLocaleDateString("en-PK", {
            day: "numeric",
            month: "short",
            year: "numeric"
        });
    }
    await loadDashboardContent();
}

document.getElementById("dashboardEvents")?.addEventListener("click", async event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>("[data-dashboard-rsvp]");
    const eventId = button?.dataset.dashboardRsvp;
    if (!button || !eventId || !currentUserId) return;
    button.disabled = true;
    const { error } = myRsvps.has(eventId)
        ? await supabase.from("event_rsvps").delete().eq("event_id", eventId).eq("user_id", currentUserId)
        : await supabase.from("event_rsvps").insert({ event_id: eventId, user_id: currentUserId });
    if (error) {
        button.disabled = false;
        showDataError("dashboardEvents", error.message);
        return;
    }
    await loadDashboardContent();
});

void loadDashboard().catch(error => {
    const message = error instanceof Error ? error.message : "Could not load dashboard data.";
    showDataError("dashboardPinnedNews", message);
});
