// Turns a typed place ("Galveston, TX") into map coordinates with the free
// Open-Meteo geocoder (no key, no account, CORS enabled). Only the place name
// the person typed is sent. Results are rounded to about 1 km before they are
// saved, so nobody's exact spot ends up on the globe.
const ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';

export async function searchPlaces(text, { count = 5, signal } = {}) {
    const name = String(text || '').split(',')[0].trim();
    if (name.length < 2) return [];
    const url = `${ENDPOINT}?name=${encodeURIComponent(name)}&count=${count}&language=en&format=json`;
    let res;
    try { res = await fetch(url, { signal }); } catch (e) {
        if (e?.name === 'AbortError') throw e;
        throw new Error('Place search is not answering. Try again in a minute.');
    }
    if (!res.ok) throw new Error('Place search is not answering. Try again in a minute.');
    const body = await res.json();
    const hint = String(text).split(',').slice(1).join(',').trim().toLowerCase();
    const rows = (body.results || []).map((r) => ({
        label: [r.name, r.admin1, r.country].filter(Boolean).join(', '),
        city: [r.name, r.admin1_code || r.admin1 || r.country_code].filter(Boolean).join(', ').slice(0, 80),
        lat: Math.round(r.latitude * 100) / 100,
        lng: Math.round(r.longitude * 100) / 100,
        score: hint && [r.admin1, r.country, r.country_code, r.admin1_code].some((x) => x && String(x).toLowerCase().startsWith(hint)) ? 1 : 0,
    }));
    return rows.sort((a, b) => b.score - a.score);
}

// Best single match, or null. Used to place events on the globe from their city.
export async function geocodeCity(text) {
    try { return (await searchPlaces(text, { count: 3 }))[0] || null; } catch { return null; }
}
