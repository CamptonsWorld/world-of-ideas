// Which switches are on, worked out from the rows in feature_flags.
// Kept apart from src/features.jsx so it can be tested without a browser
// (test/preview-flags.test.mjs).
//
// A switch with no row is off. One exception: on a branch preview (a Vercel
// preview deployment, see vite.config.js) a feature marked `preview: true` in
// FEATURES shows before its database row exists, so new work can be looked at
// before its migration runs. Once the row exists, the row decides, on a
// preview as everywhere else. The live site never uses the exception.
export const mergeFlags = (features, rows, preview = false) => {
    const flags = Object.fromEntries(Object.keys(features).map((k) => [k, 'off']));
    if (preview && Array.isArray(rows)) {
        const known = new Set(rows.map((r) => r && r.key));
        for (const [key, f] of Object.entries(features)) if (f && f.preview && !known.has(key)) flags[key] = 'on';
    }
    (rows || []).forEach((r) => { if (r && r.key) flags[r.key] = r.state; });
    return flags;
};
