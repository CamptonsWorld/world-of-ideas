// The globe at the top of Home: every mission, volunteer day and idea with a
// place, turning slowly. Type a town and it flies there. three.js is big, so it
// loads after the page is up, and not at all for people saving data or without
// 3D graphics: the cards and the link to the Globe page say the same things.
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { useFeature } from '../features';
import { useI18n } from '../i18n/index.jsx';
import { PIN_COLORS, globePins } from '../components/missions/api';
import { openIdeaById } from '../components/impact/api';
import { openPick } from './api';

const MissionGlobe = lazy(() => import('../components/missions/MissionGlobe'));
const LEGEND = [['mission', 'join.globe.missions'], ['event', 'join.globe.events'], ['idea', 'join.globe.ideas']];
// Start on the visitor's side of the world, guessed from their clock. Nothing is looked up or sent.
const START = { lat: 25, lng: Math.max(-180, Math.min(180, -new Date().getTimezoneOffset() / 4)), altitude: 1.75 };

class OrNothing extends React.Component {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    render() { return this.state.failed ? null : this.props.children; }
}

/** `town` is where to fly; `picks` are the cards below, so the ones people do in their own town get a pin there. */
export default function HomeGlobe({ town, picks }) {
    const { setCurrentPage } = useAppContext();
    const { t } = useI18n();
    const on = useFeature('missions_globe');
    const [skip] = useState(() => !!navigator.connection?.saveData);
    const [ready, setReady] = useState(false);
    const [pins, setPins] = useState([]);
    const [height] = useState(() => (window.innerWidth < 760 ? 300 : 460));

    useEffect(() => {
        if (!on || skip) return undefined;
        let live = true;
        const start = () => { if (live) setReady(true); };
        const idle = window.requestIdleCallback ? window.requestIdleCallback(start, { timeout: 2500 }) : setTimeout(start, 600);
        globePins(['mission', 'event', 'idea']).then((rows) => { if (live) setPins(rows); }).catch(() => { /* an empty globe still turns */ });
        return () => { live = false; (window.cancelIdleCallback || clearTimeout)(idle); };
    }, [on, skip]);

    const shown = useMemo(() => {
        if (!town) return pins;
        const here = (picks || []).filter((p) => p.kind === 'mission' && p.where === 'yours')
            .map((p) => ({ pin_type: 'mission', id: p.id, title: p.title, category: p.category, kind: 'volunteer', lat: town.lat, lng: town.lng, city: t('join.yours') }));
        return [...here, ...pins];
    }, [pins, picks, town, t]);
    const focus = useMemo(() => (town ? { lat: town.lat, lng: town.lng, altitude: 0.6 } : null), [town]);
    const select = useCallback((p) => { if (p.pin_type === 'idea') openIdeaById(p.id); else openPick({ kind: p.pin_type, id: p.id }, setCurrentPage); }, [setCurrentPage]);

    if (!on || skip) return null;
    return (
        <OrNothing>
            <div className="jf-globe" role="region" aria-label={t('join.globe')}>
                <div className="jf-globe-box" style={{ height }}>
                    {ready && (
                        <Suspense fallback={null}>
                            <MissionGlobe pins={shown} onSelect={select} focus={focus} height={height} start={START} zoomLabels={[t('join.zoomIn'), t('join.zoomOut')]} />
                        </Suspense>
                    )}
                </div>
                <p className="jf-legend">{LEGEND.map(([type, key]) => <span key={type}><i style={{ background: PIN_COLORS[type] }} aria-hidden="true" />{t(key)}</span>)}</p>
            </div>
        </OrNothing>
    );
}
