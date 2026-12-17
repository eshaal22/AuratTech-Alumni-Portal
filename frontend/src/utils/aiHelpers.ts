export type BioDraftInput = {
    fullName?: string;
    track?: string;
    university?: string;
    education?: string;
    skills?: readonly string[];
    currentRole?: string;
    workMode?: string;
    interests?: readonly string[];
};

export type BioDraftOptions = {
    existingText?: string;
    variation?: number;
};

export type MatchProfile = {
    skills?: readonly string[] | null;
    track?: string | null;
    currentRole?: string | null;
    city?: string | null;
    workMode?: string | null;
};

export type MatchTarget = {
    skills?: readonly string[] | null;
    tags?: readonly string[] | null;
    track?: string | null;
    role?: string | null;
    title?: string | null;
    body?: string | null;
    category?: string | null;
    organization?: string | null;
    city?: string | null;
    workMode?: string | null;
};

const commonWords = new Set(["and", "for", "from", "in", "of", "the", "to", "with"]);

function clean(value: string | null | undefined): string {
    return (value || "").trim();
}

function cleanPhrase(value: string | null | undefined): string {
    return clean(value)
        .replace(/\s+/g, " ")
        .replace(/\s+([,.;!?])/g, "$1")
        .replace(/[.,!?;:]+$/, "");
}

function joinEnglishList(values: string[]): string {
    if (values.length < 2) return values[0] || "";
    if (values.length === 2) return `${values[0]} and ${values[1]}`;
    return `${values.slice(0, -1).join(", ")}, and ${values[values.length - 1]}`;
}

function polishBioText(value: string): string {
    const polished = clean(value)
        .replace(/\s+/g, " ")
        .replace(/\s+([,.;!?])/g, "$1")
        .replace(/([.!?])(?=\S)/g, "$1 ")
        .replace(/\bi\b/gi, "I")
        .replace(/\bim\b/gi, "I'm")
        .replace(/(^|[.!?]\s+)([a-z])/g, (_match, prefix: string, letter: string) => `${prefix}${letter.toUpperCase()}`);
    if (!polished || /[.!?]["')\]]?$/.test(polished)) return polished;
    return `${polished}.`;
}

function tokens(values: Array<string | null | undefined>): Set<string> {
    return new Set(
        values
            .flatMap(value => clean(value).toLowerCase().match(/[a-z0-9+#]+/g) || [])
            .filter(token => token.length > 1 && !commonWords.has(token))
    );
}

function tokenOverlap(left: string, right: string): number {
    const leftTokens = tokens([left]);
    const rightTokens = tokens([right]);
    if (!leftTokens.size || !rightTokens.size) return 0;
    const matches = Array.from(leftTokens).filter(token => rightTokens.has(token)).length;
    return matches / leftTokens.size;
}

export function generateBioDraft(values: BioDraftInput, options: BioDraftOptions = {}): string {
    const existingText = clean(options.existingText);
    if (existingText) return polishBioText(existingText);

    const fullName = cleanPhrase(values.fullName);
    const track = cleanPhrase(values.track);
    const role = cleanPhrase(values.currentRole);
    const education = cleanPhrase(values.education);
    const university = cleanPhrase(values.university);
    const workMode = cleanPhrase(values.workMode);
    const skills = Array.from(new Set((values.skills || []).map(cleanPhrase).filter(Boolean))).slice(0, 6);
    const interests = Array.from(new Set((values.interests || []).map(cleanPhrase).filter(Boolean)))
        .map(interest => interest.toLowerCase());
    const background = [education, university].filter(Boolean).join(" at ");
    const facts = [
        role ? `My current role is ${role}.` : "",
        track ? `My fellowship focus is ${track}.` : "",
        background ? `My academic background includes ${background}.` : "",
        skills.length ? `My skills include ${joinEnglishList(skills)}.` : "",
        interests.length ? `I am open to ${joinEnglishList(interests)}.` : "",
        workMode ? `I prefer ${workMode} work opportunities.` : ""
    ];
    const introductions = [
        fullName ? `I am ${fullName}, an AuratTech alumna.` : "I am an AuratTech alumna.",
        fullName ? `My name is ${fullName}, and I am an AuratTech alumna.` : "I am an AuratTech alumna and a member of this community.",
        fullName ? `I am ${fullName}, a member of the AuratTech alumni community.` : "I am a member of the AuratTech alumni community."
    ];
    const orderings = [
        [0, 1, 2, 3, 4, 5],
        [3, 4, 1, 0, 2, 5],
        [2, 0, 5, 3, 1, 4]
    ];
    const requestedVariation = Number.isFinite(options.variation) ? Math.trunc(options.variation || 0) : 0;
    const variation = ((requestedVariation % introductions.length) + introductions.length) % introductions.length;
    const orderedFacts = orderings[variation]
        .map(index => facts[index])
        .filter(Boolean);

    return [introductions[variation], ...orderedFacts].join(" ");
}

export function scoreMatch(profile: MatchProfile, target: MatchTarget): number {
    const profileInterests = tokens([
        ...(profile.skills || []),
        profile.track,
        profile.currentRole
    ]);
    const targetInterests = tokens([
        ...(target.skills || []),
        ...(target.tags || []),
        target.track,
        target.role,
        target.title,
        target.body,
        target.category,
        target.organization
    ]);
    const signals: Array<{ weight: number; score: number }> = [];

    if (profileInterests.size && targetInterests.size) {
        const matches = Array.from(profileInterests).filter(token => targetInterests.has(token)).length;
        signals.push({ weight: 70, score: matches / profileInterests.size });
    }
    if (clean(profile.workMode) && clean(target.workMode)) {
        signals.push({ weight: 15, score: tokenOverlap(profile.workMode || "", target.workMode || "") });
    }
    if (clean(profile.city) && clean(target.city)) {
        signals.push({ weight: 15, score: tokenOverlap(profile.city || "", target.city || "") });
    }

    const totalWeight = signals.reduce((total, signal) => total + signal.weight, 0);
    if (!totalWeight) return 0;
    const weightedScore = signals.reduce((total, signal) => total + signal.weight * signal.score, 0);
    return Math.round((weightedScore / totalWeight) * 100);
}

export function draftPostFromNote(note: string): { title: string; body: string } {
    const body = clean(note).replace(/\s+/g, " ");
    if (!/[a-z0-9]/i.test(body)) return { title: "", body: "" };

    const firstSentence = body.split(/[.!?]/, 1)[0].trim();
    const titleWords = firstSentence.split(/\s+/).slice(0, 10);
    let title = titleWords.join(" ");
    if (title.length > 100) title = `${title.slice(0, 97).trimEnd()}...`;
    title = title.charAt(0).toUpperCase() + title.slice(1);

    const polishedBody = body.charAt(0).toUpperCase() + body.slice(1);
    return {
        title,
        body: /[.!?]$/.test(polishedBody) ? polishedBody : `${polishedBody}.`
    };
}
