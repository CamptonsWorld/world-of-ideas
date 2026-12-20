import React, { useState, useEffect } from 'react';
import { useT } from '../i18n/index.jsx';
import { useLessMotion } from '../a11y/settings';

const PROMPTS = ['home.prompt1', 'home.prompt2', 'home.prompt3', 'home.prompt4'];

// The "start an idea" box on the home page. Its prompt changes every few
// seconds, unless the person asked for less motion.
const QuickSubmit = ({ onExpand }) => {
    const t = useT();
    const lessMotion = useLessMotion();
    const [placeholderIndex, setPlaceholderIndex] = useState(0);

    useEffect(() => {
        if (lessMotion) return undefined;
        const interval = setInterval(() => {
            setPlaceholderIndex(prev => (prev + 1) % PROMPTS.length);
        }, 3000);
        return () => clearInterval(interval);
    }, [lessMotion]);

    return (
        <div className="hero-input-container">
            <div
                className="hero-input-trigger"
                role="button"
                tabIndex={0}
                aria-label={t('home.startIdea')}
                onClick={() => onExpand('')}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onExpand(''); } }}
            >
                <span key={placeholderIndex} className="input-anim fade-in" aria-hidden="true">
                    {t(PROMPTS[placeholderIndex])}
                </span>
            </div>
        </div>
    );
};

export default QuickSubmit;
