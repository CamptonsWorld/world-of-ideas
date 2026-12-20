// Opens a search result (or an onboarding suggestion) in the page that shows it,
// the same way links from notifications do.
import { useCallback } from 'react';
import { useAppContext } from '../context/AppContext';
import useOpenIdea from '../redesign/useOpenIdea';
import { go } from '../redesign/ui';

// Which tab an idea should open on (the Feed reads this when it shows the idea).
const VIEW_KEY = 'woi_open_idea_view';
export const setIdeaView = (ideaId, view) => {
    try { sessionStorage.setItem(VIEW_KEY, JSON.stringify({ id: String(ideaId), view })); } catch { /* private mode */ }
};
export const ideaViewFor = (ideaId) => {
    try {
        const v = JSON.parse(sessionStorage.getItem(VIEW_KEY) || 'null');
        return v && ideaId && v.id === String(ideaId) ? v.view : null;
    } catch { return null; }
};
export const clearIdeaView = () => { try { sessionStorage.removeItem(VIEW_KEY); } catch { /* private mode */ } };

// Same keys and events as ITEM_LINKS in App.jsx.
const WORK_PAGES = {
    role: { page: 'opportunities', key: 'woi_open_role_id', event: 'woi-open-role' },
    mission: { page: 'missions', key: 'woi_open_mission_id', event: 'woi-open-mission' },
    event: { page: 'volunteer', key: 'woi_open_event_id', event: 'woi-open-event' },
};

export const LIBRARY_OPEN_EVENT = 'woi-open-library';
// App.jsx remounts the Commons page on this event so it reads ?thread= / ?wiki=
// from the address, the same way it does for a link from a notification.
export const COMMONS_LINK_EVENT = 'woi-commons-link';
// The Field Guide and the Guides page open the article or guide kept under these keys.
export const FIELD_GUIDE_KEY = 'woi_open_field_guide';
export const FIELD_GUIDE_EVENT = 'woi-open-field-guide';
export const GUIDE_KEY = 'woi_open_guide_id';
export const GUIDE_EVENT = 'woi-open-guide';

const setAddress = (params) => {
    const url = new URL(window.location.href);
    ['page', 'thread', 'wiki', 'policy', 'tab', 'plan', 'item'].forEach((k) => url.searchParams.delete(k));
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
};

export default function useOpenResult() {
    const { setCurrentPage, setSelectedIdea, setSelectedProfileUserId } = useAppContext();
    const openIdea = useOpenIdea();

    return useCallback(async (row) => {
        if (!row) return false;
        const nav = (page) => { setSelectedIdea(null); setSelectedProfileUserId(null); go(setCurrentPage, page); };
        switch (row.kind) {
            case 'idea':
                clearIdeaView();
                return openIdea(row.id);
            case 'person':
                setSelectedProfileUserId(String(row.id));
                return true;
            case 'club':
                try { localStorage.setItem('woi_open_club_id', String(row.id)); } catch { /* private mode */ }
                nav('groups');
                return true;
            case 'library': {
                const url = new URL(window.location.href);
                ['plan', 'item'].forEach((k) => url.searchParams.delete(k));
                url.searchParams.set('page', 'library');
                if (row.meta?.library_kind === 'flagship' || String(row.id).startsWith('plan:')) {
                    url.searchParams.set('plan', row.meta?.slug || String(row.id).replace(/^plan:/, ''));
                } else {
                    url.searchParams.set('item', String(row.id));
                }
                window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
                nav('library');
                // An open Library page picks up the new item from the address.
                setTimeout(() => window.dispatchEvent(new Event(LIBRARY_OPEN_EVENT)), 0);
                return true;
            }
            case 'work': {
                const type = row.meta?.type;
                if (type === 'task') {
                    if (!row.meta?.idea_id) return false;
                    setIdeaView(row.meta.idea_id, 'plan');
                    return openIdea(row.meta.idea_id);
                }
                const link = WORK_PAGES[type];
                if (!link) return false;
                try { localStorage.setItem(link.key, String(row.id)); } catch { /* private mode */ }
                nav(link.page);
                setTimeout(() => window.dispatchEvent(new Event(link.event)), 0);
                return true;
            }
            case 'forum':
            case 'wiki': {
                const page = row.kind;
                setAddress(page === 'forum' ? { page, thread: String(row.id) } : { page, wiki: String(row.id) });
                nav(page);
                window.dispatchEvent(new Event(COMMONS_LINK_EVENT));
                return true;
            }
            case 'guide': {
                const field = row.meta?.type === 'field';
                const key = field ? FIELD_GUIDE_KEY : GUIDE_KEY;
                const value = field ? row.meta?.article || String(row.id).replace(/^fg:/, '') : row.meta?.guide_id || String(row.id).replace(/^g:/, '');
                if (!value) return false;
                try { localStorage.setItem(key, value); } catch { /* private mode */ }
                nav(field ? 'fieldguide' : 'guides');
                setTimeout(() => window.dispatchEvent(new Event(field ? FIELD_GUIDE_EVENT : GUIDE_EVENT)), 0);
                return true;
            }
            default:
                return false;
        }
    }, [openIdea, setCurrentPage, setSelectedIdea, setSelectedProfileUserId]);
}
