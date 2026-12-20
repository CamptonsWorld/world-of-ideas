// Checks a club's governance log in the browser, without trusting the server.
//
// Each log entry stores the SHA-256 fingerprint of its own text plus the
// fingerprint of the entry before it (see woi_audit_entry_text in
// supabase/migrations/20261231500000_club_types_and_protections.sql). If anyone
// changes or removes an old entry, every fingerprint after it stops matching.
//
// entryText must build exactly the same text as the database does.

// One entry's text. `detail_text` is the entry's detail as Postgres prints it
// (select detail::text), so key order and spacing match.
export const entryText = (row) => [
    row.prev_hash || 'genesis',
    String(row.seq),
    String(row.id),
    String(row.group_id),
    row.actor_id ? String(row.actor_id) : '',
    row.action,
    row.target_id ?? '',
    row.detail_text ?? '{}',
    String(Math.floor(new Date(row.created_at).getTime())),
].join('|');

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export const sha256 = async (text) => {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) throw new Error('This browser can\u2019t check fingerprints.');
    return hex(await subtle.digest('SHA-256', new TextEncoder().encode(text)));
};

// rows: the whole log, oldest first. Returns { ok, entries, head, brokenAt }.
export const verifyLog = async (rows) => {
    let prev = null;
    let n = 0;
    for (const row of rows) {
        n += 1;
        const expected = await sha256(entryText({ ...row, prev_hash: prev }));
        if (Number(row.seq) !== n || (row.prev_hash || null) !== prev || row.hash !== expected) {
            return { ok: false, entries: n - 1, head: prev, brokenAt: n };
        }
        prev = row.hash;
    }
    return { ok: true, entries: n, head: prev, brokenAt: null };
};

// A short, readable form of a fingerprint: 4 groups of 4.
export const shortPrint = (hash) => (hash ? String(hash).slice(0, 16).match(/.{4}/g).join(' ') : '—');
