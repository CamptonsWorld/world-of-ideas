import React from 'react';
import { CATEGORIES } from '../data/categories';

// Mockup B of the create flow (?flow=quick): one small card instead of the
// six-step form. "Review and post" and "Add plan, team and resources" both hand
// the text to the real form (as a saved draft), so posting still goes through
// the normal checks.
const FORM_DRAFT_KEY = 'woi_submission_form_draft_v1';
const QUICK_CATEGORIES = CATEGORIES.slice(0, 10);

const QuickComposer = ({ initialTitle = '', onClose, onOpenFullForm }) => {
    const [title, setTitle] = React.useState(initialTitle);
    const [summary, setSummary] = React.useState('');
    const [category, setCategory] = React.useState(QUICK_CATEGORIES[0]?.id || 'invention');
    const ready = title.trim().length > 3;

    const handOff = (step) => {
        try {
            localStorage.setItem(FORM_DRAFT_KEY, JSON.stringify({
                formData: { title: title.trim(), subtitle: summary.trim(), body: summary.trim() },
                activePaths: [category],
                currentStep: step,
            }));
        } catch (_) { }
        onOpenFullForm();
    };

    return (
        <div className="dimmer-overlay mk-quick-overlay" onClick={onClose}>
            <div className="mk-quick" onClick={(e) => e.stopPropagation()}>
                <div className="mk-quick-head">
                    <div className="mk-quick-title">Share an idea</div>
                    <button type="button" className="mk-quick-close" onClick={onClose} aria-label="Close">×</button>
                </div>
                <input
                    className="mk-quick-input"
                    placeholder="Your idea in one line"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    autoFocus
                />
                <textarea
                    className="mk-quick-text"
                    placeholder="What problem does it solve, and how? A sentence or two is enough."
                    rows={3}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                />
                <div className="mk-quick-chips">
                    {QUICK_CATEGORIES.map((c) => (
                        <button
                            key={c.id}
                            type="button"
                            className={`mk-quick-chip ${category === c.id ? 'active' : ''}`}
                            style={category === c.id ? { background: c.color, borderColor: c.color } : undefined}
                            onClick={() => setCategory(c.id)}
                        >
                            <span>{c.icon}</span> {c.label}
                        </button>
                    ))}
                </div>
                <div className="mk-quick-actions">
                    <button type="button" className="mk-quick-more" disabled={!ready} onClick={() => handOff(2)}>
                        + Add plan, team and resources
                    </button>
                    <button type="button" className="mk-quick-post" disabled={!ready} onClick={() => handOff(5)}>
                        Review and post
                    </button>
                </div>
            </div>
        </div>
    );
};

export default QuickComposer;
