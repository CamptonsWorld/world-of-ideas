// The founder's Team tab: deciding offers to help and managing roles and
// committees. Admin-only code: it lives in src/founder/ so it ships in the
// admin bundle only. Every function checks for an admin in the database too.
import { helpersRpc as rpc } from '../team/helpersApi';

export const fetchTeamOverview = () => rpc('team_admin_overview');
export const decideOffer = (id, status, note = null) => rpc('team_decide', { p_id: id, p_status: status, p_note: note || null });
export const setTeamMember = (group, userId, role = null) => rpc('team_set_member', { p_group: group, p_user: userId, p_role: role });
export const inviteToTeam = (group, name, role = 'member') => rpc('team_invite', { p_group: group, p_name: name, p_role: role });
export const giveTools = (group, userId, on) => rpc('team_give_tools', { p_group: group, p_user: userId, p_on: on });
export const setTeamGroup = (key, patch) => rpc('set_team_group', { p_key: key, p_patch: patch });
export const addCommittee = (name, summary, seats) => rpc('add_team_committee', { p_name: name, p_summary: summary || '', p_seats: Number(seats) || 5 });
export const removeCommittee = (key) => rpc('remove_team_committee', { p_key: key });

export const OFFER_STATUS = {
    new: 'New', talking: 'Talking', trial: 'On trial', accepted: 'Accepted', declined: 'Declined', withdrawn: 'Withdrawn',
};
export const TEAM_ROLE = { lead: 'Lead', member: 'Member', trial: 'Trial' };
export const hoursLabel = (h) => {
    const n = Number(h);
    if (!n) return '';
    if (n <= 2) return '1-2 h/week';
    if (n <= 5) return '3-5 h/week';
    if (n <= 10) return '6-10 h/week';
    return '10+ h/week';
};
export const LOG_WORDS = {
    applied: 'offered to help with', withdrew: 'took back their offer for', talking: 'is talking with', trial: 'started a trial on',
    accepted: 'joined', declined: 'was declined for', removed: 'left', added: 'was added to', role_lead: 'now leads',
    role_member: 'is now a member of', role_trial: 'is on trial with', tools_on: 'got staff tools from', tools_off: 'lost staff tools from',
    settings: 'settings changed:', committee_added: 'new committee:', committee_removed: 'removed committee:',
};
