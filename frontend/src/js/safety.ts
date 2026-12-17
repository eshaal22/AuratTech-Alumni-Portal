import { supabase } from "../lib/supabaseClient";
import { reportCommunityPost } from "./community";
import { hydratePortalHeader } from "../lib/portalData";
import { routeGuard } from "../lib/routeGuard";

void routeGuard;
void hydratePortalHeader();

type SafetyReview = {
  id: string;
  companyName: string;
  city: string;
  workMode: string;
  rating: number;
  tags: string[];
  notes: string;
};

const safetyGrid = document.getElementById("safetyGrid");
const emptySafetyState = document.getElementById("emptySafetyState");
const safetySummary = document.getElementById("safetySummary");
const searchInput = document.getElementById("searchCompanyInput") as HTMLInputElement | null;
const cityFilter = document.getElementById("cityFilter") as HTMLSelectElement | null;
const workModeFilter = document.getElementById("workModeFilter") as HTMLSelectElement | null;
const ratingFilter = document.getElementById("ratingFilter") as HTMLSelectElement | null;
let safetyReviews: SafetyReview[] = [];

function escapeText(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderSafetyReviews(): void {
  if (!safetyGrid) return;
  const query = searchInput?.value.trim().toLowerCase() || "";
  const city = cityFilter?.value || "all";
  const workMode = workModeFilter?.value || "all";
  const rating = ratingFilter?.value === "all" ? 0 : Number(ratingFilter?.value || 0);
  const filtered = safetyReviews.filter(review =>
    (city === "all" || review.city === city)
    && (workMode === "all" || review.workMode === workMode)
    && review.rating >= rating
    && (!query || [review.companyName, review.city, review.workMode, review.notes, ...review.tags].join(" ").toLowerCase().includes(query))
  );

  safetyGrid.innerHTML = filtered.map(review => `
    <article class="safety-card">
      <h3>${escapeText(review.companyName)}</h3>
      <p>${escapeText(review.city)} · ${escapeText(review.workMode)} · ${review.rating.toFixed(1)}★</p>
      <p>${escapeText(review.notes)}</p>
      <div class="safety-tags">${review.tags.map(tag => `<span>${escapeText(tag)}</span>`).join("")}</div>
      <button type="button" class="secondary-action" data-safety-report="${escapeText(review.id)}">Report</button>
    </article>
  `).join("");
  if (safetySummary) safetySummary.textContent = `Showing ${filtered.length} of ${safetyReviews.length} verified workplace safety entries`;
  if (emptySafetyState) emptySafetyState.hidden = filtered.length > 0;
  safetyGrid.hidden = filtered.length === 0;
}

async function loadSafetyReviews(): Promise<void> {
  const { data, error } = await supabase
    .from("portal_content")
    .select("id, body, metadata")
    .eq("type", "safety_review")
    .eq("status", "published")
    .order("created_at", { ascending: false });
  if (error) {
    if (safetySummary) safetySummary.textContent = error.message;
    return;
  }
  safetyReviews = (data || []).map(row => ({
    id: String(row.id),
    companyName: typeof row.metadata?.company_name === "string" ? row.metadata.company_name : "Workplace",
    city: typeof row.metadata?.city === "string" ? row.metadata.city : "",
    workMode: typeof row.metadata?.work_mode === "string" ? row.metadata.work_mode : "",
    rating: typeof row.metadata?.rating === "number" ? row.metadata.rating : 0,
    tags: Array.isArray(row.metadata?.tags) ? row.metadata.tags.map(String) : [],
    notes: String(row.body || ""),
  }));
  const cities = Array.from(new Set(safetyReviews.map(review => review.city).filter(Boolean))).sort();
  if (cityFilter) {
    cityFilter.querySelectorAll("option:not(:first-child)").forEach(option => option.remove());
    cities.forEach(city => {
      const option = document.createElement("option");
      option.value = city;
      option.textContent = city;
      cityFilter.appendChild(option);
    });
  }
  renderSafetyReviews();
}

const modal = document.getElementById("reviewModal");
const openModalButton = document.getElementById("openReviewModalBtn");
const closeModalButton = document.getElementById("closeReviewModalBtn");
const cancelModalButton = document.getElementById("cancelReviewModalBtn");
const reviewForm = document.getElementById("safetyReviewForm") as HTMLFormElement | null;

function closeReviewModal(): void {
  if (modal) modal.hidden = true;
}

openModalButton?.addEventListener("click", () => {
  if (modal) modal.hidden = false;
});
closeModalButton?.addEventListener("click", closeReviewModal);
cancelModalButton?.addEventListener("click", closeReviewModal);
modal?.addEventListener("click", event => {
  if (event.target === modal) closeReviewModal();
});

reviewForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const submitButton = document.getElementById("reviewSubmitButton") as HTMLButtonElement | null;
  const companyName = (document.getElementById("companyNameInput") as HTMLInputElement | null)?.value.trim() || "";
  const city = (document.getElementById("companyCityInput") as HTMLInputElement | null)?.value.trim() || "";
  const workMode = (document.getElementById("companyModeInput") as HTMLSelectElement | null)?.value || "";
  const rating = Number((document.getElementById("companyRatingInput") as HTMLSelectElement | null)?.value || 0);
  const tags = ((document.getElementById("companyTagsInput") as HTMLInputElement | null)?.value || "")
    .split(",")
    .map(tag => tag.trim())
    .filter(Boolean);
  const notes = (document.getElementById("companyNotesInput") as HTMLTextAreaElement | null)?.value.trim() || "";
  if (!companyName || !city || !notes) return;
  if (submitButton) submitButton.disabled = true;
  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData.user) {
    if (submitButton) submitButton.disabled = false;
    if (safetySummary) safetySummary.textContent = authError?.message || "Sign in to submit a safety review.";
    return;
  }
  const { error } = await supabase.from("portal_content").insert({
    type: "safety_review",
    created_by: userData.user.id,
    title: `Safety review: ${companyName}`,
    body: notes,
    status: "published",
    metadata: {
      company_name: companyName,
      city,
      work_mode: workMode,
      rating,
      tags,
      anonymous: (document.getElementById("reviewAnonymousInput") as HTMLInputElement | null)?.checked ?? true,
    },
  });
  if (submitButton) submitButton.disabled = false;
  if (error) {
    if (safetySummary) safetySummary.textContent = error.message;
    return;
  }
  reviewForm.reset();
  closeReviewModal();
  await loadSafetyReviews();
});

safetyGrid?.addEventListener("click", async event => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const button = target.closest<HTMLButtonElement>("[data-safety-report]");
  const postId = button?.dataset.safetyReport;
  if (!button || !postId) return;
  const reason = window.prompt("Why are you reporting this safety review?");
  if (!reason?.trim()) return;
  button.disabled = true;
  try {
    await flagPostAsUnsafe(postId, reason.trim());
    button.textContent = "Reported";
  } catch (error) {
    button.disabled = false;
    if (safetySummary) {
      safetySummary.textContent = error instanceof Error ? error.message : "Could not submit report.";
    }
  }
});

searchInput?.addEventListener("input", renderSafetyReviews);
cityFilter?.addEventListener("change", renderSafetyReviews);
workModeFilter?.addEventListener("change", renderSafetyReviews);
ratingFilter?.addEventListener("change", renderSafetyReviews);

document.getElementById("resetFiltersBtn")?.addEventListener("click", () => {
  if (searchInput) searchInput.value = "";
  if (cityFilter) cityFilter.value = "all";
  if (workModeFilter) workModeFilter.value = "all";
  if (ratingFilter) ratingFilter.value = "all";
  renderSafetyReviews();
});
document.getElementById("emptyResetBtn")?.addEventListener("click", () => {
  if (searchInput) searchInput.value = "";
  if (cityFilter) cityFilter.value = "all";
  if (workModeFilter) workModeFilter.value = "all";
  if (ratingFilter) ratingFilter.value = "all";
  renderSafetyReviews();
});

void loadSafetyReviews();

export interface SafetySettings {
  hidePhoto: boolean;
  hideContactInfo: boolean;
  portalContactOnly: boolean;
}

const DEFAULT_SAFETY: SafetySettings = {
  hidePhoto: false,
  hideContactInfo: true,
  portalContactOnly: true,
};

export function sanitizePublicProfile<T extends Record<string, unknown>>(profile: T): T & {
  display_avatar: string | null;
  contact_protected: boolean;
} {
  const hidePhoto = Boolean(profile.hide_photo);
  const avatarUrl = typeof profile.avatar_url === "string" ? profile.avatar_url : null;

  const safeCopy: Record<string, unknown> = { ...profile };
  delete safeCopy.phone;
  delete safeCopy.phone_number;
  delete safeCopy.address;
  delete safeCopy.home_address;

  return {
    ...(safeCopy as T),
    display_avatar: hidePhoto ? null : avatarUrl,
    contact_protected: true,
  };
}

export async function saveSafetyPreferences(prefs: Partial<SafetySettings>): Promise<SafetySettings> {
  const merged: SafetySettings = { ...DEFAULT_SAFETY, ...prefs };
  const { data: userRes } = await supabase.auth.getUser();

  if (userRes?.user) {
    await supabase
      .from("profiles")
      .update({ hide_photo: merged.hidePhoto })
      .eq("id", userRes.user.id);
  }

  return merged;
}

export async function flagPostAsUnsafe(postId: string, reason = "Reported by user"): Promise<boolean> {
  if (!postId || postId.startsWith("seed-")) return true;
  await reportCommunityPost(postId, reason);
  return true;
}