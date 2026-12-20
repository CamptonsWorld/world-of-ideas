// Stands in for the staff screens when a build doesn't include them: local
// copies without access to the private staff-tools repository, CI, and the
// single-file build. See scripts/fetch-admin.mjs.
import React from 'react';

export default function AdminUnavailable() {
    return (
        <div className="ds-page">
            <div className="ds-empty">
                <div className="ds-empty-icon" aria-hidden="true">🔒</div>
                <p className="ds-empty-title">Staff tools aren't in this build</p>
                <p>They are kept in a private repository and added when the live site is built.</p>
            </div>
        </div>
    );
}
