// The fluff check the feedback form runs as people type. The database runs the
// same rules again (woi_feedback_signal in
// supabase/migrations/20270105700000_feedback.sql); `npm run test:feedback`
// checks the two agree. Under FLUFF_BELOW a report is filed under Filtered.

export const FLUFF_BELOW = 0.2;

const tokens = (text, min) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= min);

export function feedbackSignal({ kind = 'other', title = '', body = '', expected = '', steps = '' }) {
    const text = `${title} ${body} ${expected} ${steps}`.trim();
    const notes = [];
    const all = tokens(text, 2).length;
    const unique = new Set(tokens(text, 3)).size;
    const letters = (text.match(/\p{L}/gu) || []).length;
    const links = (text.match(/https?:\/\//gi) || []).length;
    let s = 0.5;

    if (kind !== 'praise') {
        if (text.length < 15) { s -= 0.4; notes.push('very short'); }
        if (all < 4) { s -= 0.3; notes.push('only a few words'); } else if (all >= 12) s += 0.2;
        if (all >= 30) s += 0.1;
    } else if (all === 0) {
        s -= 0.5; notes.push('no words');
    }
    if (all >= 6 && unique / Math.max(all, 1) < 0.35) { s -= 0.3; notes.push('repeats itself'); }
    if (/([^aeiouy0-9\s\p{P}])\1{4,}|[bcdfghjklmnpqrstvwxz]{7,}|(.)\2{5,}/iu.test(text)) { s -= 0.3; notes.push('looks like random typing'); }
    if (text.length > 0 && letters / text.length < 0.4) { s -= 0.3; notes.push('mostly symbols or emoji'); }
    if (links >= 3 || (links >= 1 && all < 6)) { s -= 0.3; notes.push('mostly links'); }
    if (kind === 'bug') {
        if (steps.trim() || expected.trim()) s += 0.1;
        if (/\b(when|after|clicked|click|tap|tapped|tried|page|button|error|screen|loading|says)\b/i.test(text)) s += 0.1;
    }
    return { signal: Math.round(Math.min(Math.max(s, 0), 1) * 1000) / 1000, notes };
}

// A friendly nudge for the form, or '' when the report reads fine.
export function coachFor(kind, fields) {
    const { signal, notes } = feedbackSignal({ kind, ...fields });
    const words = `${fields.title || ''} ${fields.body || ''}`.trim();
    if (!words) return '';
    if (signal < FLUFF_BELOW) {
        if (notes.includes('looks like random typing')) return 'This looks like random typing. Tell us in a sentence what happened.';
        if (notes.includes('mostly links')) return 'Add a sentence about what the link shows. Links alone are hard to act on.';
        return 'A bit more, please: a sentence or two helps us act on it.';
    }
    if (kind === 'bug' && signal < 0.6) return 'Tip: say which page you were on and what you tapped. It helps us find it fast.';
    if (kind === 'idea' && signal < 0.5) return 'Tip: say who it would help and how. Ideas with a why get picked first.';
    return '';
}
