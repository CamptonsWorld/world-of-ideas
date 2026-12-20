// A small, offline guess at what language a post is written in. Used to
// decide whether to offer "Translate" (no button on posts already in your
// language) and which language to translate from when the browser has no
// language detector of its own. It returns null when it can't tell, which is
// the honest answer for short or mixed text.
//
// Plain JavaScript with no imports, so Node tests can load it directly.

const SCRIPTS = [
    ['ar', /[\u0600-\u06FF\u0750-\u077F]/g],
    ['hi', /[\u0900-\u097F]/g],
    ['bn', /[\u0980-\u09FF]/g],
    ['ta', /[\u0B80-\u0BFF]/g],
    ['th', /[\u0E00-\u0E7F]/g],
    ['he', /[\u0590-\u05FF]/g],
    ['el', /[\u0370-\u03FF]/g],
    ['ru', /[\u0400-\u04FF]/g],
    ['ja', /[\u3040-\u30FF]/g],
    ['ko', /[\uAC00-\uD7AF\u1100-\u11FF]/g],
    ['zh', /[\u4E00-\u9FFF\u3400-\u4DBF]/g],
];

// Common little words, chosen to tell neighbouring languages apart.
const WORDS = {
    en: 'the and is are to of that it for with this we you be on have not our can will would should they what about from your there their been was were which when',
    es: 'el los las que y es por para con se del al lo como más pero nuestro puede sus este esta una muy también son hay ser todo cuando donde porque',
    fr: 'le les des et est une du pour dans pas ce qui sur avec nous vous sont plus au aux cette mais être fait ont leur comme tout aussi très peut',
    pt: 'o os as que em um uma é para com não do da dos das no na mais por ao como você isso são também muito pode ser está nossa nosso pelo pela',
    de: 'der die das und ist nicht ein eine zu mit den von für auf sich dem wir ich auch werden sind oder aber wie noch nur kann mehr wenn hat',
    it: 'il di che e la per un una non sono con del della gli le è anche ma questo più come nel alla dei essere fare molto',
    nl: 'de het een en van is dat niet op te voor met zijn ook maar wij je wordt naar bij dit om er nog als kan',
    sw: 'na ya wa kwa ni za katika kuwa hii cha vya watu sisi wao lakini pia kama hiyo yetu kwamba sana hili huu kila',
    id: 'yang dan di ini itu untuk dengan tidak ke dari ada kita kami akan juga bisa saya mereka atau karena pada sudah lebih harus',
};
const WORD_SETS = Object.fromEntries(Object.entries(WORDS).map(([code, list]) => [code, new Set(list.split(' '))]));

export function guessLanguage(input) {
    const text = String(input || '')
        .replace(/https?:\/\/\S+/g, ' ')          // links
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')    // Markdown images
        .replace(/[`*_#>[\]()~|-]/g, ' ');        // Markdown marks
    const letters = (text.match(/\p{L}/gu) || []).length;
    if (letters < 2) return null;

    // Writing systems used by one main language decide on their own.
    let best = null;
    let bestCount = 0;
    for (const [code, re] of SCRIPTS) {
        const n = (text.match(re) || []).length;
        if (n > bestCount) { best = code; bestCount = n; }
    }
    // Kana alongside Han characters means Japanese.
    if (best === 'zh' && (text.match(/[\u3040-\u30FF]/g) || []).length > 0) best = 'ja';
    if (best && bestCount / letters > 0.3) return best;

    // Latin script: count common words.
    const words = text.toLowerCase().match(/\p{L}+/gu) || [];
    if (words.length < 3) return null;
    const scores = Object.entries(WORD_SETS)
        .map(([code, set]) => [code, words.reduce((n, w) => n + (set.has(w) ? 1 : 0), 0)])
        .sort((a, b) => b[1] - a[1]);
    const [top, second] = scores;
    if (top[1] < 2 || top[1] / words.length < 0.12) return null;
    if (second[1] > 0 && top[1] < second[1] * 1.3) return null;
    return top[0];
}
