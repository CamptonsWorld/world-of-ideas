# Contributing to World of Ideas

Thanks for wanting to help. World of Ideas is about turning ideas into done work, and that goes for the code too.

## Ways to help

- **Report a bug**: open an issue with what you did, what you expected, what happened, and your browser and device. A screenshot helps.
- **Suggest a feature**: open an issue saying what problem it solves and for whom. You can also post it as an idea on the site.
- **Fix something**: look for issues labelled `good first issue` or `help wanted`, or open an issue first for anything bigger than a small fix so we can agree on the approach.
- **Improve the words**: the Field Guide, the FAQ and the legal pages are plain text in `src/data/`. Clearer is always welcome.

## Making a change

1. Fork the repository and create a branch from `main`.
2. Set it up as described in the [README](README.md) and [docs/DEVELOPING.md](docs/DEVELOPING.md).
3. Make your change. Keep each pull request to one thing.
4. Check it:
   ```bash
   npm run build
   npm run test:db   # plus test:<area> for what you touched
   ```
5. Look at it in the browser at phone and desktop width, light and dark.
6. Open a pull request. Say what changed and why, and add screenshots for anything visible.

## House rules for the code

- **Database rules live in the database.** Every new table has row-level security. Changes go in a new migration file; never edit one that has already run. Add a test.
- **Points and Trust can't be bought** and only come from work someone else confirmed. Don't add a shortcut around that.
- **No money between members passes through the site.** Coins have no cash value.
- **Machines flag, people decide.** Automatic checks may flag or hold content for a moderator; they never remove it or strike anyone on their own.
- **Treat member text as untrusted.** No `innerHTML` with member content; check links with `src/utils/safeUrl.js`.
- **Plain, friendly words** in the interface. Buttons say what they do.
- Use the components in `src/redesign/ui.jsx` and the design tokens in `src/redesign/ds.css`.

## Licensing of contributions

The code is licensed under the [AGPL-3.0](LICENSE). By sending a pull request you agree that your contribution is licensed under the same terms.

## Be kind

Follow the same Community Rules as the site: be respectful, argue with ideas rather than people, and assume good faith. Maintainers may close issues or pull requests, or block people, who don't.
