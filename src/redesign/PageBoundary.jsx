// Keeps one broken screen from taking the whole app down. Shows a friendly
// message with a way out, and resets when you move to another page.
// After a new deploy, a tab that is still open can ask for a code file that no
// longer exists; that error reloads the page once to pick up the new version.
import React from 'react';
import { useT } from '../i18n/index.jsx';
import { openFeedback } from '../feedback/feedbackApi';

const CHUNK_ERROR = /dynamically imported module|Importing a module script failed|Loading chunk|Failed to fetch/i;
const RELOAD_KEY = 'woi_chunk_reload';

export const PageLoading = () => {
    const t = useT();
    return (
        <div className="ds-loading" role="status" aria-live="polite">
            <span className="ds-spinner" aria-hidden="true" />
            <span className="ds-muted">{t('common.loading')}</span>
        </div>
    );
};

const Snag = ({ onRetry, onHome, onReport }) => {
    const t = useT();
    return (
        <div className="ds-page">
            <div className="ds-empty" role="alert">
                <div className="ds-empty-icon" aria-hidden="true">🧩</div>
                <p className="ds-empty-title">{t('error.title')}</p>
                <p>{t('error.body')}</p>
                <div className="ds-row" style={{ justifyContent: 'center', '--gap': '8px' }}>
                    <button type="button" className="ds-btn ds-btn-primary" onClick={onRetry}>{t('error.retry')}</button>
                    <button type="button" className="ds-btn ds-btn-secondary" onClick={onHome}>{t('error.home')}</button>
                </div>
                <button type="button" className="ds-btn ds-btn-ghost is-sm" style={{ marginTop: 8 }} onClick={onReport}>{t('error.report', null, 'Report this problem')}</button>
            </div>
        </div>
    );
};

export default class PageBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { error: null };
    }

    static getDerivedStateFromError(error) {
        return { error };
    }

    componentDidCatch(error, info) {
        console.error('Page error:', error, info?.componentStack);
        if (CHUNK_ERROR.test(String(error?.message || error))) {
            let tried = false;
            try { tried = sessionStorage.getItem(RELOAD_KEY) === '1'; sessionStorage.setItem(RELOAD_KEY, '1'); } catch { /* private mode */ }
            if (!tried) window.location.reload();
        }
    }

    componentDidUpdate(prev) {
        if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
    }

    render() {
        if (!this.state.error) return this.props.children;
        const { onHome } = this.props;
        // "Report this problem" opens the feedback form with the error already in it.
        const report = () => openFeedback('bug', {
            kind: 'bug', title: 'A page stopped working',
            body: `The page showed "Something went wrong".\nError: ${String(this.state.error?.message || this.state.error).slice(0, 300)}\n\nWhat I was doing: `,
        });
        return <Snag onRetry={() => this.setState({ error: null })} onHome={() => { this.setState({ error: null }); onHome?.(); }} onReport={report} />;
    }
}
