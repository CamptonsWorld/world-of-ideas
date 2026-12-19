// Keeps one broken screen from taking the whole app down. Shows a friendly
// message with a way out, and resets when you move to another page.
// After a new deploy, a tab that is still open can ask for a code file that no
// longer exists; that error reloads the page once to pick up the new version.
import React from 'react';

const CHUNK_ERROR = /dynamically imported module|Importing a module script failed|Loading chunk|Failed to fetch/i;
const RELOAD_KEY = 'woi_chunk_reload';

export const PageLoading = () => (
    <div className="ds-loading" role="status" aria-live="polite">
        <span className="ds-spinner" aria-hidden="true" />
        <span className="ds-muted">Loading…</span>
    </div>
);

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
        return (
            <div className="ds-page">
                <div className="ds-empty">
                    <div className="ds-empty-icon" aria-hidden="true">🧩</div>
                    <p className="ds-empty-title">This page hit a snag</p>
                    <p>The rest of the app still works. Try again, or head home.</p>
                    <div className="ds-row" style={{ justifyContent: 'center', '--gap': '8px' }}>
                        <button type="button" className="ds-btn ds-btn-primary" onClick={() => this.setState({ error: null })}>Try again</button>
                        <button type="button" className="ds-btn ds-btn-secondary" onClick={() => { this.setState({ error: null }); onHome?.(); }}>Go home</button>
                    </div>
                </div>
            </div>
        );
    }
}
