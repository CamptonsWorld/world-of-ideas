// Share text and network links. Kept here so every share button in the app
// (idea, profile, club, poll, bill, right-after-posting) says things the same way.

const withUtm = (url, source) => {
    if (!url) return url;
    try {
        const u = new URL(url);
        u.searchParams.set('utm_source', source);
        u.searchParams.set('utm_medium', 'social');
        u.searchParams.set('utm_campaign', 'share');
        return u.toString();
    } catch {
        return url;
    }
};

const short = (value, max) => {
    const text = String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    return text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}\u2026`;
};

/**
 * Default post text. Written to start a conversation on X, which the
 * algorithm rewards more than likes: a clear claim plus a question.
 */
export function composePost({ kind, data = {}, isOwner = false }) {
    if (kind === 'idea') {
        const title = short(data.title || 'an idea', 120);
        return isOwner
            ? `I just posted an idea: ${title}\n\nWould you use it? Vote, fork it or tell me why it won't work \u{1F447}`
            : `${title}\n\nFound this idea on World of Ideas. Would you back it? \u{1F447}`;
    }
    if (kind === 'profile' && data.badge?.key) {
        const badge = `${short(data.badge.name || 'a badge', 40)}${data.badge.tier_label ? ` (${data.badge.tier_label})` : ''}`;
        const name = short(data.display_name || data.username || 'Someone', 40);
        return isOwner
            ? `I earned the ${badge} badge on World of Ideas. Badges there can't be bought, only earned.\n\nWhat should I build next? \u{1F447}`
            : `${name} earned the ${badge} badge on World of Ideas \u{1F447}`;
    }
    if (kind === 'profile') {
        const name = short(data.display_name || data.username || 'This person', 40);
        return isOwner
            ? 'I post my ideas on World of Ideas. Steal them, fork them, or build one with me \u{1F447}'
            : `${name} posts ideas worth building. Follow along \u{1F447}`;
    }
    if (kind === 'club') {
        const name = short(data.name || 'this club', 60);
        const members = Number(data.memberCount ?? data.member_count ?? (Array.isArray(data.members) ? data.members.length : 0)) || 0;
        return members > 1
            ? `${members.toLocaleString('en-US')} people are building ideas together in ${name}. Come join us \u{1F447}`
            : `Starting ${name} on World of Ideas. Looking for people to build with \u{1F447}`;
    }
    if (kind === 'mission') {
        const title = short(data.title || 'a mission', 120);
        const where = data.is_remote ? 'You can do it from anywhere.' : `It's in ${short([data.place_name, data.city].filter(Boolean).join(', ') || 'my area', 60)}.`;
        return isOwner
            ? `I posted a mission: ${title}\n\n${where} Who's in? \u{1F447}`
            : `${title}\n\n${where} I'm in. Who's coming? \u{1F447}`;
    }
    if (kind === 'flagship') {
        const tags = Array.isArray(data.share?.tags) ? ` ${data.share.tags.join(' ')}` : '';
        return `${short(data.share?.line || `${data.name || 'A flagship mission'}: join a crew near you or start one.`, 200)} \u{1F447}${tags}`;
    }
    if (kind === 'poll') {
        const question = short(data.question || 'a question', 160);
        const n = Number(data.voters) || 0;
        if (data.voted) return `I just answered: ${question}\n\nHow would you answer? Results show after you vote \u{1F447}`;
        return n > 9
            ? `${n.toLocaleString('en-US')} people have answered this so far: ${question}\n\nWhere do you land? \u{1F447}`
            : `${question}\n\nAdd your vote and see how everyone answered \u{1F447}`;
    }
    if (kind === 'bill') {
        const title = short(data.title || 'this bill', 100);
        const where = short([data.bill_number, data.jurisdiction].filter(Boolean).join(', '), 60);
        const stance = { support: 'I support', oppose: 'I oppose', unsure: 'I\u2019m not sure about' }[data.my_stance];
        return stance
            ? `${stance} ${title}${where ? ` (${where})` : ''}. Both sides are laid out here.\n\nWhere do you stand? \u{1F447}`
            : `${title}${where ? ` (${where})` : ''}: what it does, both sides, and where it is now.\n\nWhere do you stand? \u{1F447}`;
    }
    if (kind === 'question') {
        const tags = Array.isArray(data.share?.tags) ? ` ${data.share.tags.join(' ')}` : ' #DailyQuestion';
        return `${short(data.share?.line || `${data.question || 'Today\u2019s question'} Tap your answer:`, 220)} \u{1F447}${tags}`;
    }
    if (kind === 'core') {
        return `${short(data.share?.line || data.hook, 200)} \u{1F447}${Array.isArray(data.share?.tags) ? ` ${data.share.tags.join(' ')}` : ''}`;
    }
    if (kind === 'challenge') {
        const tags = Array.isArray(data.share?.tags) ? ` ${data.share.tags.join(' ')}` : '';
        return `${short(data.share?.line || `I\u2019m doing ${data.title || 'a challenge'}. Do it with me:`, 200)} \u{1F447}${tags}`;
    }
    return 'Fix something in your town. Find people to help.';
}

// The networks offered in the share sheet, in order.
export const SHARE_TARGETS = [
    {
        id: 'x', label: 'X', color: '#000000',
        href: ({ url, text }) => `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(withUtm(url, 'x'))}`,
    },
    {
        id: 'linkedin', label: 'LinkedIn', color: '#0A66C2',
        href: ({ url }) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(withUtm(url, 'linkedin'))}`,
    },
    {
        id: 'facebook', label: 'Facebook', color: '#1877F2',
        href: ({ url }) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(withUtm(url, 'facebook'))}`,
    },
    {
        id: 'reddit', label: 'Reddit', color: '#FF4500',
        href: ({ url, title }) => `https://www.reddit.com/submit?url=${encodeURIComponent(withUtm(url, 'reddit'))}&title=${encodeURIComponent(title || '')}`,
    },
    {
        id: 'whatsapp', label: 'WhatsApp', color: '#25D366',
        href: ({ url, text }) => `https://wa.me/?text=${encodeURIComponent(`${text}\n${withUtm(url, 'whatsapp')}`)}`,
    },
    {
        id: 'email', label: 'Email', color: '#52525B',
        href: ({ url, text, title }) => `mailto:?subject=${encodeURIComponent(title || 'An idea on World of Ideas')}&body=${encodeURIComponent(`${text}\n\n${withUtm(url, 'email')}`)}`,
    },
];

export const X_TARGET = SHARE_TARGETS[0];
