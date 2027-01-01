# How code is written here

Written from what the code does today. The checks in `eslint.config.js` and in the pull request decide; this page explains them.

## Where code goes

| Folder | What belongs there | Example |
|---|---|---|
| `src/screens/` | One page: puts the parts together, little else | `MarketScreen.jsx` |
| `src/components/<feature>/` | A part of a page | `components/market/` |
| `src/hooks/` | Reading, saving and live updates of data | `useMarket.js` |
| `src/lib/` | Rules and calculations: no database, no screen, so easy to test | `marketRules.js` |
| `api/`, `middleware.js` | What Vercel does before the app opens: the maintenance page, and what a chat shows of a bet link. They only read what a person without an account may read | `bet-picture.js` |
| `supabase/functions/<name>/` | A server program. `index` answers the request, rules in a file next to it | `calculate-scores/` |
| `supabase/functions/_shared/` | Used by several server programs | `auth.ts` |

- **Aim for files under about 300 lines.** When a screen grows, take out the rules first, then the data, then the parts you see. Write the tests before moving anything.
- Components are `PascalCase.jsx`; hooks `useSomething.js`; rules `camelCase.js`.
- A new file or test must belong to a feature in `docs/blueprint/blueprint.json`, or the `Blueprint` check fails.
- Do not import the same module both in a screen and in something that screen imports without reading the TDZ rule in [CLAUDE.md](../../CLAUDE.md).

## Data

- **"Saved" means the server said yes.** Show the new state after the answer, or put the old one back when it is refused.
- **A failed read is not an empty list.** Look at `error`, say that it could not be loaded and offer to try again.
- Rules that matter are checked on the server. The screen repeats them only to explain.
- Live updates: a channel name needs a random part per use (see [CLAUDE.md](../../CLAUDE.md)). Prefer `useLiveUpdates`.
- Dates are stored in UTC and shown in the person's own time zone.

## Look

| Need | Use |
|---|---|
| Colours, text sizes, layers | The variables at the top of `src/index.css`, never raw values |
| Text on the dark top bar and pitch | `--on-pitch…` |
| "Are you sure?" | `useConfirmDialog`, never `window.confirm` |
| Loading | `<LoadingRows />` or `<Skeleton>` |
| Status icons | `src/components/UiIcons.jsx`; emoji only for sports and chat |
| A small button | Add the class `hit-44`, so a finger can hit it |
| Something you can tap that is not a button | `role="button"`, `tabIndex={0}` and Enter and Space, or better: a button |
| Something that must stay on the screen (a layer over the page, a floating button) | `createPortal(…, document.body)`. Inside a page `position: fixed` follows the page, because the page slides in |
| Messages | Toasts: `role=status`, errors `role=alert` |
| The name of the app | `PLATFORM_NAME` in `src/lib/brand.js` |

Everything has to work on a screen 375 pixels wide and on iOS 15.

## Database

- Tables and columns in `snake_case`. Rounds are named `<tournament>-r<number>`, such as `1593-r4`.
- A change is a new numbered file in `supabase/migrations/`; an applied one is never edited. Add it to the list in `scripts/e2e-local.mjs`, so the tests use it, and to [MIGRATION_LOG.md](../architecture/MIGRATION_LOG.md) when it is live.
- Every table has access rules (row level security). A function that skips them (`SECURITY DEFINER`) checks who is calling with `auth.uid()` itself.
- Functions that only the server uses are closed to people: `REVOKE EXECUTE … FROM PUBLIC, anon, authenticated`.

## Tests

- A bug first gets a test that fails, then the fix.
- A new test has to fail when the feature is broken: break it once on purpose.
- Test names are sentences about what a person can count on. The blueprint links promises to them.
- No `if (visible)`, no `.catch(() => {})` around a check, no fixed waiting times.

## Comments, commits and pull requests

- Comments say why, not what. Names say what.
- Commits: `feat:`, `fix:`, `refactor:`, `test:`, `docs:` or `chore:` and one sentence.
- One subject per pull request. Code, test, blueprint and backlog move together.

Last Updated: 2027-01-01
