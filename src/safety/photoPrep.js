// Re-draws a picture in the browser before it is uploaded. The new file keeps
// only the pixels: the hidden details a phone adds (GPS location, camera,
// date) are dropped, odd file types become WebP (or JPEG), and big photos are
// scaled down. If the browser can't read the picture, the original file is
// returned and the bucket's own type and size rules still apply.
const READABLE = /^image\/(jpeg|jpg|png|webp|gif|avif|bmp)$/i;

const toBlob = (canvas, type, quality) => new Promise((resolve) => {
    try { canvas.toBlob((b) => resolve(b), type, quality); } catch { resolve(null); }
});

const decode = async (file) => {
    if (typeof createImageBitmap === 'function') {
        try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* try an <img> */ }
    }
    const url = URL.createObjectURL(file);
    try {
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
        await img.decode();
        return img;
    } finally {
        setTimeout(() => URL.revokeObjectURL(url), 0);
    }
};

export async function prepareImage(file, { maxSide = 1600, quality = 0.86 } = {}) {
    if (!file || typeof document === 'undefined' || !READABLE.test(file.type || '')) return file;
    let pic;
    try { pic = await decode(file); } catch { return file; }
    const width = pic.width || pic.naturalWidth;
    const height = pic.height || pic.naturalHeight;
    if (!width || !height) return file;
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(pic, 0, 0, w, h);
    let blob = await toBlob(canvas, 'image/webp', quality);
    if (!blob || blob.type !== 'image/webp') {
        // No WebP encoder (older Safari): JPEG on white, so see-through parts don't turn black.
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
        blob = await toBlob(canvas, 'image/jpeg', quality);
    }
    pic.close?.();
    if (!blob) return file;
    const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
    const base = String(file.name || 'photo').replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_').slice(0, 60) || 'photo';
    try {
        return new File([blob], `${base}.${ext}`, { type: blob.type });
    } catch {
        blob.name = `${base}.${ext}`;
        return blob;
    }
}
