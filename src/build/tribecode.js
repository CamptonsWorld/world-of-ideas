// TribeCode (tribecode.org) is World of Ideas' sister project: a free, open-source
// place where a few friends and their AI helpers build apps, games and websites
// together. An idea or a club can have one "build space" there, a tribe.
//
// Making a tribe happens straight from the browser: TribeCode Cloud's create call
// is open to any site and limits new tribes per address (5 an hour), so each
// person's own connection counts, not one shared server. We save only the tribe's
// name in build_spaces (supabase/migrations/20261231000000_tribecode_builds.sql).
// The sign-in link TribeCode answers with is the new host's key: it is opened
// once, in a new tab, and never stored or logged.
import { supabase } from '../supabaseClient';

export const TRIBECODE_SITE = 'https://tribecode.org';
export const TRIBECODE_CLOUD = 'https://start.tribecode.org';
const ROOT = 'tribecode.org';

// TribeCode's own rules for a tribe's name (TribeCode server/farm.js).
const NAME = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const RESERVED = new Set(['www', 'api', 'relay', 'app', 'admin', 'mail', 'status', 'docs', 'help', 'about', 'tribecode',
    'flint', 'auth', 'start', 'new', 'j', 't', 's', 'm']);

export const slugify = (text) => String(text || '').toLowerCase().normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');

export const isTribeName = (name) => NAME.test(String(name || '')) && !RESERVED.has(String(name));

// The address people open. Always built from the name, never stored.
export const tribeUrl = (name) => `${TRIBECODE_SITE}/t/${encodeURIComponent(name)}`;
export const tribeHost = (name) => `${name}.${ROOT}`;

// "https://bakery.tribecode.org/…", "tribecode.org/t/bakery", "bakery.tribecode.org" or "bakery" -> "bakery".
export const tribeNameFromLink = (input) => {
    const raw = String(input || '').trim().toLowerCase();
    if (!raw) return null;
    if (isTribeName(raw)) return raw;
    let u;
    try { u = new URL(/^[a-z]+:\/\//.test(raw) ? raw : `https://${raw}`); } catch { return null; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.replace(/\.$/, '');
    if (host === ROOT || host === `www.${ROOT}`) {
        const m = /^\/t\/([a-z0-9-]{1,40})(?:\/|$)/.exec(u.pathname);
        return m && isTribeName(m[1]) ? m[1] : null;
    }
    if (host.endsWith(`.${ROOT}`)) {
        const sub = host.slice(0, -(ROOT.length + 1));
        return !sub.includes('.') && isTribeName(sub) ? sub : null;
    }
    return null;
};

// Ideas about software, games and gadgets get "Build it"; every other idea can
// still use a website, so it gets "Make its website".
const BUILD_CATEGORIES = new Set(['apps', 'ai', 'gaming', 'entertainment', 'robotics', 'invention', 'startups', 'space']);
export const buildWording = (categoryId) => (BUILD_CATEGORIES.has(categoryId)
    ? { button: 'Build it with TribeCode', sheet: 'Build it with TribeCode', what: 'the app' }
    : { button: 'Make its website with TribeCode', sheet: 'Make a website for this idea', what: 'its website' });

const asJson = async (res) => { try { return await res.json(); } catch { return {}; } };

// Is this link name free on TribeCode Cloud? null when it can't be checked right now.
export const checkTribeName = async (name, signal) => {
    if (!isTribeName(name)) return false;
    try {
        const res = await fetch(`${TRIBECODE_CLOUD}/api/check?name=${encodeURIComponent(name)}`, { signal, cache: 'no-store' });
        if (!res.ok) return null;
        const j = await asJson(res);
        return j.name === name ? !!j.free : null;
    } catch (e) {
        if (e?.name === 'AbortError') throw e;
        return null;
    }
};

// Makes the tribe on TribeCode Cloud. Resolves { name, signin }.
// `about` and `source` tell the new tribe what it is building and where it came
// from (TribeCode reads them once it supports them; until then they are ignored).
export const createTribe = async ({ tribe, name, link, about = '', source = '' }) => {
    let res;
    try {
        res = await fetch(`${TRIBECODE_CLOUD}/api/create`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tribe: String(tribe).slice(0, 48), name: String(name).slice(0, 32), link, about: String(about).slice(0, 600), source }),
        });
    } catch {
        throw new Error('TribeCode can\u2019t be reached right now. Check your connection and try again.');
    }
    const j = await asJson(res);
    if (!res.ok) {
        const err = new Error(j.error || 'TribeCode couldn\u2019t make the tribe. Try again in a minute.');
        err.taken = !!j.taken || res.status === 409;
        throw err;
    }
    const made = j.name;
    if (!isTribeName(made)) throw new Error('TribeCode answered with something we don\u2019t recognise. Nothing was saved.');
    // Only follow a sign-in link on the tribe's own address.
    let signin = null;
    try {
        const u = new URL(j.signin);
        if (u.protocol === 'https:' && u.hostname === tribeHost(made)) signin = u.href;
    } catch { /* fall back to the public link */ }
    return { name: made, signin };
};

const unwrap = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

export const getBuildSpaces = async (spaceType, spaceId) => unwrap(await supabase.from('build_spaces')
    .select('id, space_type, space_id, tribe_name, title, status, added_by, created_at, adder:profiles!build_spaces_added_by_fkey(id, username, display_name)')
    .eq('space_type', spaceType).eq('space_id', spaceId)
    .order('status').order('created_at', { ascending: false })) || [];

export const addBuildSpace = async (spaceType, spaceId, tribeName, title = '') => unwrap(await supabase.rpc('add_build_space', {
    p_space_type: spaceType, p_space_id: spaceId, p_tribe_name: tribeName, p_title: title,
}));
export const chooseBuildSpace = async (id) => unwrap(await supabase.rpc('use_build_space', { p_id: id }));
export const removeBuildSpace = async (id) => unwrap(await supabase.rpc('remove_build_space', { p_id: id }));
