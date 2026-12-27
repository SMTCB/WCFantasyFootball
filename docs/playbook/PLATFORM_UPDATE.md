# Playbook: updating packages and tools

About once a month, and at once when a check reports a known hole in a package. The **weekly run** looks for those holes, also when nobody changes anything.

1. `npm outdated` shows what is behind, `npm audit --omit=dev` what is unsafe.
2. Small steps together (`npm update`), each big step (a new first number) in its own pull request. Read its list of changes first.
3. Run everything, not only what is near: `npm run ready`, `npm run test:components`, `npm run test:unit`, and the three groups of `npm run test:e2e:local`.
4. For a pull request with only `package-lock.json` no new test is needed. The existing ones are the proof.
5. Start the weekly run by hand on the branch (Actions, "Weekly full run") for React, Vite, Supabase, Tailwind or Playwright, because it also tests on an iPhone.

| What | Take care |
|---|---|
| Vite | It broke pages three times through the order of imports (the TDZ rule in [CLAUDE.md](../../CLAUDE.md)). Always `npm run build` and open the built app |
| Playwright | The browsers belong to the version. The weekly run is pinned to a system it supports |
| `supabase-js-live` | Only for tests. The live programs always load the newest Supabase library, so bring this one to the newest version every month |
| Supabase CLI | The version is pinned in `ci.yml` and `weekly.yml`: change both |
| Node | The version is in every workflow: change all |
| Capacitor | iOS and Android together, then `npm run native:sync`. See [MOBILE_DEVELOPMENT.md](../reference/MOBILE_DEVELOPMENT.md) |
| Anything for the browser | The oldest phone we support has iOS 15 |

Last Updated: 2026-12-27
