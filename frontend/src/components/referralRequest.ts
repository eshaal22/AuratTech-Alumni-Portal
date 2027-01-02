// 1-Click Fast Referral Request: drafts a short, warm referral note from the
// alumna's own profile for an opportunity. Nothing is sent: she copies it
// into LinkedIn, WhatsApp or email herself.

export type ReferralProfile = {
    fullName: string;
    bio: string;
    track: string;
    role: string;
    skills: string[];
};

export type ReferralOpportunity = {
    title: string;
    type: string;
    organization: string;
    link: string;
};

function sentence(text: string, max = 280): string {
    const clean = text.replace(/\s+/g, " ").trim();
    if (clean.length <= max) return clean;
    const cut = clean.slice(0, max);
    const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "));
    return end > 80 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

export function draftReferralMessage(profile: ReferralProfile, opportunity: ReferralOpportunity): string {
    const firstName = profile.fullName.split(/\s+/)[0] || "";
    const type = opportunity.type && !/^job$/i.test(opportunity.type) ? ` ${opportunity.type.toLowerCase()}` : "";
    const where = opportunity.organization ? ` at ${opportunity.organization}` : "";
    const about = profile.bio
        ? sentence(profile.bio)
        : [
            profile.role ? `I'm currently working as ${profile.role}` : "",
            profile.skills.length ? `${profile.role ? " and" : "I"} work with ${profile.skills.slice(0, 4).join(", ")}` : ""
        ].join("").trim();
    return [
        "Hi there,",
        "",
        `I hope you're well! I'm ${firstName || "an AuratTech alumna"}${firstName ? ", an AuratTech alumna" : ""}${profile.track ? ` from the ${profile.track} track` : ""}. I came across the ${opportunity.title}${type} role${where} on the AuratTech Alumni Network, and I'd be so grateful if you'd consider referring me.`,
        "",
        `A little about me: ${about ? (/[.!?…]$/.test(about) ? about : `${about}.`) : "[Add a line about your experience here.]"}`,
        ...(opportunity.link ? ["", `Here's the listing: ${opportunity.link}`] : []),
        "",
        "I'm happy to share my CV or answer any questions. Thank you so much for your time!",
        "",
        profile.fullName || ""
    ].join("\n").trim();
}

let dialog: HTMLDialogElement | null = null;

function ensureDialog(): HTMLDialogElement {
    if (dialog?.isConnected) return dialog;
    dialog = document.createElement("dialog");
    dialog.className = "at-referral-dialog";
    dialog.setAttribute("aria-labelledby", "atReferralTitle");
    dialog.innerHTML = `
        <form method="dialog" class="at-referral-card">
            <div class="at-referral-head">
                <span class="at-referral-kicker">FAST REFERRAL</span>
                <h2 id="atReferralTitle">Ask for a referral</h2>
                <p class="at-referral-for"></p>
            </div>
            <p class="at-referral-help">We've drafted a short note from your profile. Edit it if you like, then copy it into LinkedIn, WhatsApp or email to an alumna who works there.</p>
            <label class="sr-only" for="atReferralText">Referral message</label>
            <textarea id="atReferralText" class="at-referral-text" rows="11"></textarea>
            <p class="at-referral-status" role="status" aria-live="polite"></p>
            <div class="at-referral-actions">
                <button type="button" class="at-referral-copy">Copy message</button>
                <button type="submit" class="at-referral-close" value="close">Close</button>
            </div>
        </form>`;
    document.body.append(dialog);
    const text = dialog.querySelector<HTMLTextAreaElement>(".at-referral-text")!;
    const status = dialog.querySelector<HTMLElement>(".at-referral-status")!;
    dialog.querySelector(".at-referral-copy")?.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(text.value);
            status.textContent = "Copied! Paste it wherever you're reaching out.";
        } catch {
            text.select();
            status.textContent = "Press Ctrl + C to copy the selected message.";
        }
    });
    // Click on the backdrop closes it.
    dialog.addEventListener("click", event => {
        if (event.target === dialog) dialog?.close();
    });
    return dialog;
}

export function openReferralRequest(profile: ReferralProfile, opportunity: ReferralOpportunity, returnFocus?: HTMLElement | null): void {
    const modal = ensureDialog();
    const text = modal.querySelector<HTMLTextAreaElement>(".at-referral-text")!;
    const forLine = modal.querySelector<HTMLElement>(".at-referral-for")!;
    const status = modal.querySelector<HTMLElement>(".at-referral-status")!;
    forLine.textContent = [opportunity.title, opportunity.organization].filter(Boolean).join(" · ");
    text.value = draftReferralMessage(profile, opportunity);
    status.textContent = "";
    modal.addEventListener("close", () => returnFocus?.focus(), { once: true });
    modal.showModal();
    text.focus();
    text.setSelectionRange(0, 0);
    text.scrollTop = 0;
}
