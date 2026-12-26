import type { SupabaseClient } from "@supabase/supabase-js";
import "../../css/ai-copilot.css";
import { generateBioDraft } from "../utils/aiHelpers";
import { draftSafePortalOutreach, suggestSkillShareSquad } from "../utils/contestFeatures";
import { addHeaderControls, addMessage, bindDrawer, explainCurrentPage, fillLauncher } from "./copilotUi";

type AlumniCopilotOptions = {
    supabase: SupabaseClient;
    userId: string;
    userEmail?: string;
    profile?: {
        full_name?: string | null;
        skills?: string[] | null;
        fellowship_track?: string | null;
        current_role?: string | null;
        work_mode?: string | null;
        bio?: string | null;
        open_to?: string[] | null;
    };
};

type Mentor = {
    id: string;
    full_name: string;
    skills: string[] | null;
    fellowship_track: string | null;
    current_role: string | null;
    city: string | null;
    linkedin_url: string | null;
};

type ApprovedProfile = Mentor & {
    full_name: string;
};

type PortalItem = {
    id: string;
    type: string;
    title: string;
    body: string;
    metadata: Record<string, unknown>;
    created_at: string;
};

const GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY?.trim();

function words(values: readonly string[]): Set<string> {
    return new Set(values.flatMap(value => value.toLowerCase().match(/[a-z0-9+#]+/g) || []));
}

function mentorScore(mentor: Mentor, profile: AlumniCopilotOptions["profile"]): number {
    const userWords = words([
        ...(profile?.skills || []),
        profile?.fellowship_track || "",
        profile?.current_role || ""
    ]);
    const mentorWords = words([
        ...(mentor.skills || []),
        mentor.fellowship_track || "",
        mentor.current_role || ""
    ]);
    return Array.from(userWords).filter(word => mentorWords.has(word)).length;
}

function formatMentor(mentor: Mentor): string {
    const details = [mentor.current_role, mentor.fellowship_track, mentor.city].filter(Boolean).join(" · ");
    const skills = (mentor.skills || []).slice(0, 4).join(", ");
    return `${mentor.full_name}${details ? ` — ${details}` : ""}${skills ? `\nSkills: ${skills}` : ""}`;
}

function formatOpportunity(item: PortalItem): string {
    const organization = typeof item.metadata.organization === "string" ? item.metadata.organization : "";
    const category = typeof item.metadata.category === "string" ? item.metadata.category : "";
    const date = new Date(item.created_at);
    const dateLabel = Number.isNaN(date.getTime()) ? "" : ` · ${date.toLocaleDateString("en-PK", { day: "numeric", month: "short" })}`;
    return `${item.title}${organization || category ? ` — ${organization || category}` : ""}${dateLabel}`;
}

async function queryPublishedContent(supabase: SupabaseClient): Promise<PortalItem[]> {
    const requested = await supabase
        .from("portal_content")
        .select("id, type, title, body, metadata, created_at")
        .in("type", ["opportunity", "event"])
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(8);
    if (!requested.error) return (requested.data || []) as PortalItem[];
    if (!/is_published|column/i.test(requested.error.message)) throw requested.error;

    const compatible = await supabase
        .from("portal_content")
        .select("id, type, title, body, metadata, created_at")
        .in("type", ["opportunity", "event"])
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(8);
    if (compatible.error) throw compatible.error;
    return (compatible.data || []) as PortalItem[];
}

async function askGemini(question: string, profile: AlumniCopilotOptions["profile"]): Promise<string> {
    if (!GEMINI_API_KEY) {
        const normalized = question.toLowerCase();
        if (normalized.includes("mentor")) {
            return "Use the Find Mentors action to see approved alumnae matched to your skills and fellowship track.";
        }
        if (normalized.includes("job") || normalized.includes("opportunity") || normalized.includes("event")) {
            return "Use the Summarize opportunities action for a quick overview of active jobs, fellowships, and events.";
        }
        if (normalized.includes("message") || normalized.includes("outreach") || normalized.includes("network")) {
            return "Use the Draft intro/referral note action for a ready-to-copy, skills-aware note.";
        }
        if (normalized.includes("bio")) {
            return "Use the Polish My Bio action to create a concise professional bio from your profile.";
        }
        if (normalized.includes("safe") || normalized.includes("company") || normalized.includes("workplace")) {
            return "Use the Check company safety tips action for a short checklist and the latest alumni safety reviews.";
        }
        return "I can summarize opportunities, draft intro or referral notes, share company safety tips, and explain this page. Choose a quick action or ask a career question.";
    }

    const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                contents: [{
                    role: "user",
                    parts: [{ text: `You are the Alumni Career and Network Copilot for AuratTech. Answer in concise, clean English about careers, mentoring, networking, opportunities, and professional bios. Use the profile context below and do not invent people or opportunities.\n\nProfile context: ${JSON.stringify(profile || {})}\n\nAlumni question: ${question}` }]
                }],
                generationConfig: { temperature: 0.4, maxOutputTokens: 450 }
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

export function mountAlumniCopilot(options: AlumniCopilotOptions): () => void {
    if (document.querySelector(".at-ai-root")) return () => undefined;

    const root = document.createElement("section");
    root.className = "at-ai-root at-ai-alumni";
    root.setAttribute("aria-label", "Alumni AI Assistant");
    const launcher = document.createElement("button");
    launcher.type = "button";
    launcher.className = "at-ai-launcher";
    fillLauncher(launcher, "✨", "Alumni AI Assistant");
    launcher.setAttribute("aria-expanded", "false");
    launcher.setAttribute("aria-controls", "at-alumni-copilot-drawer");

    const drawer = document.createElement("div");
    drawer.id = "at-alumni-copilot-drawer";
    drawer.className = "at-ai-drawer";
    drawer.hidden = true;
    const header = document.createElement("header");
    header.className = "at-ai-header";
    const heading = document.createElement("div");
    const title = document.createElement("h2");
    title.className = "at-ai-title";
    title.textContent = "Alumni Career & Network Copilot";
    const subtitle = document.createElement("p");
    subtitle.className = "at-ai-subtitle";
    subtitle.textContent = "Career, mentoring, and networking support";
    heading.append(title, subtitle);
    const close = document.createElement("button");
    close.type = "button";
    close.className = "at-ai-close";
    close.setAttribute("aria-label", "Close Alumni AI Assistant");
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
    input.placeholder = "Ask about your career or network...";
    input.setAttribute("aria-label", "Ask the Alumni AI Assistant");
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
    let mentors: Mentor[] = [];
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
    const greet = () => addMessage(messages, "Hello! Pick a quick action below, or ask me about opportunities, intros and referrals, workplace safety, or this page.", "assistant", false);
    addHeaderControls(heading, header, close, "Alumni", () => {
        if (busy) return;
        messages.replaceChildren();
        mentors = [];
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
    makeChip("📊 Summarize opportunities", async () => {
        if (busy) return;
        setBusy(true);
        addMessage(messages, "Summarize the latest opportunities for me.", "user");
        try {
            const items = await queryPublishedContent(options.supabase);
            if (!items.length) {
                addMessage(messages, "No active opportunities or events are available yet.", "assistant");
                return;
            }
            const opportunities = items.filter(item => item.type === "opportunity");
            const events = items.filter(item => item.type === "event");
            const categories = new Map<string, number>();
            opportunities.forEach(item => {
                const category = typeof item.metadata.category === "string" && item.metadata.category ? item.metadata.category : "General";
                categories.set(category, (categories.get(category) || 0) + 1);
            });
            const mix = Array.from(categories, ([name, count]) => `${name} (${count})`).join(", ");
            const lines = [
                `Opportunity summary: ${opportunities.length} recent opportunit${opportunities.length === 1 ? "y" : "ies"} and ${events.length} event${events.length === 1 ? "" : "s"}.`,
                mix ? `Mix: ${mix}.` : "",
                "",
                ...items.slice(0, 5).map(item => `• ${formatOpportunity(item)}`),
                "",
                "Open Verified Opportunities to save or apply."
            ].filter((line, index, all) => line || (index > 0 && all[index - 1]));
            addMessage(messages, lines.join("\n"), "assistant");
        } catch (error) {
            showError(error);
        } finally {
            setBusy(false);
        }
    });

    makeChip("✉️ Draft intro/referral note", () => {
        addMessage(messages, "Draft an intro or referral note for me.", "user");
        const note = draftSafePortalOutreach({
            recipientName: mentors[0]?.full_name,
            senderName: options.profile?.full_name || "",
            skills: options.profile?.skills || [],
            purpose: "learn about your team and ask whether you would feel comfortable referring me for a suitable role"
        });
        addMessage(messages, `${note}\n\nTip: share your CV only after they agree, and keep the conversation on the AuratTech portal or LinkedIn.`, "assistant");
    });

    makeChip("🛡️ Check company safety tips", async () => {
        if (busy) return;
        setBusy(true);
        addMessage(messages, "What should I check before joining a company?", "user");
        const tips = [
            "Company safety checklist",
            "• Look for a real company website, LinkedIn page and office address.",
            "• Never pay a fee or deposit to apply, train or get hired.",
            "• Ask for a written offer with role, salary and working hours.",
            "• Ask about the harassment policy and who you can report to.",
            "• Prefer video interviews with company email addresses, not personal chats only.",
            "• Tell someone you trust when and where you have an in-person interview."
        ];
        try {
            const { data, error } = await options.supabase
                .from("portal_content")
                .select("metadata, created_at")
                .eq("type", "safety_review")
                .eq("status", "published")
                .order("created_at", { ascending: false })
                .limit(5);
            if (error) throw error;
            const reviews = (data || []).map(row => {
                const meta = (row.metadata || {}) as Record<string, unknown>;
                const name = typeof meta.company_name === "string" && meta.company_name ? meta.company_name : "Workplace";
                const rating = typeof meta.rating === "number" && meta.rating > 0 ? ` · ${meta.rating}/5` : "";
                return `• ${name}${rating}`;
            });
            if (reviews.length) tips.push("", "Latest alumni safety reviews", ...reviews);
        } catch {
            // Reviews are optional here; the checklist still helps.
        } finally {
            tips.push("", "Open Company Safety Reviews for the full reviews.");
            addMessage(messages, tips.join("\n"), "assistant");
            setBusy(false);
        }
    });

    makeChip("🧭 Explain current page", () => {
        addMessage(messages, "Explain this page.", "user");
        addMessage(messages, explainCurrentPage(), "assistant");
    });

    makeChip("👩‍💻 Find Mentors", async () => {
        if (busy) return;
        setBusy(true);
        addMessage(messages, "Finding approved mentors matched to your profile...", "user");
        try {
            const { data, error } = await options.supabase
                .from("profiles")
                .select("id, full_name, skills, fellowship_track, current_role, city, linkedin_url")
                .eq("approval_status", "approved")
                .neq("id", options.userId)
                .limit(60);
            if (error) throw error;
            mentors = (data || [])
                .map(mentor => ({ mentor, score: mentorScore(mentor, options.profile) }))
                .sort((left, right) => right.score - left.score)
                .map(entry => entry.mentor)
                .slice(0, 5);
            addMessage(
                messages,
                mentors.length
                    ? `Mentor matches\n${mentors.map(formatMentor).join("\n\n")}`
                    : "No approved mentor matches are available yet.",
                "assistant"
            );
        } catch (error) {
            showError(error);
        } finally {
            setBusy(false);
        }
    });

    makeChip("🤝 Skill-Share Squad", async () => {
        if (busy) return;
        setBusy(true);
        addMessage(messages, "Finding approved alumnae for a skill-share squad...", "user");
        try {
            const { data, error } = await options.supabase
                .from("profiles")
                .select("id, full_name, skills, fellowship_track, current_role, city")
                .eq("approval_status", "approved")
                .neq("id", options.userId)
                .limit(80);
            if (error) throw error;
            const squad = suggestSkillShareSquad(
                {
                    skills: options.profile?.skills || [],
                    fellowship_track: options.profile?.fellowship_track || "",
                    current_role: options.profile?.current_role || ""
                },
                (data || []) as ApprovedProfile[]
            );
            addMessage(
                messages,
                squad.length
                    ? `Suggested skill-share squad\n${squad.map(profile => `${profile.full_name} — ${profile.city || "City not shared"}${profile.skills?.length ? ` · ${profile.skills.slice(0, 4).join(", ")}` : ""}`).join("\n")}`
                    : "Add skills or a fellowship track to your profile to receive squad suggestions.",
                "assistant"
            );
        } catch (error) {
            showError(error);
        } finally {
            setBusy(false);
        }
    });

    makeChip("📝 Polish My Bio", () => {
        const bio = generateBioDraft({
            fullName: options.profile?.full_name || "",
            track: options.profile?.fellowship_track || "",
            skills: options.profile?.skills || [],
            currentRole: options.profile?.current_role || "",
            workMode: options.profile?.work_mode || "",
            interests: options.profile?.open_to || []
        }, {
            existingText: options.profile?.bio || "",
            variation: 1
        });
        addMessage(messages, bio, "assistant");
    });

    bindDrawer(launcher, drawer, close, input);
    compose.addEventListener("submit", event => {
        event.preventDefault();
        const question = input.value.trim();
        input.value = "";
        if (!question || busy) return;
        addMessage(messages, question, "user");
        setBusy(true);
        void askGemini(question, options.profile)
            .then(answer => addMessage(messages, answer, "assistant"))
            .catch(showError)
            .finally(() => setBusy(false));
    });

    greet();
    return () => root.remove();
}
