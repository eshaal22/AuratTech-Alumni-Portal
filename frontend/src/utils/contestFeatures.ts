export type SkillShareProfile = {
    id: string;
    full_name: string;
    skills?: readonly string[] | null;
    fellowship_track?: string | null;
    current_role?: string | null;
    city?: string | null;
};

export type SafeOutreachInput = {
    recipientName?: string;
    senderName?: string;
    skills?: readonly string[];
    purpose?: string;
};

export type CompanySafetyReview = {
    rating: number;
    tags?: readonly string[];
    workMode?: string;
};

function cleanText(value: string | null | undefined): string {
    return (value || "")
        .replace(/\s+/g, " ")
        .replace(/\b(?:\+?\d[\d\s().-]{7,}\d)\b/g, "")
        .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, "")
        .trim();
}

function cleanList(values: readonly string[] | undefined): string[] {
    return Array.from(new Set((values || []).map(cleanText).filter(Boolean)));
}

function words(values: readonly string[]): Set<string> {
    return new Set(values.flatMap(value => value.toLowerCase().match(/[a-z0-9+#]+/g) || []));
}

export function draftSafePortalOutreach(input: SafeOutreachInput): string {
    const recipient = cleanText(input.recipientName);
    const sender = cleanText(input.senderName);
    const skills = cleanList(input.skills).slice(0, 3);
    const purpose = cleanText(input.purpose) || "learn about your career journey";
    const greeting = recipient ? `Hello ${recipient}!` : "Hello!";
    const introduction = sender
        ? `I am ${sender}, an AuratTech alumna.`
        : "I am an AuratTech alumna.";
    const expertise = skills.length ? ` My experience includes ${skills.join(", ")}.` : "";
    return `${greeting} ${introduction}${expertise} I would value a brief conversation to ${purpose}. Would you be open to connecting through the AuratTech portal?`;
}

export function suggestSkillShareSquad(
    userProfile: Pick<SkillShareProfile, "skills" | "fellowship_track" | "current_role">,
    approvedProfiles: readonly SkillShareProfile[],
    limit = 4
): SkillShareProfile[] {
    const userWords = words([
        ...(userProfile.skills || []),
        userProfile.fellowship_track || "",
        userProfile.current_role || ""
    ]);
    if (!userWords.size) return [];

    return approvedProfiles
        .map(profile => {
            const profileWords = words([
                ...(profile.skills || []),
                profile.fellowship_track || "",
                profile.current_role || ""
            ]);
            const sharedSkills = Array.from(userWords).filter(word => profileWords.has(word));
            return { profile, score: sharedSkills.length };
        })
        .filter(entry => entry.score > 0)
        .sort((left, right) => right.score - left.score)
        .slice(0, Math.max(0, limit))
        .map(entry => entry.profile);
}

export function summarizeCompanySafety(reviews: readonly CompanySafetyReview[]): string {
    if (!reviews.length) return "No workplace safety reviews are available yet.";
    const average = reviews.reduce((total, review) => total + review.rating, 0) / reviews.length;
    const tagCounts = new Map<string, number>();
    reviews.forEach(review => {
        (review.tags || []).forEach(tag => {
            const cleaned = cleanText(tag);
            if (cleaned) tagCounts.set(cleaned, (tagCounts.get(cleaned) || 0) + 1);
        });
    });
    const topTags = Array.from(tagCounts.entries())
        .sort((left, right) => right[1] - left[1])
        .slice(0, 3)
        .map(([tag]) => tag);
    const workModes = Array.from(new Set(reviews.map(review => cleanText(review.workMode)).filter(Boolean)));
    const summary = `${reviews.length} review${reviews.length === 1 ? "" : "s"} average ${average.toFixed(1)} out of 5.`;
    const details = [
        topTags.length ? `Common themes: ${topTags.join(", ")}.` : "",
        workModes.length ? `Work modes shared: ${workModes.join(", ")}.` : ""
    ].filter(Boolean).join(" ");
    return [summary, details].filter(Boolean).join(" ");
}
