// Offers to help run World of Ideas: the public side, used by the Help page.
// The rules live in the database
// (supabase/migrations/20261229500000_team_and_helpers.sql).
// Public code: never import from src/founder/ or src/admin/ here.
import { supabase } from '../supabaseClient';

const clean = (error) => String(error?.message || 'Something went wrong. Please try again.')
    .replace(/^forbidden:\s*/i, '')
    .replace(/^./, (c) => c.toUpperCase());

export const helpersRpc = async (fn, args = {}) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { success: false, reason: clean(error) };
    return { success: true, data };
};

export const fetchOpenTeams = () => helpersRpc('team_open_groups');
export const fetchMyOffers = () => helpersRpc('my_team_applications');
export const offerToHelp = ({ group, why, skills, hours, timeZone, link }) => helpersRpc('team_apply', {
    p_group: group, p_why: why, p_skills: skills || '', p_hours: hours ? Number(hours) : null,
    p_time_zone: timeZone || null, p_link: link || null,
});
export const withdrawOffer = (id) => helpersRpc('team_withdraw', { p_id: id });

export const MY_STATUS = {
    new: 'Offer sent', talking: 'We will message you', trial: 'On a 30-day trial', accepted: 'On the team',
    member: 'On the team', declined: 'Not this time', withdrawn: 'You took it back',
};
export const HOURS = [
    { value: 1, label: '1 to 2 hours a week' },
    { value: 3, label: '3 to 5 hours a week' },
    { value: 6, label: '6 to 10 hours a week' },
    { value: 11, label: 'More than 10 hours a week' },
];
