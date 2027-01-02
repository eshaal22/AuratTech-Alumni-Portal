// Full-detail modal for an opportunity card (Alumni Portal → Opportunities).
// Built on <dialog>: Escape closes it natively; the × button and a click on
// the backdrop close it too. All values are set with textContent / href, so
// no card data is ever parsed as HTML.

export interface OpportunityDetail {
    title: string;
    type: string;
    workMode: string;
    organization: string;
    summary: string;
    tags: string[];
    link: string;
}

let dialog: HTMLDialogElement | null = null;
let returnFocusTo: HTMLElement | null = null;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
}

function buildDialog(): HTMLDialogElement {
    const modal = element("dialog", "opp-detail");
    modal.setAttribute("aria-labelledby", "oppDetailTitle");
    modal.innerHTML = `
        <div class="opp-detail-card">
            <header class="opp-detail-head">
                <div>
                    <span class="opp-detail-type"></span>
                    <h2 class="opp-detail-title" id="oppDetailTitle"></h2>
                    <p class="opp-detail-org"></p>
                </div>
                <button type="button" class="opp-detail-close" aria-label="Close opportunity details">×</button>
            </header>
            <dl class="opp-detail-facts">
                <div><dt>Work mode</dt><dd class="opp-detail-mode"></dd></div>
                <div><dt>Organization</dt><dd class="opp-detail-organization"></dd></div>
            </dl>
            <section class="opp-detail-section">
                <h3>About this opportunity</h3>
                <p class="opp-detail-summary"></p>
            </section>
            <section class="opp-detail-section opp-detail-skills">
                <h3>Skills &amp; tags</h3>
                <ul class="opp-detail-tags"></ul>
            </section>
            <footer class="opp-detail-actions">
                <a class="opp-detail-apply" target="_blank" rel="noopener noreferrer">Apply Now <span aria-hidden="true">↗</span></a>
                <p class="opp-detail-no-link">No application link was shared. Contact the organization to apply.</p>
                <div class="opp-detail-extra"></div>
            </footer>
        </div>
    `;
    modal.querySelector(".opp-detail-close")?.addEventListener("click", () => modal.close());
    // Send focus back to the card that opened the modal.
    modal.addEventListener("close", () => {
        returnFocusTo?.focus();
        returnFocusTo = null;
    });
    // A click on the dialog element itself (not its card) is a click on the backdrop.
    modal.addEventListener("click", event => {
        if (event.target === modal) modal.close();
    });
    document.body.appendChild(modal);
    return modal;
}

export function openOpportunityDetail(detail: OpportunityDetail, opener?: HTMLElement, actions: HTMLElement[] = []): void {
    dialog ??= buildDialog();
    returnFocusTo = opener || null;
    const set = (selector: string, value: string) => {
        const node = dialog?.querySelector<HTMLElement>(selector);
        if (node) node.textContent = value;
    };
    set(".opp-detail-type", detail.type || "Opportunity");
    set(".opp-detail-title", detail.title);
    set(".opp-detail-org", detail.organization);
    set(".opp-detail-mode", detail.workMode || "Not specified");
    set(".opp-detail-organization", detail.organization || "Not specified");
    set(".opp-detail-summary", detail.summary || "No summary provided.");

    const tagList = dialog.querySelector<HTMLUListElement>(".opp-detail-tags");
    if (tagList) {
        tagList.replaceChildren(...detail.tags.map(tag => element("li", "", tag)));
        tagList.closest<HTMLElement>(".opp-detail-skills")!.hidden = !detail.tags.length;
    }

    const apply = dialog.querySelector<HTMLAnchorElement>(".opp-detail-apply");
    const noLink = dialog.querySelector<HTMLElement>(".opp-detail-no-link");
    if (apply) {
        apply.hidden = !detail.link;
        if (detail.link) {
            apply.href = detail.link;
            apply.setAttribute("aria-label", `Apply Now for ${detail.title} (opens in a new tab)`);
        } else {
            apply.removeAttribute("href");
        }
    }
    if (noLink) noLink.hidden = Boolean(detail.link);
    dialog.querySelector(".opp-detail-extra")?.replaceChildren(...actions);

    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLButtonElement>(".opp-detail-close")?.focus();
}
