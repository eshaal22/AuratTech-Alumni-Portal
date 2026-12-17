import type { SupabaseClient } from "@supabase/supabase-js";
import "../../css/ai-copilot.css";
import { generateBioDraft } from "../utils/aiHelpers";
import { draftSafePortalOutreach, suggestSkillShareSquad } from "../utils/contestFeatures";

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

function addMessage(container: HTMLElement, text: string, role: "assistant" | "user" | "error"): HTMLParagraphElement {
    const message = document.createElement("p");
    message.className = "at-ai-message";
    message.dataset.role = role;
    message.textContent = text;
    container.append(message);
    container.scrollTop = container.scrollHeight;
    return message;
}

async function copyText(text: string): Promise<void> {
    if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        return;
    }
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.append(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    if (!copied) throw new Error("Copying is not available in this browser.");
}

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
            return "Use the Latest Opportunities action to see active jobs, fellowships, and events.";
        }
        if (normalized.includes("message") || normalized.includes("outreach") || normalized.includes("network")) {
            return "Use the Networking Message action for a one-click, skills-aware outreach message.";
        }
        if (normalized.includes("bio")) {
            return "Use the Polish My Bio action to create a concise professional bio from your profile.";
        }
        return "I can help with mentors, opportunities, networking messages, and profile bios. Choose a quick action or ask a career question.";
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
    launcher.textContent = "✨ Alumni AI Assistant";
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
    header.append(heading, close);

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
    const makeChip = (label: string, action: () => void | Promise<void>) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "at-ai-chip";
        button.textContent = label;
        button.addEventListener("click", () => void action());
        chips.append(button);
    };
    const addCopyButton = (text: string) => {
        const copy = document.createElement("button");
        copy.type = "button";
        copy.className = "at-ai-copy";
        copy.textContent = "Copy";
        copy.addEventListener("click", async () => {
            try {
                await copyText(text);
                copy.textContent = "Copied";
            } catch (error) {
                showError(error);
            }
        });
        messages.append(copy);
        messages.scrollTop = messages.scrollHeight;
    };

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

    makeChip("🚀 Latest Opportunities", async () => {
        if (busy) return;
        setBusy(true);
        addMessage(messages, "Loading the latest jobs, fellowships, and events...", "user");
        try {
            const items = await queryPublishedContent(options.supabase);
            addMessage(
                messages,
                items.length
                    ? `Latest opportunities and events\n${items.map(formatOpportunity).join("\n")}`
                    : "No active opportunities or events are available yet.",
                "assistant"
            );
        } catch (error) {
            showError(error);
        } finally {
            setBusy(false);
        }
    });

    makeChip("✉️ Networking Message", () => {
        const skills = (options.profile?.skills || []).slice(0, 3).join(", ");
        const mentor = mentors[0];
        const recipient = mentor ? ` ${mentor.full_name}` : "";
        const message = `Hello${recipient}! I am an AuratTech alumna${skills ? ` with experience in ${skills}` : ""}. I admire your work and would value a brief conversation about your career journey. Would you be open to connecting?`;
        addMessage(messages, message, "assistant");
        addCopyButton(message);
    });

    makeChip("✉️ Safe Outreach", () => {
        const message = draftSafePortalOutreach({
            recipientName: mentors[0]?.full_name,
            senderName: options.profile?.full_name || "",
            skills: options.profile?.skills || [],
            purpose: "learn about your career journey"
        });
        addMessage(messages, message, "assistant");
        addCopyButton(message);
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
        addCopyButton(bio);
    });

    const setOpen = (open: boolean) => {
        drawer.hidden = !open;
        launcher.setAttribute("aria-expanded", String(open));
        if (open) input.focus();
    };
    launcher.addEventListener("click", () => setOpen(Boolean(drawer.hidden)));
    close.addEventListener("click", () => setOpen(false));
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

    addMessage(messages, "Hello! I can help with mentors, opportunities, networking, and your professional bio.", "assistant");
    return () => root.remove();
}
