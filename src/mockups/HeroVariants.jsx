import React from 'react';
import QuickSubmit from '../components/QuickSubmit';
import ActivityFeed from '../components/ActivityFeed';
import FeaturedIdea from '../components/FeaturedIdea';

// Hero blocks for the layout mockups. 'current' never reaches here: App.jsx
// keeps rendering the live hero for it.
const Brand = ({ logo, size = 'md', align = 'center' }) => (
    <div className={`mk-brand mk-brand-${size} mk-brand-${align}`}>
        <img src={logo} alt="World of Ideas Logo" className="mk-brand-logo" />
        <div className="mk-brand-text">
            <h1 className="hero-title mk-brand-title">World of Ideas.</h1>
            <p className="subtitle mk-brand-sub">Submit your idea. Change the world.</p>
        </div>
    </div>
);

const HeroVariant = ({ variant, logo, isFormOpen, onQuickStart, onFeaturedOpen }) => {
    const input = !isFormOpen && <QuickSubmit onExpand={onQuickStart} />;

    if (variant === 'split') {
        return (
            <>
                <div className="hero-section mk-hero mk-hero-split">
                    <div className="mk-hero-split-left">
                        <Brand logo={logo} size="md" align="left" />
                        {input}
                    </div>
                    <div className="mk-hero-split-right">
                        <FeaturedIdea onOpen={onFeaturedOpen} />
                    </div>
                </div>
                <ActivityFeed />
            </>
        );
    }

    if (variant === 'banner' || variant === 'strip') {
        return (
            <>
                <div className={`hero-section mk-hero mk-hero-row mk-hero-${variant}`}>
                    <Brand logo={logo} size={variant === 'strip' ? 'xs' : 'sm'} align="left" />
                    <div className="mk-hero-row-input">{input}</div>
                </div>
                <ActivityFeed />
            </>
        );
    }

    // 'tight' and 'sidebar' share the compact centered hero.
    return (
        <>
            <div className="hero-section mk-hero mk-hero-tight">
                <Brand logo={logo} size="md" align="center" />
                {input}
            </div>
            {variant !== 'sidebar' && <ActivityFeed />}
        </>
    );
};

export default HeroVariant;
