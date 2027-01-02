import { supabase } from "../lib/supabaseClient";
import { routeGuard } from "../lib/routeGuard";
import { escapeHtml, formatDate, hydratePortalHeader, PortalContent, safeHttpUrl } from "../lib/portalData";
import { MatchProfile, scoreMatch } from "../utils/aiHelpers";
import { showToast, skeletonCards } from "../utils/feedback";
import { OpportunityDetail, openOpportunityDetail } from "../components/opportunityDetail";
import { openReferralRequest, ReferralProfile } from "../components/referralRequest";

void routeGuard;

const cardsGrid = document.getElementById("oppCardsGrid");
const searchInput = document.getElementById("oppSearchInput") as HTMLInputElement | null;
const resultsCount = document.getElementById("oppResultsCount");
const eventAlert = document.getElementById("opportunitiesEventAlert");
const filterButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("#oppFilterTabs .opp-filter-btn"));
const workModeSelect = document.createElement("select");
const citySelect = document.createElement("select");
let workModeFilter = "all";
const selectedSkills = new Set<string>();
let cityFilter = "all";
let currentUserId = "";
let activeCategory = "All";
let content: PortalContent[] = [];
let currentMatchProfile: MatchProfile = {};
let savedIds = new Set<string>();
let rsvpedIds = new Set<string>();
let rsvpCounts = new Map<string, number>();
let referralProfile: ReferralProfile = { fullName: "", bio: "", track: "", role: "", skills: [] };

function getMetadataText(item: PortalContent, key: string, fallback = "") {
    const value = item.metadata[key];
    return typeof value === "string" ? value : fallback;
}

function normalizeCategory(value: string) {
    const category = value.trim().toLowerCase();
    if (category === "full-time" || category === "job") return "job";
    if (category === "freelance" || category === "freelance gig") return "freelance gig";
    return category;
}

function appendOpportunity(item: PortalContent) {
    if (!cardsGrid) return;
    const category = getMetadataText(item, "category", "Job");
    const tags = Array.isArray(item.metadata.tags)
        ? item.metadata.tags.flatMap(value => String(value).split(/[,;|]/).map(tag => tag.trim()).filter(Boolean))
        : typeof item.metadata.tags === "string"
            ? item.metadata.tags.split(/[,;|]/).map(tag => tag.trim()).filter(Boolean)
            : [];
    const link = safeHttpUrl(item.metadata.link);
    const city = getMetadataText(item, "city", "");
    const skills = tags;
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
    card.className = "opp-card opp-card-simple";
    card.dataset.summary = item.body;
    const workMode = getMetadataText(item, "work_mode").split(/[,;|·•]/).map(value => value.trim()).filter(Boolean)[0] || "";
    const location = city.split(/[,;|·•]/).map(value => value.trim()).filter(Boolean)[0] || "";
    const place = Array.from(new Set([workMode, location].filter(Boolean))).slice(0, 2).join(" • ");
    const normalizedCategory = normalizeCategory(category);
    const displayCategory = normalizedCategory === "job" ? "Job" :
        normalizedCategory === "freelance gig" ? "Freelance" : category;
    const typeAndCompany = [displayCategory, getMetadataText(item, "organization").trim() || "Company"].join(" • ");
    card.innerHTML = `
        <h3 class="line-clamp-2">${escapeHtml(item.title)}</h3>
        <p class="opp-meta truncate">${escapeHtml(typeAndCompany)}</p>
        ${place ? `<span class="opp-place-badge"><span aria-hidden="true">📍</span> ${escapeHtml(place)}</span>` : ""}
        <div class="opp-card-bottom"><button type="button" class="opp-view-btn" data-view-opportunity>View Opportunity <span aria-hidden="true">→</span></button></div>
    `;
    card.classList.add("h-full", "flex", "flex-col");
    cardsGrid.appendChild(card);
}

/** Work-mode and deadline tags for a verified opportunity card. */
function opportunityStatusTags(item: PortalContent): string {
    const tags: string[] = [];
    const workMode = getMetadataText(item, "work_mode");
    if (workMode) tags.push(`<span class="opp-status-tag is-mode">${escapeHtml(workMode)}</span>`);
    const deadlineText = getMetadataText(item, "deadline") || getMetadataText(item, "apply_by");
    const deadline = deadlineText ? new Date(deadlineText) : null;
    if (deadline && !Number.isNaN(deadline.getTime())) {
        const days = Math.ceil((deadline.getTime() - Date.now()) / 86400000);
        const label = deadline.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
        if (days < 0) tags.push(`<span class="opp-status-tag is-closed">Closed ${escapeHtml(label)}</span>`);
        else if (days <= 7) tags.push(`<span class="opp-status-tag is-soon">Closing soon · ${escapeHtml(label)}</span>`);
        else tags.push(`<span class="opp-status-tag is-deadline">Apply by ${escapeHtml(label)}</span>`);
    }
    return tags.length ? `<div class="opp-status-tags">${tags.join("")}</div>` : "";
}

function appendEvent(item: PortalContent) {
    if (!cardsGrid) return;
    const startsAt = getMetadataText(item, "starts_at");
    const recent = Date.now() - new Date(item.created_at).getTime() < 14 * 24 * 60 * 60 * 1000;
    const count = rsvpCounts.get(item.id) || 0;
    const joined = rsvpedIds.has(item.id);
    const card = document.createElement("article");
    card.className = "opp-card event-opportunity-card h-full flex flex-col";
    card.dataset.category = "Events & Workshops";
    card.dataset.eventId = item.id;
    card.dataset.supabaseCard = "true";
    card.innerHTML = `
        <div><div class="opp-card-top"><div class="opp-icon symbol-gold">✿</div><div>${recent ? '<span class="event-live-badge">NEW EVENT</span>' : ""}<span class="opp-type-tag">${escapeHtml(getMetadataText(item, "format", "EVENT"))}</span><h3 class="line-clamp-2">${escapeHtml(item.title)}</h3><p class="opp-meta">${escapeHtml(formatDate(startsAt, { dateStyle: "medium", timeStyle: "short" }))}</p></div></div><p class="opp-summary">${escapeHtml(item.body)}</p></div>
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
        const searchMatches = !query || [card.textContent, card.dataset.summary, card.dataset.skills, card.dataset.organization].join(" ").toLowerCase().includes(query);
        const workModeMatches = workModeFilter === "all"
            || (card.dataset.workMode || "").split(/[,;|]/).map(value => value.trim().toLowerCase()).includes(workModeFilter.toLowerCase());
        const cardSkills = (card.dataset.skills || "")
            .split("|")
            .map(skill => skill.trim().toLowerCase())
            .filter(Boolean);
        const skillMatches = selectedSkills.size === 0
            || Array.from(selectedSkills).every(selectedSkill =>
                cardSkills.some(cardSkill =>
                    cardSkill === selectedSkill.toLowerCase()
                    || cardSkill.includes(selectedSkill.toLowerCase())
                    || selectedSkill.toLowerCase().includes(cardSkill)
                )
            );
        const cityMatches = cityFilter === "all"
            || (card.dataset.city || "").split(/[,;|]/).map(value => value.trim().toLowerCase()).includes(cityFilter.toLowerCase());
        card.hidden = !(categoryMatches && searchMatches && workModeMatches && skillMatches && cityMatches);
        if (!card.hidden) visibleCount += 1;
    });
    if (resultsCount) {
        const label = normalizeCategory(activeCategory) === "events & workshops" ? "event" : "opportunity";
        resultsCount.textContent = `Showing ${visibleCount} ${visibleCount === 1 ? label : `${label}s`}`;
    }
    let empty = cardsGrid.querySelector<HTMLElement>(".opp-empty-box");
    if (!visibleCount && !empty) {
        empty = document.createElement("div");
        empty.className = "opp-empty-box";
        cardsGrid.appendChild(empty);
    }
    if (empty) {
        const anyInCategory = Array.from(cardsGrid.querySelectorAll<HTMLElement>(".opp-card")).some(card =>
            activeCategory.toLowerCase() === "all" || normalizeCategory(card.dataset.category || "") === normalizeCategory(activeCategory));
        empty.textContent = activeCategory === "Events & Workshops"
            ? "No upcoming events or workshops yet. Check back soon for new AuratTech sessions."
            : anyInCategory
                ? "Nothing matches those filters. Try another keyword or clear a filter."
                : "No opportunities yet — be the first to share!";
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

    const opportunityCards = Array.from(cardsGrid?.querySelectorAll<HTMLElement>(".opp-card:not(.event-opportunity-card)") || []);
    const workModeValues = opportunityCards.flatMap(card => (card.dataset.workMode || "").split(/[,;|]/).map(value => value.trim()).filter(Boolean));
    const skillValues = opportunityCards.flatMap(card => (card.dataset.skills || "").split("|").flatMap(value => value.split(/[,;]/)).map(value => value.trim()).filter(Boolean));
    const cityValues = opportunityCards.flatMap(card => (card.dataset.city || "").split(/[,;|]/).map(value => value.trim()).filter(Boolean));

    const workModes = Array.from(new Set([
        "Remote",
        "Hybrid",
        "On-site",
        ...workModeValues
    ])).sort((a, b) => {
        const preferred = ["Remote", "Hybrid", "On-site"];
        const aIndex = preferred.indexOf(a);
        const bIndex = preferred.indexOf(b);
        if (aIndex >= 0 || bIndex >= 0) return (aIndex < 0 ? preferred.length : aIndex) - (bIndex < 0 ? preferred.length : bIndex);
        return a.localeCompare(b);
    });
    const skills = Array.from(new Set(skillValues)).sort((a, b) => a.localeCompare(b));
    const cities = Array.from(new Set([
        "Karachi",
        "Lahore",
        "Islamabad",
        "Rawalpindi",
        "Faisalabad",
        "Multan",
        "Peshawar",
        "Quetta",
        "Hyderabad",
        "Sialkot",
        "Gujranwala",
        "Bahawalpur",
        "Sargodha",
        "Abbottabad",
        "Sukkur",
        "Gilgit",
        "Hunza",
        "Mirpur",
        "Muzaffarabad",
        "Remote",
        ...cityValues
    ])).sort((a, b) => a.localeCompare(b));

    function fillSelect(select: HTMLSelectElement, values: string[], allLabel: string): void {
        select.replaceChildren();
        const allOption = document.createElement("option");
        allOption.value = "all";
        allOption.textContent = allLabel;
        select.appendChild(allOption);
        values.forEach(value => {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = value;
            select.appendChild(option);
        });
        select.value = "all";
    }
    fillSelect(workModeSelect, workModes, "All Work Modes");
    fillSelect(citySelect, cities, "All Cities");
    workModeFilter = "all";
    cityFilter = "all";

    if (!document.getElementById("oppWorkModeFilter")) {
        workModeSelect.id = "oppWorkModeFilter";
        workModeSelect.className = "opp-filter-select";
        workModeSelect.setAttribute("aria-label", "All Work Modes");
        workModeSelect.addEventListener("change", () => {
            workModeFilter = workModeSelect.value;
            renderFilteredCards();
        });
        controls.prepend(workModeSelect);
    }

    if (!document.getElementById("oppCityFilter")) {
        citySelect.id = "oppCityFilter";
        citySelect.className = "opp-filter-select";
        citySelect.setAttribute("aria-label", "All Cities");
        citySelect.addEventListener("change", () => {
            cityFilter = citySelect.value;
            renderFilteredCards();
        });
        controls.prepend(citySelect);
    }

    if (!document.getElementById("oppClearFilters")) {
        const clearButton = document.createElement("button");
        clearButton.id = "oppClearFilters";
        clearButton.type = "button";
        clearButton.className = "opp-clear-filters";
        clearButton.textContent = "Clear Filters";
        clearButton.addEventListener("click", () => {
            activeCategory = "All";
            filterButtons.forEach(button => button.classList.toggle("active", (button.dataset.filter || "All") === "All"));
            cityFilter = "all";
            citySelect.value = "all";
            workModeFilter = "all";
            workModeSelect.value = "all";
            selectedSkills.clear();
            if (searchInput) searchInput.value = "";
            const skillInput = document.querySelector<HTMLInputElement>("#oppSkillFilter .opp-skill-input");
            if (skillInput) skillInput.value = "";
            renderSkillChips();
            renderFilteredCards();
        });
        controls.appendChild(clearButton);
    }

    let skillFilterContainer = document.getElementById("oppSkillFilter") as HTMLElement | null;
    const skillRow = document.getElementById("oppSkillRow");
    if (!skillFilterContainer) {
        skillFilterContainer = document.createElement("div");
        skillFilterContainer.id = "oppSkillFilter";
        skillFilterContainer.className = "opp-skill-filter";
        skillFilterContainer.innerHTML = `
            <div class="opp-skill-input-row">
                <input type="text" class="opp-skill-input" placeholder="Type a skill..." aria-label="Type a skill">
                <button type="button" class="opp-skill-add" aria-label="Add skill">Add</button>
            </div>
            <div class="opp-selected-skills" aria-label="Selected skills"></div>
            <div class="opp-skill-suggestions" aria-label="Suggested skills"></div>
        `;
        skillRow?.appendChild(skillFilterContainer);

        const skillInput = skillFilterContainer.querySelector<HTMLInputElement>(".opp-skill-input");
        const addButton = skillFilterContainer.querySelector<HTMLButtonElement>(".opp-skill-add");

        const addSkill = () => {
            const skill = skillInput?.value.trim();
            if (!skill) return;
            const existing = Array.from(selectedSkills).find(value => value.toLowerCase() === skill.toLowerCase());
            if (existing) selectedSkills.delete(existing);
            selectedSkills.add(skill);
            if (skillInput) skillInput.value = "";
            renderSkillChips();
            renderFilteredCards();
        };

        addButton?.addEventListener("click", addSkill);
        skillInput?.addEventListener("keydown", event => {
            if (event.key === "Enter") {
                event.preventDefault();
                addSkill();
            }
        });
    }

    const renderSkillChips = () => {
        if (!skillFilterContainer) return;
        const selectedContainer = skillFilterContainer.querySelector<HTMLElement>(".opp-selected-skills");
        if (selectedContainer) {
            selectedContainer.replaceChildren();
            selectedSkills.forEach(skill => {
                const chip = document.createElement("span");
                chip.className = "opp-selected-skill";
                chip.append(document.createTextNode(skill));
                const remove = document.createElement("button");
                remove.type = "button";
                remove.className = "opp-skill-remove";
                remove.setAttribute("aria-label", `Remove ${skill}`);
                remove.textContent = "×";
                remove.addEventListener("click", () => {
                    selectedSkills.delete(skill);
                    renderSkillChips();
                    renderFilteredCards();
                });
                chip.appendChild(remove);
                selectedContainer.appendChild(chip);
            });
        }

        const suggestionsContainer = skillFilterContainer.querySelector<HTMLElement>(".opp-skill-suggestions");
        if (suggestionsContainer) {
            suggestionsContainer.replaceChildren();
            skills.slice(0, 12).forEach(skill => {
                const chip = document.createElement("button");
                chip.type = "button";
                chip.className = "opp-skill-suggestion";
                chip.textContent = skill;
                const isSelected = Array.from(selectedSkills).some(value => value.toLowerCase() === skill.toLowerCase());
                chip.classList.toggle("selected", isSelected);
                chip.setAttribute("aria-pressed", String(isSelected));
                chip.addEventListener("click", () => {
                    if (isSelected) {
                        const existing = Array.from(selectedSkills).find(value => value.toLowerCase() === skill.toLowerCase());
                        if (existing) selectedSkills.delete(existing);
                    } else {
                        selectedSkills.add(skill);
                    }
                    renderSkillChips();
                    renderFilteredCards();
                });
                suggestionsContainer.appendChild(chip);
            });
        }
    };

    renderSkillChips();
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
        .select("skills, fellowship_track, current_role, city, work_mode, full_name, bio")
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
    referralProfile = {
        fullName: typeof profile?.full_name === "string" ? profile.full_name.trim() : "",
        bio: typeof profile?.bio === "string" ? profile.bio.trim() : "",
        track: currentMatchProfile.track || "",
        role: currentMatchProfile.currentRole || "",
        skills: [...(currentMatchProfile.skills || [])]
    };
    renderOpportunityMatchBadges();
    // Skeleton cards on the first load while Supabase fetches the listings.
    if (cardsGrid && !cardsGrid.querySelector('[data-supabase-card="true"], .opp-loading')) {
        cardsGrid.insertAdjacentHTML("afterbegin", skeletonCards(2, "opp-loading"));
    }
    const { data, error } = await supabase
        .from("portal_content")
        .select("id, type, created_by, title, body, status, metadata, created_at")
        .in("type", ["opportunity", "event"])
        .eq("status", "published")
        .order("created_at", { ascending: false });
    if (error) {
        cardsGrid?.querySelectorAll(".opp-loading").forEach(card => card.remove());
        if (eventAlert) {
            eventAlert.textContent = error.message;
            eventAlert.hidden = false;
        }
        return;
    }
    content = (data || []) as PortalContent[];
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
        cardsGrid?.querySelectorAll(".opp-loading").forEach(card => card.remove());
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

    cardsGrid?.querySelectorAll('[data-supabase-card="true"], .opp-loading').forEach(card => card.remove());
    content.filter(item => item.type === "opportunity").slice().reverse().forEach(appendOpportunity);
    eventItems.forEach(appendEvent);
    setupOpportunityFilters();
    renderOpportunityMatchBadges();
    markDetailCards();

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

async function handleOpportunityAction(event: Event) {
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
    const wasSaved = savedIds.has(opportunityId);
    const { error } = wasSaved
        ? await supabase.from("saved_opportunities").delete().eq("opportunity_id", opportunityId).eq("user_id", currentUserId)
        : await supabase.from("saved_opportunities").insert({ opportunity_id: opportunityId, user_id: currentUserId });
    if (error) {
        saveButton.disabled = false;
        if (eventAlert) {
            eventAlert.textContent = error.message;
            eventAlert.hidden = false;
        }
        showToast("We couldn't update your saved list. Please try again.", "error");
        return;
    }
    await loadOpportunities();
    // Keep the open detail view's Save button in step.
    document.querySelectorAll<HTMLButtonElement>(`[data-save-id="${CSS.escape(opportunityId)}"]`).forEach(button => {
        button.disabled = false;
        button.textContent = savedIds.has(opportunityId) ? "Saved" : "Save";
        button.setAttribute("aria-pressed", String(savedIds.has(opportunityId)));
    });
    showToast(wasSaved ? "Removed from your saved opportunities." : "Opportunity saved.");
}

cardsGrid?.addEventListener("click", handleOpportunityAction);

// ---- Full opportunity detail on card click (events keep their RSVP card) ----
const DETAIL_CARD = ".opp-card:not(.event-opportunity-card)";

function opportunityDetailFromCard(card: HTMLElement): OpportunityDetail {
    const item = card.dataset.opportunityId
        ? content.find(entry => entry.id === card.dataset.opportunityId && entry.type === "opportunity")
        : undefined;
    if (item) {
        const tags = Array.isArray(item.metadata.tags)
            ? item.metadata.tags.flatMap(value => String(value).split(/[,;|]/).map(tag => tag.trim()).filter(Boolean))
            : typeof item.metadata.tags === "string"
                ? item.metadata.tags.split(/[,;|]/).map(tag => tag.trim()).filter(Boolean)
                : [];
        return {
            title: item.title,
            type: getMetadataText(item, "category", "Job"),
            workMode: getMetadataText(item, "work_mode"),
            organization: getMetadataText(item, "organization"),
            summary: item.body,
            tags,
            link: safeHttpUrl(item.metadata.link)
        };
    }
    // Sample cards written in the page: read the details from the card itself.
    const text = (selector: string) => card.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() || "";
    const externalLink = card.querySelector<HTMLAnchorElement>('a[target="_blank"]')?.href || "";
    return {
        title: text("h3"),
        type: text(".opp-type-tag").replace(/\s*·\s*VERIFIED$/i, "") || text(".opp-meta"),
        workMode: (card.dataset.workMode || "").split("|").filter(Boolean).join(", "),
        organization: card.dataset.organization || "",
        summary: card.dataset.summary || text(".opp-summary"),
        tags: (card.dataset.skills || "").split("|").map(tag => tag.trim()).filter(Boolean),
        link: safeHttpUrl(card.dataset.link || externalLink)
    };
}

function markDetailCards() {
    cardsGrid?.querySelectorAll<HTMLElement>(DETAIL_CARD).forEach(card => {
        card.tabIndex = 0;
        card.classList.add("opp-card-clickable");
        card.setAttribute("aria-haspopup", "dialog");
        card.setAttribute("aria-label", `${card.querySelector("h3")?.textContent?.trim() || "Opportunity"}: view full details`);
    });
}

/** Save, Request Referral and Report, shown inside the detail view. */
function detailActions(card: HTMLElement, detail: OpportunityDetail): HTMLElement[] {
    const make = (label: string, className: string, data: Record<string, string> = {}) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `opp-detail-extra-btn ${className}`;
        button.textContent = label;
        Object.assign(button.dataset, data);
        return button;
    };
    const id = card.dataset.opportunityId || "";
    const actions: HTMLElement[] = [];
    if (id) {
        const save = make(savedIds.has(id) ? "Saved" : "Save", "opp-save-btn", { saveId: id });
        save.setAttribute("aria-pressed", String(savedIds.has(id)));
        actions.push(save);
    }
    const referral = make("Request Referral", "opp-referral-btn");
    referral.addEventListener("click", () => openReferralRequest(referralProfile, {
        title: detail.title,
        type: detail.type,
        organization: detail.organization,
        link: detail.link
    }, referral));
    actions.push(referral);
    if (id) actions.push(make("Report", "opp-report-btn", { reportId: id }));
    return actions;
}

function openCardDetail(event: Event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    // Other controls inside a card keep their own behaviour; the View button opens the details.
    if (target.closest("a, button, input, select, textarea, label") && !target.closest("[data-view-opportunity]")) return;
    const card = target.closest<HTMLElement>(DETAIL_CARD);
    if (!card) return;
    const detail = opportunityDetailFromCard(card);
    openOpportunityDetail(detail, card, detailActions(card, detail));
    // The detail view's Save / Report buttons use the same handler as the grid.
    const modal = document.querySelector<HTMLElement>(".opp-detail");
    if (modal && !modal.dataset.actionsBound) {
        modal.dataset.actionsBound = "true";
        modal.addEventListener("click", handleOpportunityAction);
    }
}

cardsGrid?.addEventListener("click", openCardDetail);
cardsGrid?.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (!(event.target instanceof HTMLElement) || !event.target.matches(DETAIL_CARD)) return;
    event.preventDefault();
    openCardDetail(event);
});
markDetailCards();

/* ---------- Opportunities | Gigs & Teams view switch ---------- */
const viewTabs = [document.getElementById("oppViewListings"), document.getElementById("oppViewGigs")].filter(Boolean) as HTMLButtonElement[];
function showView(view: "listings" | "gigs", focus = false) {
    viewTabs.forEach(tab => {
        const selected = (tab.id === "oppViewGigs") === (view === "gigs");
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
        if (selected && focus) tab.focus();
        const panel = document.getElementById(tab.getAttribute("aria-controls") || "");
        if (panel) panel.hidden = !selected;
    });
    if (view === "gigs") {
        void import("./gigs").then(module => {
            void module.initGigs();
            if (window.location.hash === "#teams") module.showTeamsTab();
            else if (window.location.hash !== "#gigs") history.replaceState(null, "", "#gigs");
        });
    } else if (window.location.hash === "#gigs" || window.location.hash === "#teams") {
        history.replaceState(null, "", window.location.pathname + window.location.search);
    }
}
viewTabs.forEach(tab => {
    tab.addEventListener("click", () => showView(tab.id === "oppViewGigs" ? "gigs" : "listings"));
    tab.addEventListener("keydown", event => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        showView(tab.id === "oppViewGigs" ? "listings" : "gigs", true);
    });
});
if (window.location.hash === "#gigs" || window.location.hash === "#teams") showView("gigs");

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
