// Only let people-supplied links be web links (or inline images). Blocks
// javascript: and other schemes that would run code when clicked.
export const safeUrl = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return null;
    if (/^data:image\/(png|jpe?g|gif|webp|avif);base64,/i.test(raw)) return raw;
    try {
        const url = new URL(raw, typeof window !== 'undefined' ? window.location.origin : 'https://localhost');
        return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
    } catch {
        return null;
    }
};
