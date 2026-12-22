// The globe on Home, under the ideas: every mission, volunteer day and idea with
// a place, turning slowly on the page itself. Beside it: your town, what the
// pins mean, what is under the pin you tapped, and a few more things to do.
// With a town typed, it flies there. three.js is big, so Home draws this only as
// the reader gets near it (WhenNear), and it stays away for people saving data
// or without 3D graphics: the Globe page has the same list.
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { useFeature } from '../features';
import { useI18n } from '../i18n/index.jsx';
import { PIN_COLORS, globePins } from '../components/missions/api';
import { openIdeaById } from '../components/impact/api';
import { Button, go } from '../redesign/ui';
import { openPick } from './api';
import { emojiOf, factsOf } from './JoinFirst';
import TownRow from './TownRow';

const MissionGlobe = lazy(() => import('../components/missions/MissionGlobe'));
const TYPES = ['mission', 'event', 'idea'];
const PLURAL = { mission: 'join.globe.missions', event: 'join.globe.events', idea: 'join.globe.ideas' };
// Start on the visitor's side of the world, guessed from their clock. Nothing is looked up or sent.
const START = { lat: 25, lng: Math.max(-180, Math.min(180, -new Date().getTimezoneOffset() / 4)), altitude: 1.7 };

const PHONE = typeof window !== 'undefined' && window.innerWidth < 900;
export const GLOBE_HEIGHT = PHONE ? 320 : 500;
/** Room to keep for the whole part until it is drawn. */
export const GLOBE_SPACE = GLOBE_HEIGHT + (PHONE ? 560 : 120);

class OrNothing extends React.Component {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    render() { return this.state.failed ? null : this.props.children; }
}

/** What is under the pin they tapped: one thing in full, or a list when several share the spot. */
function Here({ items, onOpen, onClose }) {
    const { t, lang } = useI18n();
    const box = useRef(null);
    // On a phone this sits below the globe, so bring it into view.
    useEffect(() => { box.current?.scrollIntoView({ block: 'nearest' }); }, [items]);
    const day = (d) => new Date(d).toLocaleDateString(lang, { month: 'short', day: 'numeric' });
    const about = (p) => [p.pin_type === 'mission' && p.subtitle, p.city, p.starts_at ? day(p.starts_at) : p.deadline && t('join.until', { date: day(p.deadline) })].filter(Boolean).join(' · ');
    const [one] = items;
    return (
        <div className="ds-card jf-here" ref={box} role="status">
            <button type="button" className="jf-here-close" onClick={onClose} aria-label={t('common.close')}><X size={16} aria-hidden="true" /></button>
            {items.length === 1 ? (
                <>
                    <p className="jf-here-kind"><i style={{ background: PIN_COLORS[one.pin_type] }} aria-hidden="true" />{t(`globe.${one.pin_type}`)}</p>
                    <h3 className="ds-h3" dir="auto">{one.title}</h3>
                    <p className="jf-facts">{about(one)}</p>
                    {one.pin_type === 'idea' && one.subtitle && <p className="jf-line" dir="auto">{one.subtitle}</p>}
                    {/* A demo mission can be copied, not taken: say so before they open it. */}
                    <Button kind="primary" size="sm" onClick={() => onOpen(one)}>{t(one.is_seed && one.pin_type === 'mission' ? 'globe.copy' : 'join.see')}</Button>
                </>
            ) : (
                <>
                    <h3 className="ds-h3">{t('globe.here')}</h3>
                    <ul className="jf-do">
                        {items.slice(0, 12).map((p) => (
                            <li key={`${p.pin_type}-${p.id}`}><button type="button" onClick={() => onOpen(p)}>
                                <i style={{ background: PIN_COLORS[p.pin_type] }} aria-hidden="true" />
                                <span><strong dir="auto">{p.title}</strong><small>{[t(`globe.${p.pin_type}`), about(p)].filter(Boolean).join(' · ')}</small></span>
                                <ArrowRight size={16} aria-hidden="true" />
                            </button></li>
                        ))}
                    </ul>
                </>
            )}
        </div>
    );
}

/** `town` is where to fly; `picks` are the cards on top and `next` the ones after them, so what people do in their own town gets a pin there. */
export default function HomeGlobe({ town, onTown, picks, next = [] }) {
    const { setCurrentPage } = useAppContext();
    const { t, lang } = useI18n();
    const on = useFeature('missions_globe');
    const [skip] = useState(() => !!navigator.connection?.saveData);
    const [pins, setPins] = useState([]);
    const [off, setOff] = useState([]); // kinds of pin switched off
    const [here, setHere] = useState([]);

    useEffect(() => {
        if (!on || skip) return undefined;
        let live = true;
        globePins(TYPES).then((rows) => { if (live) setPins(rows); }).catch(() => { /* an empty globe still turns */ });
        return () => { live = false; };
    }, [on, skip]);

    const all = useMemo(() => {
        if (!town) return pins;
        const mine = [...(picks || []), ...next].filter((p) => p.kind === 'mission' && p.where === 'yours')
            .map((p) => ({ pin_type: 'mission', id: p.id, title: p.title, category: p.category, kind: 'volunteer', lat: town.lat, lng: town.lng, city: t('join.yours'), deadline: p.ends, is_seed: false }));
        return [...mine, ...pins];
    }, [pins, picks, next, town, t]);
    const shown = useMemo(() => all.filter((p) => !off.includes(p.pin_type)), [all, off]);
    // Demo pins are never counted as if people had posted them.
    const counts = useMemo(() => Object.fromEntries(TYPES.map((type) => [type, all.filter((p) => p.pin_type === type && p.is_seed === false).length])), [all]);
    const focus = useMemo(() => (town ? { lat: town.lat, lng: town.lng, altitude: 0.6 } : null), [town]);
    const open = useCallback((p) => { if ((p.pin_type || p.kind) === 'idea') openIdeaById(p.id); else openPick({ kind: p.pin_type || p.kind, id: p.id }, setCurrentPage); }, [setCurrentPage]);
    const select = useCallback((p) => setHere([p]), []);
    const toggle = (type) => { setHere([]); setOff((now) => (now.includes(type) ? now.filter((x) => x !== type) : [...now, type])); };

    if (!on || skip) return null;
    return (
        <OrNothing>
            <section className="hm-part jf-globe" aria-labelledby="hm-globe">
                <h2 id="hm-globe" className="jf-title">{t('join.globe')}</h2>
                <p className="hm-sub">{t('globe.sub')}</p>
                <div className="jf-globe-row">
                    <div className="jf-globe-box" style={{ height: GLOBE_HEIGHT, maxWidth: GLOBE_HEIGHT }}>
                        <Suspense fallback={null}>
                            <MissionGlobe pins={shown} onSelect={select} onList={setHere} focus={focus} height={GLOBE_HEIGHT} start={START} zoomLabels={[t('join.zoomIn'), t('join.zoomOut')]} />
                        </Suspense>
                    </div>
                    <div className="jf-globe-side">
                        <TownRow town={town} onTown={(next) => { setHere([]); onTown(next); }} />
                        <div className="jf-key" role="group" aria-label={t('globe.key')}>
                            {TYPES.map((type) => (
                                <button key={type} type="button" aria-pressed={!off.includes(type)} onClick={() => toggle(type)}>
                                    <i style={{ '--pin': PIN_COLORS[type] }} aria-hidden="true" />
                                    <span><strong>{t(PLURAL[type])}{counts[type] > 0 && ` · ${counts[type].toLocaleString(lang)}`}</strong><small>{t(`globe.${type}About`)}</small></span>
                                </button>
                            ))}
                        </div>
                        {here.length > 0 ? <Here items={here} onOpen={open} onClose={() => setHere([])} /> : next.length > 0 && (
                            <div>
                                <h3 className="ds-h3">{t('globe.more')}</h3>
                                <ul className="jf-do">
                                    {next.map((p) => (
                                        <li key={`${p.kind}-${p.id}`}><button type="button" onClick={() => open(p)}>
                                            <span aria-hidden="true">{emojiOf(p)}</span>
                                            <span><strong dir="auto">{p.title}</strong><small>{factsOf(p, t, lang)}</small></span>
                                            <ArrowRight size={16} aria-hidden="true" />
                                        </button></li>
                                    ))}
                                </ul>
                            </div>
                        )}
                        <button type="button" className="ds-link jf-all" onClick={() => go(setCurrentPage, 'missions')}>{t('join.map')} <ArrowRight size={14} aria-hidden="true" /></button>
                    </div>
                </div>
            </section>
        </OrNothing>
    );
}
