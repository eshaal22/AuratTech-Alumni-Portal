/**
 * LinkedIn-style skills input: type one skill, press Enter (or click Add),
 * and it becomes a removable pill. Values are kept as a clean string array.
 *
 * Expected markup (ids are passed in):
 *   <div class="skill-tag-input" id="...root">
 *     <ul class="skill-chips" id="...chips"></ul>
 *     <div class="skill-entry">
 *       <input id="...entry"> <button type="button" id="...add">Add</button>
 *     </div>
 *   </div>
 */

export type SkillTagInput = {
    getSkills: () => string[];
    setSkills: (skills: string[]) => void;
    /** Adds whatever is still typed in the entry box; returns false if it was rejected. */
    commitPending: () => boolean;
    clear: () => void;
};

type Options = {
    root: HTMLElement;
    chips: HTMLElement;
    entry: HTMLInputElement;
    addButton: HTMLButtonElement | null;
    status?: HTMLElement | null;
    maxSkills?: number;
    maxLength?: number;
    onChange?: (skills: string[]) => void;
    /** Word used in hints and messages, e.g. "skill" or "tag". */
    noun?: string;
};

export function normalizeSkill(value: string): string {
    return value.replace(/\s+/g, " ").trim();
}

/** Turns a stored value (array or legacy comma string) into a clean, de-duplicated list. */
export function toSkillList(value: unknown): string[] {
    const raw = Array.isArray(value)
        ? value.map(String)
        : typeof value === "string"
            ? value.split(",")
            : [];
    const seen = new Set<string>();
    const result: string[] = [];
    raw.map(normalizeSkill).filter(Boolean).forEach(skill => {
        const key = skill.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        result.push(skill);
    });
    return result;
}

export function createSkillTagInput(options: Options): SkillTagInput {
    const { root, chips, entry, addButton, status = null, onChange } = options;
    const maxSkills = options.maxSkills ?? 12;
    const maxLength = options.maxLength ?? 32;
    const noun = options.noun ?? "skill";
    let skills: string[] = [];

    function announce(text: string) {
        if (status) status.textContent = text;
    }

    function render() {
        chips.replaceChildren(...skills.map((skill, index) => {
            const item = document.createElement("li");
            item.className = "skill-chip";
            const label = document.createElement("span");
            label.textContent = skill;
            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "skill-chip-remove";
            remove.dataset.skillIndex = String(index);
            remove.setAttribute("aria-label", `Remove ${skill}`);
            remove.textContent = "×";
            item.append(label, remove);
            return item;
        }));
        root.classList.toggle("has-skills", skills.length > 0);
        entry.placeholder = skills.length >= maxSkills
            ? `Maximum of ${maxSkills} ${noun}s reached`
            : skills.length
                ? `Add another ${noun}`
                : `Type a ${noun}, then press Enter`;
        onChange?.([...skills]);
    }

    function addSkills(values: string[]): boolean {
        let added = 0;
        for (const value of values) {
            const skill = normalizeSkill(value);
            if (!skill) continue;
            if (skill.length > maxLength) {
                announce(`Keep each ${noun} under ${maxLength} characters.`);
                return false;
            }
            if (skills.some(existing => existing.toLowerCase() === skill.toLowerCase())) {
                announce(`${skill} is already added.`);
                continue;
            }
            if (skills.length >= maxSkills) {
                announce(`You can add up to ${maxSkills} ${noun}s.`);
                break;
            }
            skills.push(skill);
            added += 1;
        }
        if (added) {
            render();
            announce(added === 1 ? `${skills[skills.length - 1]} added.` : `${added} ${noun}s added.`);
        }
        return true;
    }

    function commitPending(): boolean {
        const text = entry.value;
        if (!normalizeSkill(text)) {
            entry.value = "";
            return true;
        }
        const ok = addSkills(text.split(","));
        if (ok) entry.value = "";
        return ok;
    }

    function removeAt(index: number) {
        const [removed] = skills.splice(index, 1);
        if (removed === undefined) return;
        render();
        announce(`${removed} removed.`);
    }

    entry.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            commitPending();
        } else if (event.key === "Backspace" && !entry.value && skills.length) {
            removeAt(skills.length - 1);
        }
    });

    // Pasting "React, SQL, Python" adds three separate pills.
    entry.addEventListener("paste", event => {
        const text = event.clipboardData?.getData("text") || "";
        if (!text.includes(",")) return;
        event.preventDefault();
        addSkills(text.split(","));
    });

    addButton?.addEventListener("click", () => {
        commitPending();
        entry.focus();
    });

    chips.addEventListener("click", event => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const button = target.closest<HTMLButtonElement>(".skill-chip-remove");
        if (!button) return;
        removeAt(Number(button.dataset.skillIndex));
        entry.focus();
    });

    // Clicking the empty area of the box focuses the text entry.
    root.addEventListener("click", event => {
        if (event.target === root || event.target === chips) entry.focus();
    });

    render();

    return {
        getSkills: () => [...skills],
        setSkills: values => {
            skills = toSkillList(values).slice(0, maxSkills);
            entry.value = "";
            announce("");
            render();
        },
        commitPending,
        clear: () => {
            skills = [];
            entry.value = "";
            announce("");
            render();
        }
    };
}
