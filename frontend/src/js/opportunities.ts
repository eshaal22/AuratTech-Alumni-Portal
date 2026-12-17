import { supabase } from "../lib/supabaseClient";
import { routeGuard } from "../lib/routeGuard";
import { escapeHtml, formatDate, hydratePortalHeader, PortalContent, safeHttpUrl } from "../lib/portalData";
import { MatchProfile, scoreMatch } from "../utils/aiHelpers";

void routeGuard;

const cardsGrid = document.getElementById("oppCardsGrid");
const searchInput = document.getElementById("oppSearchInput") as HTMLInputElement | null;
const resultsCount = document.getElementById("oppResultsCount");
const eventAlert = document.getElementById("opportunitiesEventAlert");
const filterButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("#oppFilterTabs .opp-filter-btn"));
const workModeSelect = document.createElement("select");
const skillSelect = document.createElement("select");
const citySelect = document.createElement("select");
let workModeFilter = "all";
let skillFilter = "all";
let cityFilter = "all";
let currentUserId = "";
let activeCategory = "All";
let content: PortalContent[] = [];
let currentMatchProfile: MatchProfile = {};
let savedIds = new Set<string>();
let rsvpedIds = new Set<string>();
let rsvpCounts = new Map<string, number>();

function getMetadataText(item: PortalContent, key: string, fallback = "") {
    const value = item.metadata[key];
    return typeof value === "string" ? value : fallback;
}

function normalizeCategory(value: string) {
    const category = value.trim().toLowerCase();
    return category === "full-time" || category === "job" ? "job" : category;
}

function appendOpportunity(item: PortalContent) {
    if (!cardsGrid) return;
    const category = getMetadataText(item, "category", "Job");
    const tags = Array.isArray(item.metadata.tags) ? item.metadata.tags.map(String) : [];
    const link = safeHttpUrl(item.metadata.link);
    const city = getMetadataText(item, "city", "");
    const skills = Array.isArray(item.metadata.tags) ? item.metadata.tags.map(String) : [];
    const card = document.createElement("article");
    card.className = "opp-card";
    card.dataset.category = category;
    card.dataset.opportunityId = item.id;
    card.dataset.supabaseCard = "true";
    card.dataset.organization = getMetadataText(item, "organization");
    card.dataset.workMode = getMetadataText(item, "work_mode");
    card.dataset.city = city;
    card.dataset.skills = skills.join("|");
    card.dataset.link = link;
    card.innerHTML = `
        <div><div class="opp-card-top"><div class="opp-icon symbol-pink">${escapeHtml(category.slice(0, 2).toUpperCase())}</div><div><span class="opp-type-tag">${escapeHtml(category.toUpperCase())} · VERIFIED</span><h3>${escapeHtml(item.title)}</h3><p class="opp-meta">${escapeHtml(getMetadataText(item, "organization"))} · ${escapeHtml(getMetadataText(item, "work_mode", "Work mode not specified"))}</p></div></div><p class="opp-summary">${escapeHtml(item.body)}</p></div>
        <div class="opp-card-bottom"><div class="opp-tags">${tags.map(tag => `<span>${escapeHtml(tag)}</span>`).join("")}</div>${link ? `<a class="opp-action-btn" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">Apply ↗</a>` : '<span class="opp-action-btn">Contact organization</span>'}<button type="button" class="opp-action-btn opp-save-btn" data-save-id="${escapeHtml(item.id)}" aria-pressed="${savedIds.has(item.id)}">${savedIds.has(item.id) ? "Saved" : "Save"}</button><button type="button" class="opp-action-btn" data-report-id="${escapeHtml(item.id)}">Report</button></div>
    `;
    cardsGrid.appendChild(card);
}

function appendEvent(item: PortalContent) {
    if (!cardsGrid) return;
    const startsAt = getMetadataText(item, "starts_at");
    const recent = Date.now() - new Date(item.created_at).getTime() < 14 * 24 * 60 * 60 * 1000;
    const count = rsvpCounts.get(item.id) || 0;
    const joined = rsvpedIds.has(item.id);
    const card = document.createElement("article");
    card.className = "opp-card event-opportunity-card";
    card.dataset.category = "Events & Workshops";
    card.dataset.eventId = item.id;
    card.dataset.supabaseCard = "true";
    card.innerHTML = `
        <div><div class="opp-card-top"><div class="opp-icon symbol-gold">✿</div><div>${recent ? '<span class="event-live-badge">NEW EVENT</span>' : ""}<span class="opp-type-tag">${escapeHtml(getMetadataText(item, "format", "EVENT"))}</span><h3>${escapeHtml(item.title)}</h3><p class="opp-meta">${escapeHtml(formatDate(startsAt, { dateStyle: "medium", timeStyle: "short" }))}</p></div></div><p class="opp-summary">${escapeHtml(item.body)}</p></div>
        <div class="opp-card-bottom"><div class="opp-tags"><span>${count} RSVP${count === 1 ? "" : "s"}</span><span>Official AuratTech Event</span></div><button class="opp-action-btn opp-rsvp-btn" type="button" data-event-rsvp="${escapeHtml(item.id)}" aria-pressed="${joined}">${joined ? "Cancel RSVP" : "RSVP Now"}</button><button type="button" class="opp-action-btn" data-report-id="${escapeHtml(item.id)}">Report</button></div>
    `;
    cardsGrid.appendChild(card);
}

function renderFilteredCards() {
    if (!cardsGrid) return;
    const query = searchInput?.value.trim().toLowerCase() || "";
    let visibleCount = 0;
    cardsGrid.querySelectorAll<HTMLElement>(".opp-card").forEach(card => {
        const categoryMatches = activeCategory.toLowerCase() === "all" ||
            normalizeCategory(card.dataset.category || "") === normalizeCategory(activeCategory);
        const searchMatches = !query || (card.textContent || "").toLowerCase().includes(query);
        const workModeMatches = workModeFilter === "all"
            || (card.dataset.workMode || "").toLowerCase() === workModeFilter.toLowerCase()
            || (card.dataset.workMode || "").toLowerCase().includes(workModeFilter.toLowerCase());
        const skillMatches = skillFilter === "all"
            || (card.dataset.skills || "").split("|").some(skill => skill.toLowerCase() === skillFilter.toLowerCase());
        const cityMatches = cityFilter === "all"
            || (card.dataset.city || "").toLowerCase() === cityFilter.toLowerCase()
            || (card.textContent || "").toLowerCase().includes(cityFilter.toLowerCase());
        card.hidden = !(categoryMatches && searchMatches && workModeMatches && skillMatches && cityMatches);
        if (!card.hidden) visibleCount += 1;
    });
    if (resultsCount) {
        const label = normalizeCategory(activeCategory) === "events & workshops" ? "event" : "opportunity";
        resultsCount.textContent = `Showing ${visibleCount} ${label}${visibleCount === 1 ? "" : "s"}`;
    }
    let empty = cardsGrid.querySelector<HTMLElement>(".opp-empty-box");
    if (!visibleCount && !empty) {
        empty = document.createElement("div");
        empty.className = "opp-empty-box";
        cardsGrid.appendChild(empty);
    }
    if (empty) {
        empty.textContent = activeCategory === "Events & Workshops"
            ? "No upcoming events or workshops yet. Check back for new AuratTech sessions."
            : "No matching opportunities found. Try another category filter or search keyword.";
        empty.hidden = visibleCount > 0;
    }
}

function renderOpportunityMatchBadges() {
    cardsGrid?.querySelectorAll<HTMLElement>(".opp-card:not(.event-opportunity-card)").forEach(card => {
        const tagContainer = card.querySelector(".opp-tags");
        if (!tagContainer || tagContainer.querySelector("[data-match-badge]")) return;
        const matchScore = scoreMatch(currentMatchProfile, {
            title: card.querySelector("h3")?.textContent,
            body: card.querySelector(".opp-summary")?.textContent,
            category: card.dataset.category,
            workMode: card.dataset.workMode || card.querySelector(".opp-meta")?.textContent,
            tags: Array.from(tagContainer.querySelectorAll("span")).map(tag => tag.textContent || "")
        });
        const badge = document.createElement("span");
        badge.dataset.matchBadge = "true";
        badge.setAttribute("aria-label", `Profile match score ${matchScore}%`);
        badge.textContent = `Match: ${matchScore}%`;
        tagContainer.appendChild(badge);
    });
}

function setupOpportunityFilters(): void {
    const controls = document.querySelector<HTMLElement>(".opp-controls-right");
    if (!controls) return;
    if (document.getElementById("oppWorkModeFilter")) return;

    const filters = [
        { select: workModeSelect, label: "All Work Modes", filter: "oppWorkModeFilter" },
        { select: skillSelect, label: "All Skills", filter: "oppSkillFilter" },
        { select: citySelect, label: "All Cities", filter: "oppCityFilter" }
    ];
    filters.forEach(({ select, label, filter }) => {
        select.id = filter;
        select.className = "opp-filter-select";
        select.setAttribute("aria-label", label);
        const option = document.createElement("option");
        option.value = "all";
        option.textContent = label;
        select.appendChild(option);
        controls.prepend(select);
    });

    const workModes = Array.from(new Set(content
        .filter(item => item.type === "opportunity")
        .map(item => getMetadataText(item, "work_mode"))
        .filter(Boolean))).sort();
    const skills = Array.from(new Set(content
        .filter(item => item.type === "opportunity")
        .flatMap(item => Array.isArray(item.metadata.tags) ? item.metadata.tags.map(String) : [])
        .filter(Boolean))).sort();
    const cities = Array.from(new Set(content
        .filter(item => item.type === "opportunity")
        .map(item => getMetadataText(item, "city"))
        .filter(Boolean))).sort();

    function fillSelect(select: HTMLSelectElement, values: string[], allLabel: string): void {
        select.querySelectorAll("option:not(:first-child)").forEach(option => option.remove());
        values.forEach(value => {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = value;
            select.appendChild(option);
        });
        if (!values.length) {
            select.title = allLabel;
        }
    }
    fillSelect(workModeSelect, workModes, "All Work Modes");
    fillSelect(skillSelect, skills, "All Skills");
    fillSelect(citySelect, cities, "All Cities");

    workModeSelect.addEventListener("change", () => {
        workModeFilter = workModeSelect.value;
        renderFilteredCards();
    });
    skillSelect.addEventListener("change", () => {
        skillFilter = skillSelect.value;
        renderFilteredCards();
    });
    citySelect.addEventListener("change", () => {
        cityFilter = citySelect.value;
        renderFilteredCards();
    });
}

async function loadOpportunities() {
    void hydratePortalHeader();
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) {
        if (eventAlert) {
            eventAlert.textContent = authError?.message || "Sign in to browse opportunities.";
            eventAlert.hidden = false;
        }
        return;
    }
    currentUserId = userData.user.id;
    const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("skills, fellowship_track, current_role, city, work_mode")
        .eq("id", currentUserId)
        .maybeSingle();
    if (profileError) {
        if (eventAlert) {
            eventAlert.textContent = profileError.message;
            eventAlert.hidden = false;
        }
        return;
    }
    currentMatchProfile = {
        skills: Array.isArray(profile?.skills)
            ? profile.skills.filter((value: unknown): value is string => typeof value === "string")
            : [],
        track: typeof profile?.fellowship_track === "string" ? profile.fellowship_track : "",
        currentRole: typeof profile?.current_role === "string" ? profile.current_role : "",
        city: typeof profile?.city === "string" ? profile.city : "",
        workMode: typeof profile?.work_mode === "string" ? profile.work_mode : ""
    };
    renderOpportunityMatchBadges();
    const { data, error } = await supabase
        .from("portal_content")
        .select("id, type, created_by, title, body, status, metadata, created_at")
        .in("type", ["opportunity", "event"])
        .eq("status", "published")
        .order("created_at", { ascending: false });
    if (error) {
        if (eventAlert) {
            eventAlert.textContent = error.message;
            eventAlert.hidden = false;
        }
        return;
    }
    content = (data || []) as PortalContent[];
    setupOpportunityFilters();
    const eventItems = content.filter(item => item.type === "event" && new Date(getMetadataText(item, "starts_at")).getTime() >= Date.now());
    const eventIds = eventItems.map(item => item.id);
    const opportunityIds = content.filter(item => item.type === "opportunity").map(item => item.id);
    const [savedResult, allRsvps, ownRsvps] = await Promise.all([
        opportunityIds.length
            ? supabase.from("saved_opportunities").select("opportunity_id").eq("user_id", currentUserId).in("opportunity_id", opportunityIds)
            : Promise.resolve({ data: [], error: null }),
        eventIds.length
            ? supabase.from("event_rsvps").select("event_id").in("event_id", eventIds)
            : Promise.resolve({ data: [], error: null }),
        eventIds.length
            ? supabase.from("event_rsvps").select("event_id").eq("user_id", currentUserId).in("event_id", eventIds)
            : Promise.resolve({ data: [], error: null })
    ]);
    const queryError = savedResult.error || allRsvps.error || ownRsvps.error;
    if (queryError) {
        if (eventAlert) {
            eventAlert.textContent = queryError.message;
            eventAlert.hidden = false;
        }
        return;
    }
    savedIds = new Set(((savedResult.data || []) as { opportunity_id: string }[]).map(item => item.opportunity_id));
    rsvpCounts = ((allRsvps.data || []) as { event_id: string }[]).reduce((counts, rsvp) => {
        counts.set(rsvp.event_id, (counts.get(rsvp.event_id) || 0) + 1);
        return counts;
    }, new Map<string, number>());
    rsvpedIds = new Set(((ownRsvps.data || []) as { event_id: string }[]).map(item => item.event_id));

    cardsGrid?.querySelectorAll('[data-supabase-card="true"]').forEach(card => card.remove());
    content.filter(item => item.type === "opportunity").slice().reverse().forEach(appendOpportunity);
    eventItems.forEach(appendEvent);
    renderOpportunityMatchBadges();

    const latestEvent = eventItems.find(item => Date.now() - new Date(item.created_at).getTime() < 14 * 24 * 60 * 60 * 1000);
    if (eventAlert && latestEvent) {
        eventAlert.textContent = `New event: ${latestEvent.title}. Find it in Events & Workshops below.`;
        eventAlert.hidden = false;
    } else if (eventAlert) {
        eventAlert.hidden = true;
    }
    renderFilteredCards();
}

filterButtons.forEach(button => {
    button.addEventListener("click", () => {
        filterButtons.forEach(item => item.classList.toggle("active", item === button));
        activeCategory = button.dataset.filter || "All";
        renderFilteredCards();
    });
});
searchInput?.addEventListener("input", renderFilteredCards);

cardsGrid?.addEventListener("click", async event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const reportButton = target.closest<HTMLButtonElement>("[data-report-id]");
    const reportId = reportButton?.dataset.reportId;
    if (reportButton && reportId && currentUserId) {
        const reason = window.prompt("Why are you reporting this content?");
        if (!reason?.trim()) return;
        reportButton.disabled = true;
        const canonicalResult = await supabase.from("content_reports").insert({
            content_id: reportId,
            reporter_id: currentUserId,
            reason: reason.trim(),
            details: ""
        });
        let error = canonicalResult.error;
        if (error?.code === "42703") {
            const legacyResult = await supabase.from("content_reports").insert({
                post_id: reportId,
                reporter_id: currentUserId,
                reason: reason.trim()
            });
            error = legacyResult.error;
        }
        if (error) {
            reportButton.disabled = false;
            if (eventAlert) {
                eventAlert.textContent = error.code === "23505"
                    ? "You have already reported this content."
                    : error.message;
                eventAlert.hidden = false;
            }
            return;
        }
        reportButton.textContent = "Reported";
        if (eventAlert) {
            eventAlert.textContent = "Thank you. Your report has been submitted for review.";
            eventAlert.hidden = false;
        }
        return;
    }
    const rsvpButton = target.closest<HTMLButtonElement>("[data-event-rsvp]");
    const eventId = rsvpButton?.dataset.eventRsvp;
    if (rsvpButton && eventId && currentUserId) {
        rsvpButton.disabled = true;
        const { error } = rsvpedIds.has(eventId)
            ? await supabase.from("event_rsvps").delete().eq("event_id", eventId).eq("user_id", currentUserId)
            : await supabase.from("event_rsvps").insert({ event_id: eventId, user_id: currentUserId });
        if (error) {
            rsvpButton.disabled = false;
            if (eventAlert) {
                eventAlert.textContent = error.message;
                eventAlert.hidden = false;
            }
            return;
        }
        await loadOpportunities();
        return;
    }
    const saveButton = target.closest<HTMLButtonElement>("[data-save-id]");
    const opportunityId = saveButton?.dataset.saveId;
    if (!saveButton || !opportunityId || !currentUserId) return;
    saveButton.disabled = true;
    const { error } = savedIds.has(opportunityId)
        ? await supabase.from("saved_opportunities").delete().eq("opportunity_id", opportunityId).eq("user_id", currentUserId)
        : await supabase.from("saved_opportunities").insert({ opportunity_id: opportunityId, user_id: currentUserId });
    if (error) {
        saveButton.disabled = false;
        if (eventAlert) {
            eventAlert.textContent = error.message;
            eventAlert.hidden = false;
        }
        return;
    }
    await loadOpportunities();
});

if (window.location.hash === "#events") {
    activeCategory = "Events & Workshops";
    filterButtons.forEach(button => button.classList.toggle("active", button.dataset.filter === activeCategory));
}
void loadOpportunities().catch(error => {
    if (eventAlert) {
        eventAlert.textContent = error instanceof Error ? error.message : "Could not load opportunities.";
        eventAlert.hidden = false;
    }
});
