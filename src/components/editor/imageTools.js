// Shrink big photos in the browser before upload: faster posts on phones,
// less storage, and it strips camera metadata (GPS location) from JPEGs.
// GIFs are kept as they are so animation survives.
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // matches the storage bucket limit
export const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'];

const loadBitmap = (file) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not an image we can read.')); };
    img.src = url;
});

export const prepareImage = async (file, { maxSide = 1600, quality = 0.85 } = {}) => {
    if (!file) throw new Error('No file picked.');
    const type = (file.type || '').toLowerCase();
    if (!type.startsWith('image/')) throw new Error('Only images can be added here.');
    if (type === 'image/gif') {
        if (file.size > MAX_IMAGE_BYTES) throw new Error('GIFs can be up to 5 MB.');
        return file;
    }
    const { img, url } = await loadBitmap(file);
    try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const scale = Math.min(1, maxSide / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const g = canvas.getContext('2d');
        g.drawImage(img, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((res) => canvas.toBlob(res, 'image/webp', quality));
        const outType = blob?.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
        const out = blob?.type === 'image/webp' ? blob : await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
        if (!out) return file;
        if (out.size > MAX_IMAGE_BYTES) throw new Error('That image is too big, even after shrinking. Try a smaller one.');
        const name = (file.name || 'photo').replace(/\.[^.]+$/, '') + (outType === 'image/webp' ? '.webp' : '.jpg');
        return new File([out], name, { type: outType });
    } finally {
        URL.revokeObjectURL(url);
    }
};

// Turns a file name into short alt text: "IMG_2041.HEIC" -> "Photo".
export const altFromName = (name) => {
    const base = String(name || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/[[\]()<>*`~]/g, '').trim();
    if (!base || /^(img|image|photo|screenshot|dsc|pxl)\s?\d/i.test(base) || /^\d+$/.test(base)) return 'Photo';
    return base.slice(0, 80);
};
