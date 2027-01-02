import { supabase } from "../lib/supabaseClient";

// Live Impact strip at the top of the alumni dashboard:
// Total Alumni · Cities Connected · Live Opportunities · Projects Shipped.
// Read-only counts from the same tables the portal already reads.

type Stat = { label: string; value: number | null; icon: string; tone: string };

function deadlinePassed(metadata: Record<string, unknown> | null): boolean {
    const raw = metadata?.deadline ?? metadata?.apply_by;
    const date = typeof raw === "string" && raw ? new Date(raw) : null;
    return Boolean(date && !Number.isNaN(date.getTime()) && date.getTime() < Date.now());
}

async function loadStats(): Promise<Stat[]> {
    const [profiles, opportunities, projects] = await Promise.all([
        supabase.from("profiles").select("city").eq("approval_status", "approved"),
        supabase.from("portal_content").select("metadata").eq("type", "opportunity").eq("status", "published"),
        supabase.from("portal_content").select("id", { count: "exact", head: true }).eq("type", "project").eq("status", "approved")
    ]);
    const people = profiles.error ? null : (profiles.data || []) as { city: string | null }[];
    const cities = people
        ? new Set(people.map(person => String(person.city || "").trim().toLowerCase()).filter(Boolean)).size
        : null;
    const live = opportunities.error
        ? null
        : ((opportunities.data || []) as { metadata: Record<string, unknown> | null }[]).filter(item => !deadlinePassed(item.metadata)).length;
    return [
        { label: "Total Alumni", value: people ? people.length : null, icon: "👩‍💻", tone: "is-pink" },
        { label: "Cities Connected", value: cities, icon: "📍", tone: "is-purple" },
        { label: "Live Opportunities", value: live, icon: "💼", tone: "is-honey" },
        { label: "Projects Shipped", value: projects.error ? null : projects.count ?? 0, icon: "🚀", tone: "is-pink" }
    ];
}

function tile(stat: Stat): string {
    const value = stat.value === null ? "—" : stat.value.toLocaleString("en-GB");
    return `
        <div class="at-impact-stat">
            <span class="at-impact-icon ${stat.tone}" aria-hidden="true">${stat.icon}</span>
            <div class="at-impact-text">
                <strong class="at-impact-value">${value}</strong>
                <span class="at-impact-label">${stat.label}</span>
            </div>
        </div>`;
}

export async function renderImpactStrip(): Promise<void> {
    const strip = document.getElementById("impactStrip");
    if (!strip) return;
    try {
        const stats = await loadStats();
        strip.innerHTML = stats.map(tile).join("");
        strip.classList.add("is-ready");
    } catch {
        strip.hidden = true;
    }
}
