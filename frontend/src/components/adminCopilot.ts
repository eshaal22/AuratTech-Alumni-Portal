import type { SupabaseClient } from "@supabase/supabase-js";
import "../../css/ai-copilot.css";
import { addHeaderControls, addMessage, bindDrawer, fillLauncher } from "./copilotUi";

type AdminCopilotOptions = {
    supabase: SupabaseClient;
};

type ContentRow = {
    id: string;
    type: string;
    title: string | null;
    body: string | null;
    status: string | null;
    metadata: Record<string, unknown> | null;
    created_at: string;
};

const RISK_WORDS = ["fee", "deposit", "pay to", "payment", "registration charge", "whatsapp only", "telegram", "urgent hiring", "no interview", "guaranteed", "crypto", "investment"];

function listingRisks(row: ContentRow): string[] {
    const text = `${row.title || ""} ${row.body || ""}`.toLowerCase();
    const meta = row.metadata || {};
    const link = typeof meta.link === "string" ? meta.link.trim() : "";
    const organization = typeof meta.organization === "string" ? meta.organization.trim() : "";
    const risks = RISK_WORDS.filter(word => text.includes(word)).map(word => `mentions "${word}"`);
    if (!link) risks.push("no apply link");
    else if (!/^https:\/\//i.test(link)) risks.push("link is not https");
    else if (/bit\.ly|tinyurl|forms\.gle|wa\.me/i.test(link)) risks.push("shortened or chat link");
    if (!organization) risks.push("no organization named");
    return risks;
}

type ProfileRow = {
    full_name: string;
    cluster: string | null;
    city: string | null;
};

const GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY?.trim();

async function askGemini(question: string): Promise<string> {
    if (!GEMINI_API_KEY) {
        const normalized = question.toLowerCase();
        if (normalized.includes("approval")) {
            return "Use the Summarize pending reviews action to see who and what is waiting, or Draft approval reply for a welcome message.";
        }
        if (normalized.includes("announcement") || normalized.includes("opportunity")) {
            return "Use the Draft Announcement action for a ready-to-copy announcement or opportunity post.";
        }
        if (normalized.includes("stat") || normalized.includes("count")) {
            return "Use the Portal Stats action for live approved alumni, pending profile, and published content counts.";
        }
        if (normalized.includes("risk") || normalized.includes("scam") || normalized.includes("flag")) {
            return "Use the Flag risky listing action to check recent opportunities for fees, missing links and other warning signs.";
        }
        if (normalized.includes("digest") || normalized.includes("week")) {
            return "Use the Weekly alumni digest action for a ready-to-share summary of the last 7 days.";
        }
        return "I can draft approval replies, flag risky listings, summarize pending reviews, and write a weekly alumni digest. Choose a quick action or ask a management question.";
    }

    const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                contents: [{
                    role: "user",
                    parts: [{ text: `You are the Admin Control Copilot for AuratTech. Answer in concise, clean English about profile approvals, announcements, portal activity, and alumna administration. Do not invent records.\n\nAdmin question: ${question}` }]
                }],
                generationConfig: { temperature: 0.3, maxOutputTokens: 450 }
            })
        }
    );
    if (!response.ok) throw new Error(`AI service request failed (${response.status}).`);
    const payload = await response.json() as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const answer = payload.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("").trim();
    if (!answer) throw new Error("The AI service returned an empty response.");
    return answer;
}

export function mountAdminCopilot({ supabase }: AdminCopilotOptions): () => void {
    if (document.querySelector(".at-ai-root")) return () => undefined;

    const root = document.createElement("section");
    root.className = "at-ai-root at-ai-admin";
    root.setAttribute("aria-label", "Admin AI Copilot");
    const launcher = document.createElement("button");
    launcher.type = "button";
    launcher.className = "at-ai-launcher";
    fillLauncher(launcher, "🛡️", "Admin AI Copilot");
    launcher.setAttribute("aria-expanded", "false");
    launcher.setAttribute("aria-controls", "at-admin-copilot-drawer");

    const drawer = document.createElement("div");
    drawer.id = "at-admin-copilot-drawer";
    drawer.className = "at-ai-drawer";
    drawer.hidden = true;
    const header = document.createElement("header");
    header.className = "at-ai-header";
    const heading = document.createElement("div");
    const title = document.createElement("h2");
    title.className = "at-ai-title";
    title.textContent = "Admin Control Copilot";
    const subtitle = document.createElement("p");
    subtitle.className = "at-ai-subtitle";
    subtitle.textContent = "One-touch portal management";
    heading.append(title, subtitle);
    const close = document.createElement("button");
    close.type = "button";
    close.className = "at-ai-close";
    close.setAttribute("aria-label", "Close Admin AI Copilot");
    close.textContent = "×";
    header.append(heading);

    const body = document.createElement("div");
    body.className = "at-ai-body";
    const chips = document.createElement("div");
    chips.className = "at-ai-chips";
    const messages = document.createElement("div");
    messages.className = "at-ai-messages";
    messages.setAttribute("role", "log");
    messages.setAttribute("aria-live", "polite");
    const compose = document.createElement("form");
    compose.className = "at-ai-compose";
    const input = document.createElement("input");
    input.className = "at-ai-input";
    input.type = "text";
    input.placeholder = "Ask about portal management...";
    input.setAttribute("aria-label", "Ask the Admin AI Copilot");
    input.maxLength = 500;
    const send = document.createElement("button");
    send.type = "submit";
    send.className = "at-ai-send";
    send.textContent = "Send";
    compose.append(input, send);
    body.append(chips, messages, compose);
    drawer.append(header, body);
    root.append(drawer, launcher);
    document.body.append(root);

    let busy = false;
    const setBusy = (value: boolean) => {
        busy = value;
        send.disabled = value;
        chips.querySelectorAll<HTMLButtonElement>("button").forEach(button => {
            button.disabled = value;
        });
    };
    const showError = (error: unknown) => {
        addMessage(messages, error instanceof Error ? error.message : "Something went wrong. Please try again.", "error");
    };
    const greet = () => addMessage(messages, "Hello! Pick a quick action below, or ask me about approvals, listings, pending reviews, or the weekly digest.", "assistant", false);
    addHeaderControls(heading, header, close, "Admin", () => {
        if (busy) return;
        messages.replaceChildren();
        greet();
        input.focus();
    });
    const makeChip = (label: string, action: () => void | Promise<void>) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "at-ai-chip";
        button.textContent = label;
        button.addEventListener("click", () => void action());
        chips.append(button);
    };
    makeChip("✅ Draft approval reply", async () => {
        if (busy) return;
        setBusy(true);
        addMessage(messages, "Draft an approval reply.", "user");
        try {
            const { data, error } = await supabase
                .from("profiles")
                .select("full_name, cluster")
                .eq("approval_status", "pending")
                .order("created_at", { ascending: false })
                .limit(1);
            if (error) throw error;
            const next = (data || [])[0] as Pick<ProfileRow, "full_name" | "cluster"> | undefined;
            const name = next?.full_name?.trim().split(/\s+/)[0] || "there";
            const reply = `Hello ${name},\n\nWelcome to the AuratTech Alumni Network! Your profile${next?.cluster ? ` for ${next.cluster}` : ""} has been approved, and you now have full access to the portal.\n\nYou can explore verified opportunities, connect with alumnae in the directory, join community discussions, and share your projects. Take a moment to complete your profile so the right people can find you.\n\nWe are glad you are here.\nThe AuratTech Team`;
            addMessage(messages, reply, "assistant");
        } catch (error) {
            showError(error);
        } finally {
            setBusy(false);
        }
    });

    makeChip("🚩 Flag risky listing", async () => {
        if (busy) return;
        setBusy(true);
        addMessage(messages, "Check recent listings for warning signs.", "user");
        try {
            const { data, error } = await supabase
                .from("portal_content")
                .select("id, type, title, body, status, metadata, created_at")
                .eq("type", "opportunity")
                .order("created_at", { ascending: false })
                .limit(40);
            if (error) throw error;
            const flagged = ((data || []) as ContentRow[])
                .map(row => ({ row, risks: listingRisks(row) }))
                .filter(entry => entry.risks.length)
                .sort((left, right) => right.risks.length - left.risks.length)
                .slice(0, 6);
            addMessage(
                messages,
                flagged.length
                    ? `Listings to review (${flagged.length})\n${flagged.map(({ row, risks }) => `• ${row.title || "Untitled listing"}${row.status ? ` [${row.status}]` : ""}\n  ${risks.join(", ")}`).join("\n")}\n\nOpen Verified Opportunities in the Control Center to edit or remove them.`
                    : "No warning signs found in the 40 most recent listings.",
                "assistant"
            );
        } catch (error) {
            showError(error);
        } finally {
            setBusy(false);
        }
    });

    makeChip("🗂️ Summarize pending reviews", async () => {
        if (busy) return;
        setBusy(true);
        addMessage(messages, "Summarize everything waiting for review.", "user");
        try {
            const [profiles, content] = await Promise.all([
                supabase
                    .from("profiles")
                    .select("full_name, cluster, city")
                    .eq("approval_status", "pending")
                    .order("created_at", { ascending: false })
                    .limit(50),
                supabase
                    .from("portal_content")
                    .select("type")
                    .eq("status", "pending")
                    .limit(200)
            ]);
            if (profiles.error) throw profiles.error;
            const people = (profiles.data || []) as ProfileRow[];
            const byCluster = new Map<string, number>();
            people.forEach(profile => byCluster.set(profile.cluster || "No cluster", (byCluster.get(profile.cluster || "No cluster") || 0) + 1));
            const byType = new Map<string, number>();
            (content.error ? [] : content.data || []).forEach(row => {
                const label = String(row.type || "item").replace(/_/g, " ");
                byType.set(label, (byType.get(label) || 0) + 1);
            });
            const lines = [
                `Pending alumni applications: ${people.length}`,
                ...Array.from(byCluster, ([cluster, count]) => `• ${cluster}: ${count}`),
                ...people.slice(0, 8).map(profile => `  – ${profile.full_name || "Unnamed member"}${profile.city ? `, ${profile.city}` : ""}`),
                "",
                `Pending content: ${Array.from(byType.values()).reduce((sum, count) => sum + count, 0)}`,
                ...Array.from(byType, ([type, count]) => `• ${type}: ${count}`)
            ];
            addMessage(messages, lines.join("\n"), "assistant");
        } catch (error) {
            showError(error);
        } finally {
            setBusy(false);
        }
    });

    makeChip("📰 Weekly alumni digest", async () => {
        if (busy) return;
        setBusy(true);
        addMessage(messages, "Write this week's alumni digest.", "user");
        try {
            const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
            const [content, joined] = await Promise.all([
                supabase
                    .from("portal_content")
                    .select("type, title, created_at")
                    .in("type", ["announcement", "opportunity", "event", "project"])
                    .eq("status", "published")
                    .gte("created_at", since)
                    .order("created_at", { ascending: false })
                    .limit(40),
                supabase
                    .from("profiles")
                    .select("id", { count: "exact", head: true })
                    .eq("approval_status", "approved")
                    .gte("created_at", since)
            ]);
            if (content.error) throw content.error;
            const rows = content.data || [];
            const section = (type: string, heading: string) => {
                const titles = rows.filter(row => row.type === type).slice(0, 4).map(row => `• ${row.title || "Untitled"}`);
                return titles.length ? [heading, ...titles, ""] : [];
            };
            const newMembers = joined.error ? 0 : joined.count || 0;
            const digest = [
                "AuratTech Alumni Weekly Digest",
                "",
                newMembers ? `Welcome to ${newMembers} new alumna${newMembers === 1 ? "" : "e"} who joined this week!` : "",
                ...section("announcement", "News"),
                ...section("opportunity", "New opportunities"),
                ...section("event", "Upcoming events"),
                ...section("project", "Project spotlight"),
                rows.length ? "Log in to the portal to read more, apply and RSVP." : "It was a quiet week. Share an opportunity or event to get things moving!",
                "",
                "Empowering Women Through Technology Education, and that means you."
            ].filter((line, index, all) => line || (index > 0 && all[index - 1]));
            addMessage(messages, digest.join("\n"), "assistant");
        } catch (error) {
            showError(error);
        } finally {
            setBusy(false);
        }
    });

    makeChip("✍️ Draft Announcement", () => {
        const draft = "AuratTech Community Announcement\n\nWe are pleased to share a new opportunity with the AuratTech alumni community. Please review the details, eligibility, and application deadline, then apply through the official link. We encourage alumnae to share this opportunity with others who may benefit.\n\nThank you for being part of our community.";
        addMessage(messages, draft, "assistant");
    });

    makeChip("📊 Portal Stats", async () => {
        if (busy) return;
        setBusy(true);
        addMessage(messages, "Loading live portal statistics...", "user");
        try {
            const [profiles, content] = await Promise.all([
                supabase.from("profiles").select("approval_status"),
                supabase.from("portal_content").select("status")
            ]);
            if (profiles.error) throw profiles.error;
            if (content.error) throw content.error;
            const approved = (profiles.data || []).filter(row => row.approval_status === "approved").length;
            const pending = (profiles.data || []).filter(row => row.approval_status === "pending").length;
            const published = (content.data || []).filter(row => row.status === "published").length;
            addMessage(messages, `Portal Stats\nApproved alumni: ${approved}\nPending profiles: ${pending}\nPublished items: ${published}`, "assistant");
        } catch (error) {
            showError(error);
        } finally {
            setBusy(false);
        }
    });

    makeChip("🔍 Find Alumna", async () => {
        if (busy) return;
        const query = window.prompt("Enter a name, city, or cluster.");
        if (!query?.trim()) return;
        setBusy(true);
        addMessage(messages, `Searching for "${query.trim()}"...`, "user");
        try {
            const { data, error } = await supabase
                .from("profiles")
                .select("full_name, cluster, city, fellowship_track, current_role")
                .limit(200);
            if (error) throw error;
            const needle = query.trim().toLowerCase();
            const matches = (data || []).filter(profile => [
                profile.full_name,
                profile.cluster,
                profile.city
            ].some(value => (value || "").toLowerCase().includes(needle))).slice(0, 10);
            const summary = matches.length
                ? matches.map(profile => `${profile.full_name || "Unnamed member"} — ${profile.cluster || "No cluster"}${profile.city ? `, ${profile.city}` : ""}${profile.current_role ? ` · ${profile.current_role}` : ""}`).join("\n")
                : `No alumna matches "${query.trim()}".`;
            addMessage(messages, summary, "assistant");
        } catch (error) {
            showError(error);
        } finally {
            setBusy(false);
        }
    });

    bindDrawer(launcher, drawer, close, input);
    compose.addEventListener("submit", event => {
        event.preventDefault();
        const question = input.value.trim();
        input.value = "";
        if (!question || busy) return;
        addMessage(messages, question, "user");
        setBusy(true);
        void askGemini(question)
            .then(answer => addMessage(messages, answer, "assistant"))
            .catch(showError)
            .finally(() => setBusy(false));
    });

    greet();
    return () => root.remove();
}
