// Follow an idea, join a group, follow a person: one way to do it, used by the
// welcome and by Home. A visitor's choice is remembered on their device and made
// real when they join (welcomeState.js).
import { useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { askToJoin } from '../auth/joinPrompt';
import { noteJoined } from '../join/joined';
import { toggleGuest, useWelcome } from './welcomeState';

const LIST = { idea: 'ideas', club: 'clubs', person: 'people' };
const REASON = {
    idea: 'Join to follow this idea. It’s free.',
    club: 'Join to be part of this group. It’s free.',
    person: 'Join to follow people and see what they build. It’s free.',
};
const has = (list, id) => (list || []).map(String).includes(String(id));

// `ask`: a visitor's tap opens the Join sheet right away (Home). The welcome asks once, at the end.
export function useFollow({ ask = false } = {}) {
    const { user, savedIdeaIds, saveIdea, joinGroup, followUser } = useAppContext();
    const guest = useWelcome();
    const [joined, setJoined] = useState({}); // club id -> 'joined' | 'requested'
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');

    const stateOf = (kind, item) => {
        if (!user) return guest[LIST[kind]].some((x) => String(x.id) === String(item.id)) ? 'on' : '';
        if (kind === 'idea') return has(savedIdeaIds, item.id) ? 'on' : '';
        if (kind === 'person') return has(user.following, item.id) ? 'on' : '';
        return joined[item.id] || (has(item.members, user.id) ? 'joined' : '');
    };

    const toggle = async (kind, item) => {
        setError('');
        if (!user) {
            const adding = !stateOf(kind, item);
            toggleGuest(LIST[kind], { id: item.id, name: item.title || item.name || item.username });
            if (ask && adding) askToJoin(REASON[kind]);
            return;
        }
        if (busy || (kind === 'club' && stateOf(kind, item))) return;
        setBusy(`${kind}:${item.id}`);
        try {
            const res = await (kind === 'idea' ? saveIdea(item.id) : kind === 'person' ? followUser(item.id) : joinGroup(item.id, user.id));
            if (res && res.success === false) throw new Error(res.reason);
            if (kind === 'club') { setJoined((j) => ({ ...j, [item.id]: res?.requested ? 'requested' : 'joined' })); if (!res?.requested) noteJoined(); }
        } catch (e) { setError(e?.message || 'That didn’t work. Try again in a minute.'); }
        setBusy('');
    };

    return { stateOf, toggle, error, isBusy: (kind, item) => busy === `${kind}:${item.id}` };
}
