# Languages and accessibility

How World of Ideas works for people in other languages, and for people who
use a keyboard, a screen reader, large text or less motion.

## Interface languages

Ten languages: English, Español, Français, Português, Deutsch, العربية
(right to left), हिन्दी, 中文（简体）, Kiswahili and Bahasa Indonesia.

- The first visit uses the browser's language list; after that, the choice in
  **Language and accessibility** (the 文A button in the top bar, or the
  sidebar) is kept on the device (`woi_lang`). `?lang=es` on any link sets it too.
- `<html lang>` and `dir` follow the choice, so Arabic lays out right to left.
- Translated so far: the app shell (menus, top bar, tab bar, Create and
  Notifications panels), the home page header and feed tabs, loading and error
  screens, this settings panel, the Translate button and comment vote buttons.
  Other pages are still English; browsers can translate the rest of a page.
- Times ("3 h ago") and big numbers ("1,2 mil") use the chosen language
  through `Intl`, everywhere `timeAgo` and `compact` from `src/redesign/ui.jsx` are used.

Code: `src/i18n/`.

```jsx
import { useT } from '../i18n/index.jsx';
const t = useT();
t('nav.home');                                  // "Inicio"
t('shell.notificationsUnread', { count: 3 });   // placeholders
t('nav.commons', null, 'Commons');              // English fallback for a new key
```

To translate another screen: add its keys to `src/i18n/messages/en.js`, then
the same keys to every other file in that folder, and run `npm run test:i18n`
(it fails if any language is missing a key or a `{placeholder}`).

To add a language: copy `messages/en.js` to `messages/<code>.js`, translate
the values, add a row to `src/i18n/languages.js`, run `npm run test:i18n`.
Non-English files load only when someone picks that language.

The translations were written by Claude, not by native speakers. Have a native
speaker read each language before a big launch in that region.

## Translating posts

A **Translate** link sits under idea text, comments, guides, club forum
posts and replies, club chat and direct messages. It only shows when the text
looks like it is in another language than the reader's (`src/i18n/detect.js`,
an offline guess; the browser's own detector refines it where there is one).

- **On the device** where the browser has a built-in translator (desktop
  Chrome 138 and later; other browsers as they add it): the translation appears under the original,
  labelled "Translated from Spanish · on your device", with Hide translation.
  Nothing is sent anywhere and it costs nothing.
- **Everywhere else** the link opens the text in Google Translate in a new
  tab. Nothing is sent until the person clicks.
- Posts are never translated automatically and the original always stays.

A server-side translator (for Safari, Firefox and phones, inline) would need a
paid API and is left for the money wave.

## Accessibility

- **Skip to main content** is the first thing the Tab key reaches.
- Changing page sets the browser tab title, tells screen readers which page
  opened, and moves focus to the start of the new page.
- Panels (Create, Notifications, Language and accessibility) are real dialogs:
  focus moves in, Tab stays inside, Escape closes, focus goes back to the button.
- Tab lists move with the arrow keys; list rows open with Enter or Space; the
  home "start an idea" box and comment vote arrows work from the keyboard and
  have names for screen readers.
- Colour contrast: muted text (`--ink-3`), green and gold chips, view counts
  and the chosen feed tab now meet WCAG AA.
- User-written text uses `dir="auto"`, so Arabic posts read right to left in
  an English page and English posts read left to right in Arabic.
- **Language and accessibility** settings (kept on the device, `woi_a11y`):
  text size (Default, Large, Larger), Reduce motion (also on automatically when
  the device asks for less motion: no spinning globes, no sliding bars, no
  rotating prompts) and Stronger contrast (darker text, clearer borders,
  underlined links, thicker focus rings). They live as `data-text-size`,
  `data-motion` and `data-contrast` on `<html>`; styles in `src/a11y/a11y.css`.

Checked with axe-core (WCAG 2.1 AA rules) on Home, Clubs, People, Field Guide,
Leaderboard, Library, Needs you, Missions, Opportunities and the panels, on
desktop and phone widths, in English, Spanish and Arabic.
