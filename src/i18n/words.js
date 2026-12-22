// Small pieces of a sentence that differ by language.

/** "1 idea" or "{count} ideas": the messages `<key>.one` and `<key>.many`. */
export const countOf = (t, key, count, lang) => (count === 1 ? t(`${key}.one`) : t(`${key}.many`, { count: Number(count).toLocaleString(lang) }));

/** "a, b and c" the way this language writes it. */
export function listOf(items, lang) {
    try { return new Intl.ListFormat(lang === 'en' ? 'en-GB' : lang, { type: 'conjunction' }).format(items); } catch { return items.join(', '); }
}
