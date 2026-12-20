// Icon names used by badges (src/profile/badges.js) and kinds of work
// (src/profile/linkKinds.js), mapped to lucide components.
import {
    Lightbulb, UserCheck, Flag, CheckCircle2, Milestone, Rocket, SearchCheck, HeartHandshake, CalendarCheck,
    Briefcase, ThumbsUp, Users, ShieldCheck, FolderCheck, GitBranch, Crown, Sparkles, MapPin, Bug, BookOpen,
    Award, Code2, Palette, PenTool, FlaskConical, Video, Mic, Trophy, Heart, Shapes,
} from 'lucide-react';

const ICONS = {
    lightbulb: Lightbulb, 'user-check': UserCheck, flag: Flag, 'check-circle': CheckCircle2, milestone: Milestone,
    rocket: Rocket, 'search-check': SearchCheck, 'heart-handshake': HeartHandshake, 'calendar-check': CalendarCheck,
    briefcase: Briefcase, 'thumbs-up': ThumbsUp, users: Users, 'shield-check': ShieldCheck, 'folder-check': FolderCheck,
    'git-branch': GitBranch, crown: Crown, sparkles: Sparkles, 'map-pin': MapPin, bug: Bug, 'book-open': BookOpen,
    award: Award, code: Code2, palette: Palette, pen: PenTool, flask: FlaskConical, video: Video, mic: Mic,
    trophy: Trophy, heart: Heart, shapes: Shapes,
};

export const iconFor = (name) => ICONS[name] || Award;
