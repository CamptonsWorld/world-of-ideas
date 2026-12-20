// Sign-ups and applications: the public side, used by the Sign up and apply
// page. The rules live in the database
// (supabase/migrations/20270103300000_signups_and_scale.sql).
// Public code: never import from src/admin/ here.
import { supabase } from '../supabaseClient';

const clean = (error) => String(error?.message || 'Something went wrong. Please try again.')
    .replace(/^forbidden:\s*/i, '')
    .replace(/^./, (c) => c.toUpperCase());

const rpc = async (fn, args = {}) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { success: false, reason: clean(error) };
    return { success: true, data };
};

export const fetchOpenForms = () => rpc('forms_open');
export const fetchMyAnswers = () => rpc('my_form_responses');
export const sendForm = (key, answers) => rpc('form_submit', { p_key: key, p_answers: answers });
export const takeBackAnswer = (id) => rpc('form_withdraw', { p_id: id });

export const FORM_GROUPS = [
    { kind: 'interest', title: 'Work with us', note: 'For businesses, nonprofits, schools, cities and press.' },
    { kind: 'application', title: 'Programs', note: 'Lead something in your city or at your school.' },
    { kind: 'signup', title: 'Waitlists', note: 'World of Ideas opens in waves. Get told when the next one opens.' },
    { kind: 'feedback', title: 'Tell us', note: 'Ideas and problems with the site itself.' },
];
export const MY_STATUS = {
    new: 'Sent', reviewing: 'Being read', accepted: 'Accepted', declined: 'Not this time', closed: 'Closed', withdrawn: 'You took it back',
};

// Checks answers before sending; the database checks them again.
export const checkAnswers = (fields, answers) => {
    for (const f of fields) {
        const v = answers[f.key];
        const empty = v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0);
        if (empty) { if (f.required) return `Please answer: ${f.label}`; continue; }
        if (f.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v).trim())) return `Please check the email address in: ${f.label}`;
        if (f.type === 'link' && !/^https:\/\/\S+$/i.test(String(v).trim())) return `Links must start with https:// (${f.label})`;
        if (f.type === 'number' && Number.isNaN(Number(v))) return `Please enter a number for: ${f.label}`;
    }
    return '';
};
