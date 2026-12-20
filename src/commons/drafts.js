// Hand a draft to another Commons page (a helper reply to the wiki editor, a
// new forum thread, a policy draft). Kept for this browser tab only, and
// dropped after 30 minutes. A draft with `from` set came from an AI helper;
// one with `agent` set was prepared by the member's own agent.
const DRAFT_KEY = 'woi_commons_draft';
export const stashDraft = (draft) => { try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, at: Date.now() })); } catch { /* */ } };
// "with the Blueprint helper" / "by your agent Scout", for the notes on drafts.
export const draftSource = (d) => (d?.agent ? `by your agent ${d.agent}` : `with the ${d?.from || 'AI'} helper`);
export const isAiDraft = (d) => !!(d?.from || d?.agent);
export const takeDraft = (target) => {
    try {
        const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
        if (!d || d.target !== target || Date.now() - d.at > 30 * 60e3) return null;
        sessionStorage.removeItem(DRAFT_KEY);
        return d;
    } catch { return null; }
};
// Open the helpers on a given idea (from an idea page).
export const HELPER_IDEA_KEY = 'woi_helper_idea';

// Read an item id from a notification link (/?page=forum&thread=…) once, then
// tidy the address bar so going back to the page later starts fresh.
export const takeLinkParam = (name) => {
    try {
        const u = new URL(window.location.href);
        const v = u.searchParams.get(name);
        if (u.searchParams.has(name) || u.searchParams.has('page')) {
            u.searchParams.delete(name);
            u.searchParams.delete('page');
            window.history.replaceState(window.history.state, '', u);
        }
        return v;
    } catch { return null; }
};
