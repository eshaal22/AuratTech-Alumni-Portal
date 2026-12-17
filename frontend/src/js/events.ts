import { supabase } from "../lib/supabaseClient";
import { routeGuard } from "../lib/routeGuard";
import { escapeHtml, formatDate, hydratePortalHeader, PortalContent } from "../lib/portalData";

void routeGuard;

const eventList = document.getElementById("eventList");
const eventAlert = document.getElementById("eventAlert");
let currentUserId = "";
let memberRsvps = new Set<string>();

async function initEventsPage() {
    void hydratePortalHeader();
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) {
        if (eventList) eventList.textContent = authError?.message || "Sign in to view events.";
        return;
    }
    currentUserId = userData.user.id;

    const { data, error } = await supabase
        .from("portal_content")
        .select("id, type, created_by, title, body, status, metadata, created_at")
        .eq("type", "event")
        .eq("status", "published")
        .order("created_at", { ascending: false });
    if (error) {
        if (eventList) eventList.textContent = error.message;
        return;
    }
    const events = ((data || []) as PortalContent[])
        .filter(item => new Date(String(item.metadata.starts_at || "")).getTime() >= Date.now())
        .sort((a, b) => new Date(String(a.metadata.starts_at || "")).getTime() - new Date(String(b.metadata.starts_at || "")).getTime());
    const eventIds = events.map(item => item.id);
    let counts = new Map<string, number>();
    memberRsvps = new Set<string>();
    if (eventIds.length) {
        const [allRsvps, ownRsvps] = await Promise.all([
            supabase.from("event_rsvps").select("event_id").in("event_id", eventIds),
            supabase.from("event_rsvps").select("event_id").eq("user_id", userData.user.id).in("event_id", eventIds)
        ]);
        if (allRsvps.error || ownRsvps.error) {
            if (eventList) eventList.textContent = allRsvps.error?.message || ownRsvps.error?.message || "Could not load event RSVPs.";
            return;
        }
        counts = ((allRsvps.data || []) as { event_id: string }[]).reduce((result, rsvp) => {
            result.set(rsvp.event_id, (result.get(rsvp.event_id) || 0) + 1);
            return result;
        }, new Map<string, number>());
        memberRsvps = new Set(((ownRsvps.data || []) as { event_id: string }[]).map(rsvp => rsvp.event_id));
    }

    if (!eventList) return;
    eventList.innerHTML = events.length ? events.map(item => {
        const count = counts.get(item.id) || 0;
        const startsAt = String(item.metadata.starts_at || "");
        const recent = Date.now() - new Date(item.created_at).getTime() < 14 * 24 * 60 * 60 * 1000;
        const joined = memberRsvps.has(item.id);
        return `<article class="feature-item"><div>${recent ? '<span class="event-live-badge">NEW EVENT</span>' : ""}<h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(formatDate(startsAt, { dateStyle: "medium", timeStyle: "short" }))} · ${escapeHtml(String(item.metadata.format || "Community event"))}</p><p>${escapeHtml(item.body)}</p><span class="feature-meta">${count} RSVP${count === 1 ? "" : "s"}</span></div><div class="feature-actions"><button type="button" data-event-rsvp="${escapeHtml(item.id)}" aria-pressed="${joined}">${joined ? "Cancel RSVP" : "RSVP"}</button></div></article>`;
    }).join("") : '<div class="feature-item"><p>No upcoming events or workshops yet.</p></div>';

    const latestEvent = events.find(item => Date.now() - new Date(item.created_at).getTime() < 14 * 24 * 60 * 60 * 1000);
    if (eventAlert && latestEvent) {
        eventAlert.textContent = `New event: ${latestEvent.title}. Find it in the Events list below.`;
        eventAlert.hidden = false;
    }
}

eventList?.addEventListener("click", async event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>("[data-event-rsvp]");
    const eventId = button?.dataset.eventRsvp;
    if (!button || !eventId || !currentUserId) return;
    button.disabled = true;
    const { error } = memberRsvps.has(eventId)
        ? await supabase.from("event_rsvps").delete().eq("event_id", eventId).eq("user_id", currentUserId)
        : await supabase.from("event_rsvps").insert({ event_id: eventId, user_id: currentUserId });
    if (error) {
        button.disabled = false;
        if (eventAlert) {
            eventAlert.textContent = error.message;
            eventAlert.hidden = false;
        }
        return;
    }
    await initEventsPage();
});

void initEventsPage().catch(error => {
    if (eventList) eventList.textContent = error instanceof Error ? error.message : "Could not load events.";
});
