// Countries for the optional "where are you voting from" picker. Names come
// from the browser in the reader's language (Intl.DisplayNames); flags are
// built from the two-letter code.
const CODES = ('AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ '
    + 'DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR '
    + 'KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PR PS PT PW '
    + 'PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW')
    .split(' ');

let names = null;
const display = () => {
    try { return new Intl.DisplayNames([navigator.language || 'en'], { type: 'region' }); } catch { return null; }
};
export const countryName = (code) => {
    if (!code) return '';
    try { return (names ||= display())?.of(code) || code; } catch { return code; }
};
export const flag = (code) => (/^[A-Z]{2}$/.test(code || '')
    ? String.fromCodePoint(...[...code].map((c) => 0x1F1E6 + c.charCodeAt(0) - 65))
    : '\u{1F30D}');

export const COUNTRIES = () => CODES.map((c) => ({ code: c, name: countryName(c) })).sort((a, b) => a.name.localeCompare(b.name));

// A best guess from the browser's language (en-US -> US) to pre-select.
export const guessCountry = () => {
    try {
        const m = /-([A-Z]{2})$/i.exec(navigator.language || '');
        return m && CODES.includes(m[1].toUpperCase()) ? m[1].toUpperCase() : '';
    } catch { return ''; }
};
