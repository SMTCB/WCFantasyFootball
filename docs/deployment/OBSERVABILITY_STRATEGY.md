# Knowing when something breaks

## Who tells whom

| What breaks | Where it is written | How you hear about it |
|---|---|---|
| A server program | `edge_function_errors`, through `_shared/log.ts` | A message on top of every screen, for the app admin only (`get_admin_alerts`) |
| A timed job that keeps failing | `check-cron-health` looks every hour | The same message |
| The app on someone's phone or computer | `client_errors`, through `report_client_error`. Also Sentry, when `VITE_SENTRY_DSN` is set | Look it up, or an e-mail from Sentry |
| Settled points that no longer match a fresh count | `reconcile-scores`, once a day | `edge_function_errors` |
| A feature after a release | The live battery plays a small season on the live site | A red check on the release in GitHub |
| A test that only sometimes fails | The weekly full run, on Monday | An issue in GitHub |

E-mail for server errors is not set up yet (SENTRY-SRV-1 in [BACKLOG.md](../../BACKLOG.md)).

## Looking something up

```sql
-- What went wrong on the server today
SELECT created_at, function, severity, message, context
FROM edge_function_errors WHERE created_at > now() - interval '24 hours'
ORDER BY created_at DESC LIMIT 100;

-- What went wrong in people's browsers
SELECT created_at, url, message
FROM client_errors WHERE created_at > now() - interval '24 hours'
ORDER BY created_at DESC LIMIT 100;
```

The app's own errors are kept since 28 December 2026; before that the report was never sent, so an empty list from earlier says nothing.

Three things that look worse than they are:

- "Rescore of settled round blocked" is the lock doing its work.
- A single timeout on a statistics read: the small live server pauses now and then (PERF-STATS-1).
- A job without an error can still have done nothing: see [DATA_PIPELINE_RUNBOOK.md](DATA_PIPELINE_RUNBOOK.md).

## In new code

- In a server program, call `logError(name, 'warning' | 'error' | 'critical', message, context)` where a person would otherwise lose something without knowing. Never put a key, an e-mail address or a password in the context.
- In the app, show the person what failed. Errors nobody catches are reported by themselves. The address is sent without what follows the `?`.
- Load a part of the app with a file of its own through `lazyPage` (`src/lib/lazyPage.js`), not React's `lazy`: it survives a dropped connection and a new release.

Last Updated: 2026-12-28
