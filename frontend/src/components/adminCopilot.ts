import type { SupabaseClient } from "@supabase/supabase-js";
import "../../css/ai-copilot.css";

type AdminCopilotOptions = {
    supabase: SupabaseClient;
};

type ProfileRow = {
    full_name: string;
    cluster: string | null;
    city: string | null;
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

async function askGemini(question: string): Promise<string> {
    if (!GEMINI_API_KEY) {
        const normalized = question.toLowerCase();
        if (normalized.includes("approval")) {
            return "Use the Pending Approvals action to review members and clusters before approving or rejecting each profile.";
        }
        if (normalized.includes("announcement") || normalized.includes("opportunity")) {
            return "Use the Draft Announcement action for a ready-to-copy announcement or opportunity post.";
        }
        if (normalized.includes("stat") || normalized.includes("count")) {
            return "Use the Portal Stats action for live approved alumni, pending profile, and published content counts.";
        }
        return "I can help with pending approvals, announcements, portal statistics, and alumna lookup. Choose a quick action or ask a management question.";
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
    launcher.textContent = "🛡️ Admin AI Copilot";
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

    makeChip("📋 Pending Approvals", async () => {
        if (busy) return;
        setBusy(true);
        addMessage(messages, "Loading pending profile approvals...", "user");
        try {
            const { data, error } = await supabase
                .from("profiles")
                .select("full_name, cluster, city")
                .eq("approval_status", "pending")
                .order("created_at", { ascending: false })
                .limit(50);
            if (error) throw error;
            const profiles = (data || []) as ProfileRow[];
            const summary = profiles.length
                ? profiles.map(profile => `${profile.full_name || "Unnamed member"} — ${profile.cluster || "No cluster"}${profile.city ? `, ${profile.city}` : ""}`).join("\n")
                : "No profiles are waiting for approval.";
            addMessage(messages, `Pending approvals (${profiles.length})\n${summary}`, "assistant");
        } catch (error) {
            showError(error);
        } finally {
            setBusy(false);
        }
    });

    makeChip("✍️ Draft Announcement", () => {
        const draft = "AuratTech Community Announcement\n\nWe are pleased to share a new opportunity with the AuratTech alumni community. Please review the details, eligibility, and application deadline, then apply through the official link. We encourage alumnae to share this opportunity with others who may benefit.\n\nThank you for being part of our community.";
        addMessage(messages, draft, "assistant");
        addCopyButton(draft);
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
        void askGemini(question)
            .then(answer => addMessage(messages, answer, "assistant"))
            .catch(showError)
            .finally(() => setBusy(false));
    });

    addMessage(messages, "Hello! I can help with approvals, announcements, portal statistics, and alumna lookup.", "assistant");
    return () => root.remove();
}
