// Full-detail modal for a dashboard announcement (Home → Pinned Announcements).
// Built on <dialog>: Escape closes it natively; the × button and a click on
// the backdrop close it too, and focus returns to the card that opened it.
// All values are set with textContent / href, never parsed as HTML.

export interface AnnouncementDetail {
    category: string;
    title: string;
    date: string;
    body: string;
    link: string;
    linkLabel: string;
}

let dialog: HTMLDialogElement | null = null;
let returnFocusTo: HTMLElement | null = null;

function buildDialog(): HTMLDialogElement {
    const modal = document.createElement("dialog");
    modal.className = "ann-detail";
    modal.setAttribute("aria-labelledby", "annDetailTitle");
    modal.innerHTML = `
        <div class="ann-detail-card">
            <header class="ann-detail-head">
                <div>
                    <span class="ann-detail-badge"></span>
                    <h2 class="ann-detail-title" id="annDetailTitle"></h2>
                    <p class="ann-detail-date"></p>
                </div>
                <button type="button" class="ann-detail-close" aria-label="Close announcement">×</button>
            </header>
            <p class="ann-detail-body"></p>
            <footer class="ann-detail-actions">
                <a class="ann-detail-link" target="_blank" rel="noopener noreferrer"></a>
            </footer>
        </div>
    `;
    modal.querySelector(".ann-detail-close")?.addEventListener("click", () => modal.close());
    // A click on the dialog element itself (not its card) is a click on the backdrop.
    modal.addEventListener("click", event => {
        if (event.target === modal) modal.close();
    });
    modal.addEventListener("close", () => {
        returnFocusTo?.focus();
        returnFocusTo = null;
    });
    document.body.appendChild(modal);
    return modal;
}

export function openAnnouncementDetail(detail: AnnouncementDetail, opener?: HTMLElement): void {
    dialog ??= buildDialog();
    returnFocusTo = opener || null;
    const set = (selector: string, value: string) => {
        const node = dialog?.querySelector<HTMLElement>(selector);
        if (node) node.textContent = value;
    };
    set(".ann-detail-badge", detail.category || "Announcement");
    set(".ann-detail-title", detail.title);
    set(".ann-detail-date", detail.date);
    set(".ann-detail-body", detail.body || "No further details were shared.");

    const link = dialog.querySelector<HTMLAnchorElement>(".ann-detail-link");
    const actions = dialog.querySelector<HTMLElement>(".ann-detail-actions");
    if (link && actions) {
        actions.hidden = !detail.link;
        if (detail.link) {
            link.href = detail.link;
            link.textContent = `${detail.linkLabel} ↗`;
            link.setAttribute("aria-label", `${detail.linkLabel} (opens in a new tab)`);
        } else {
            link.removeAttribute("href");
        }
    }

    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLButtonElement>(".ann-detail-close")?.focus();
}
