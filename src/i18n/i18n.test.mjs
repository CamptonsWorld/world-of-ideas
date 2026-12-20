// npm run test:i18n
// Checks every interface language has every string (with the same
// {placeholders}), the offline language guesser, and Markdown-safe translation.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LANGUAGES, matchLanguage } from './languages.js';
import { guessLanguage } from './detect.js';
import { translateMarkdown, googleTranslateUrl } from './translate.js';

const here = dirname(fileURLToPath(import.meta.url));
let passed = 0;
const test = async (name, fn) => {
    try { await fn(); passed += 1; console.log(`  ok  ${name}`); } catch (err) { console.error(`  FAIL ${name}\n${err.stack}`); process.exitCode = 1; }
};
const load = async (code) => (await import(pathToFileURL(join(here, 'messages', `${code}.js`)).href)).default;
const holes = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

const en = await load('en');

await test('every language in the list has a messages file, and no stray files', () => {
    const files = readdirSync(join(here, 'messages')).filter((f) => f.endsWith('.js')).map((f) => f.replace(/\.js$/, '')).sort();
    assert.deepEqual(files, LANGUAGES.map((l) => l.code).sort());
});

for (const { code } of LANGUAGES.filter((l) => l.code !== 'en')) {
    await test(`${code}: same keys as English, same placeholders, nothing blank`, async () => {
        const dict = await load(code);
        assert.deepEqual(Object.keys(dict).sort(), Object.keys(en).sort(), 'keys differ from en.js');
        for (const [key, value] of Object.entries(dict)) {
            assert.ok(String(value).trim(), `${key} is blank`);
            assert.equal(holes(value), holes(en[key]), `${key} placeholders differ`);
        }
    });
}

await test('browser languages pick the closest interface language', () => {
    assert.equal(matchLanguage(['pt-BR', 'en-US']), 'pt');
    assert.equal(matchLanguage(['ja-JP', 'zh-CN']), 'zh');
    assert.equal(matchLanguage(['ja-JP']), 'en');
    assert.equal(matchLanguage([]), 'en');
});

await test('guesses the language of ordinary posts', () => {
    const cases = {
        en: 'We should turn the empty lots in our town into community gardens that anyone can use.',
        es: 'Deberíamos convertir los solares vacíos de la ciudad en huertos para que todos los vecinos puedan cultivar.',
        fr: 'Nous voulons transformer les terrains vides de la ville en jardins partagés pour tous les habitants.',
        pt: 'Queremos transformar os terrenos vazios da cidade em hortas para que todos os vizinhos possam plantar.',
        de: 'Wir wollen die leeren Grundstücke in der Stadt in Gemeinschaftsgärten verwandeln, die allen offen sind.',
        sw: 'Tunataka kubadilisha viwanja vitupu vya mji kuwa bustani za jamii kwa ajili ya watu wote.',
        id: 'Kami ingin mengubah lahan kosong di kota menjadi kebun bersama yang bisa dipakai oleh semua warga.',
        ar: 'نريد تحويل الأراضي الفارغة في المدينة إلى حدائق مجتمعية يستخدمها الجميع.',
        hi: 'हम शहर की खाली ज़मीनों को सामुदायिक बगीचों में बदलना चाहते हैं।',
        zh: '我们想把城市里的空地变成大家都能使用的社区花园。',
        ja: '町の空き地をみんなが使えるコミュニティガーデンにしたいです。',
        ru: 'Мы хотим превратить пустыри в городе в общественные сады для всех.',
    };
    for (const [code, text] of Object.entries(cases)) assert.equal(guessLanguage(text), code, `${code}: ${text}`);
});

await test("says it can't tell for very short or empty text", () => {
    assert.equal(guessLanguage(''), null);
    assert.equal(guessLanguage('👍'), null);
    assert.equal(guessLanguage('Great idea!'), null);
    assert.equal(guessLanguage('https://example.com/a-long-link'), null);
});

await test('Markdown keeps its shape; only words go to the translator', async () => {
    const md = '# Title here\n\n- first point\n1. step one\n> a quote\n\n![photo](https://x.test/p.webp)\n```\ncode stays\n```\n42';
    const out = await translateMarkdown(md, async (s) => s.toUpperCase());
    assert.equal(out, '# TITLE HERE\n\n- FIRST POINT\n1. STEP ONE\n> A QUOTE\n\n![photo](https://x.test/p.webp)\n```\ncode stays\n```\n42');
});

await test('Google fallback link uses Google language codes and stays short', () => {
    const url = new URL(googleTranslateUrl('hola '.repeat(2000), 'zh'));
    assert.equal(url.hostname, 'translate.google.com');
    assert.equal(url.searchParams.get('tl'), 'zh-CN');
    assert.equal(url.searchParams.get('sl'), 'auto');
    assert.ok(url.searchParams.get('text').length <= 4000);
});

console.log(process.exitCode ? 'i18n tests failed' : `i18n tests passed (${passed})`);
