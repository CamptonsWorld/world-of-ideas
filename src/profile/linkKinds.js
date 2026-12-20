// What a profile link points at, worked out from its address the same way
// as public.woi_link_kind() in the database. Used for icons and for the
// "how to prove it" steps.
import {
    Github, Gitlab, Linkedin, Youtube, Instagram, Twitter, Facebook, Twitch, Figma, Dribbble, Codepen,
    Globe, AtSign, GraduationCap, Newspaper, Trophy, Gamepad2, Bot, Brain, Palette, Cloud, Code2,
} from 'lucide-react';

export const LINK_KINDS = {
    github: { label: 'GitHub', icon: Github, color: '#24292f', check: 'github' },
    gitlab: { label: 'GitLab', icon: Gitlab, color: '#e24329', check: 'page' },
    linkedin: { label: 'LinkedIn', icon: Linkedin, color: '#0a66c2', check: 'none' },
    website: { label: 'Website', icon: Globe, color: '#0e7490', check: 'page' },
    x: { label: 'X', icon: Twitter, color: '#111111', check: 'none', social: true },
    bluesky: { label: 'Bluesky', icon: Cloud, color: '#1185fe', check: 'bio', social: true },
    mastodon: { label: 'Mastodon', icon: AtSign, color: '#6364ff', check: 'bio', social: true },
    instagram: { label: 'Instagram', icon: Instagram, color: '#c13584', check: 'none', social: true },
    tiktok: { label: 'TikTok', icon: AtSign, color: '#111111', check: 'none', social: true },
    youtube: { label: 'YouTube', icon: Youtube, color: '#ff0000', check: 'page' },
    twitch: { label: 'Twitch', icon: Twitch, color: '#9146ff', check: 'page', social: true },
    facebook: { label: 'Facebook', icon: Facebook, color: '#1877f2', check: 'none', social: true },
    threads: { label: 'Threads', icon: AtSign, color: '#111111', check: 'none', social: true },
    behance: { label: 'Behance', icon: Palette, color: '#1769ff', check: 'page' },
    dribbble: { label: 'Dribbble', icon: Dribbble, color: '#ea4c89', check: 'page' },
    figma: { label: 'Figma', icon: Figma, color: '#a259ff', check: 'page' },
    codepen: { label: 'CodePen', icon: Codepen, color: '#111111', check: 'page' },
    orcid: { label: 'ORCID', icon: GraduationCap, color: '#a6ce39', check: 'page' },
    scholar: { label: 'Google Scholar', icon: GraduationCap, color: '#4285f4', check: 'page' },
    medium: { label: 'Medium', icon: Newspaper, color: '#111111', check: 'page' },
    substack: { label: 'Substack', icon: Newspaper, color: '#ff6719', check: 'page' },
    devpost: { label: 'Devpost', icon: Trophy, color: '#003e54', check: 'page' },
    itch: { label: 'itch.io', icon: Gamepad2, color: '#fa5c5c', check: 'page' },
    huggingface: { label: 'Hugging Face', icon: Bot, color: '#c47d00', check: 'page' },
    kaggle: { label: 'Kaggle', icon: Brain, color: '#20beff', check: 'page' },
    tribecode: { label: 'TribeCode', icon: Code2, color: '#c44a35', check: 'page' },
};

export const hostOf = (url) => {
    try {
        return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
        return '';
    }
};

export const linkKind = (url) => {
    const h = hostOf(url);
    let path = '/';
    try { path = new URL(url).pathname; } catch { /* not a full address yet */ }
    if (!h) return 'website';
    if (h === 'github.com' || h === 'gist.github.com') return 'github';
    if (h === 'gitlab.com') return 'gitlab';
    if (h === 'linkedin.com' || h === 'lnkd.in' || h.endsWith('.linkedin.com')) return 'linkedin';
    if (h === 'x.com' || h === 'twitter.com') return 'x';
    if (h === 'bsky.app') return 'bluesky';
    if (h === 'instagram.com') return 'instagram';
    if (h === 'tiktok.com') return 'tiktok';
    if (['youtube.com', 'youtu.be', 'm.youtube.com'].includes(h)) return 'youtube';
    if (h === 'twitch.tv') return 'twitch';
    if (['facebook.com', 'fb.com', 'm.facebook.com'].includes(h)) return 'facebook';
    if (h === 'threads.net' || h === 'threads.com') return 'threads';
    if (h === 'behance.net') return 'behance';
    if (h === 'dribbble.com') return 'dribbble';
    if (h === 'figma.com') return 'figma';
    if (h === 'codepen.io') return 'codepen';
    if (h === 'orcid.org') return 'orcid';
    if (h === 'scholar.google.com') return 'scholar';
    if (h === 'medium.com' || h.endsWith('.medium.com')) return 'medium';
    if (h === 'substack.com' || h.endsWith('.substack.com')) return 'substack';
    if (h === 'devpost.com' || h.endsWith('.devpost.com')) return 'devpost';
    if (h === 'itch.io' || h.endsWith('.itch.io')) return 'itch';
    if (h === 'huggingface.co') return 'huggingface';
    if (h === 'kaggle.com') return 'kaggle';
    if (h === 'tribecode.org' || h.endsWith('.tribecode.org')) return 'tribecode';
    if (/^\/@[A-Za-z0-9_.]+\/?$/.test(path)) return 'mastodon';
    return 'website';
};

export const kindInfo = (kind) => LINK_KINDS[kind] || LINK_KINDS.website;

// "github.com/ada" style text for a link without a label.
export const prettyUrl = (url) => {
    try {
        const u = new URL(url);
        const path = u.pathname.replace(/\/+$/, '');
        return `${u.hostname.replace(/^www\./, '')}${path}`.slice(0, 60);
    } catch {
        return String(url || '').slice(0, 60);
    }
};

export const PROOF_TEXT = {
    github_signin: 'Signed in with this GitHub account',
    github_contributor: 'A contributor to this repository on GitHub',
    link_back: 'The page links back to their profile',
    dns: 'Their domain has their proof code',
    on_site: 'Worked on this idea on World of Ideas',
    teammates: 'Teammates confirmed it',
    staff: 'Checked by the World of Ideas team',
};

export const WORK_KINDS = {
    project: { label: 'Project', icon: 'rocket', tone: 'ideas' },
    code: { label: 'Code', icon: 'code', tone: 'people' },
    design: { label: 'Design', icon: 'palette', tone: 'you' },
    writing: { label: 'Writing', icon: 'pen', tone: 'guide' },
    research: { label: 'Research', icon: 'flask', tone: 'staff' },
    video: { label: 'Video', icon: 'video', tone: 'ranks' },
    talk: { label: 'Talk', icon: 'mic', tone: 'clubs' },
    award: { label: 'Award', icon: 'trophy', tone: 'coins' },
    volunteering: { label: 'Volunteering', icon: 'heart', tone: 'volunteer' },
    job: { label: 'Job', icon: 'briefcase', tone: 'inbox' },
    other: { label: 'Other', icon: 'shapes', tone: 'needs' },
};

export const profileLink = (userId) => `https://worldofideas.earth/u/${userId}`;

