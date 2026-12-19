import React, { useEffect, useState } from 'react';
import ShareSheet from './ShareSheet';
import { SHARE_VARIANTS, CARD_LOOKS, getShareVariant, setShareVariant, getCardLook, setCardLook } from './shareVariants';
import { useAppContext } from '../context/AppContext';

// Picker for the share sheet mockups, shown only with ?variant=share-... in
// the URL. Opens the sheet with a real idea when the feed has one, else with
// sample data, so every variant can be compared on the same content.
const SAMPLE = {
    idea: {
        id: 'demo-idea', title: 'Solar canopies over every parking lot in America', type: 'infrastructure', category: 'infrastructure',
        description: 'Shade cars, charge EVs and power 30 million homes using land we have already paved over.',
        author: 'Campton Wilkins', votes: 12840, commentCount: 412, forks: 96,
    },
    profile: {
        id: 'demo-profile', display_name: 'Campton Wilkins', job: 'Founder', location: 'Austin, TX', borderColor: '#7d5fff',
        bio: 'Building World of Ideas, a place where anyone can post an idea and find the people to make it real.',
        submissions: 37, followersCount: 2480, influence: 9150,
    },
    club: {
        id: 'demo-club', name: 'Climate Builders', category: 'Technology', color: '#1DD1A1', memberCount: 1204,
        description: 'Engineers, policy nerds and tinkerers shipping real climate fixes, one idea at a time.',
    },
};
const TITLES = { idea: 'Share this idea', profile: 'Share your profile', club: 'Invite people to this club', posted: 'Your idea is live. Share it.' };

export default function ShareMockups() {
    const { ideas } = useAppContext();
    const variant = getShareVariant();
    const look = getCardLook();
    const initial = new URLSearchParams(window.location.search).get('sheet') || 'idea';
    const [open, setOpen] = useState(['idea', 'profile', 'club', 'posted'].includes(initial) ? initial : 'idea');

    useEffect(() => {
        const url = new URL(window.location.href);
        if (open) url.searchParams.set('sheet', open); else url.searchParams.delete('sheet');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }, [open]);

    const realIdea = (ideas || []).find((i) => i?.id && i?.title);
    const kind = open === 'posted' ? 'idea' : open;
    const data = kind === 'idea' ? (realIdea || SAMPLE.idea) : SAMPLE[kind];

    return (
        <>
            {open && (
                <ShareSheet
                    key={`${variant.id}-${open}`}
                    kind={kind}
                    id={data.id}
                    data={data}
                    isOwner={open !== 'idea'}
                    title={TITLES[open]}
                    onClose={() => setOpen(null)}
                />
            )}
            {!open && (
                <div className="ws-mock-bar" role="region" aria-label="Share sheet mockups">
                    <div className="ws-mock-row">
                        {SHARE_VARIANTS.map((v) => (
                            <button key={v.id} type="button" className={v.id === variant.id ? 'on' : ''} onClick={() => setShareVariant(v.id)}>{v.label}</button>
                        ))}
                    </div>
                    <div className="ws-mock-blurb">{variant.blurb}</div>
                    {variant.id === 'share-calm' && (
                        <>
                            <div className="ws-mock-row">
                                <span className="ws-mock-label">Card colors</span>
                                {CARD_LOOKS.colorways.map((c) => (
                                    <button key={c.id} type="button" className={look.colorway === c.id ? 'on' : ''} onClick={() => setCardLook('card', c.id)}>{c.label}</button>
                                ))}
                            </div>
                            <div className="ws-mock-row">
                                <span className="ws-mock-label">Type</span>
                                {CARD_LOOKS.types.map((t) => (
                                    <button key={t.id} type="button" className={look.type === t.id ? 'on' : ''} onClick={() => setCardLook('type', t.id)}>{t.label}</button>
                                ))}
                            </div>
                        </>
                    )}
                    <div className="ws-mock-row">
                        {['idea', 'profile', 'club', 'posted'].map((k) => (
                            <button key={k} type="button" onClick={() => setOpen(k)}>Open {k === 'posted' ? 'after posting' : k}</button>
                        ))}
                    </div>
                </div>
            )}
        </>
    );
}
