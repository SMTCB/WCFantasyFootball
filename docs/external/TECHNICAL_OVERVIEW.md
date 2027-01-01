# Clubhouse: technical overview

For anybody outside the team who wants to know how the app is built and run. What it does: [FUNCTIONAL_GUIDE.md](FUNCTIONAL_GUIDE.md).

## The system in one page

Clubhouse is a web app that talks directly to one managed backend. There are no servers of our own to look after.

```
Phone or computer (React app, served by Vercel)
        │  reads and writes with the person's own sign-in
        ▼
Supabase: PostgreSQL + access rules · sign-in · live updates · 26 server programs · timed jobs
        ▲                                                        │
        │ matches, results                                       │ standings and scores
Forza Football · OpenF1 · a tennis results feed              Groq (AI, the newspaper)
```

- **The app** runs in the browser and holds no secrets.
- **The database** decides who may see and change what. The app cannot go around it.
- **Server programs** do what a person must not do by themselves: count points, run a draft, save a transfer, fetch results.
- **Timed jobs** in the database start those programs, every few minutes on a match day.

## The app and the server

| Part | Built with |
|---|---|
| App | React 19, Vite 8, Tailwind CSS 4, React Router 7; about 46,000 lines |
| Hosting | Vercel. Two small programs there make what a chat such as WhatsApp shows of a bet link. The pictures of how a bet or a round ended are drawn on the phone itself; no server sees them |
| Backend | Supabase: PostgreSQL, Auth, Realtime, Edge Functions (Deno) |
| Phone apps | Capacitor 8 projects for iOS and Android, from the same code; not in the stores yet |
| Tests | Playwright, Vitest, Node's own test runner, GitHub Actions |

The code has four layers. Pages (`src/screens`) are made of parts (`src/components`). Hooks (`src/hooks`) read and save data. Rules and calculations (`src/lib`) work without a database, so they can be tested by themselves.

Rules that must never be broken are in the database or in a server program, not only on the screen. A transfer is one example: the program checks window, budget, positions and club limit, and the database saves all changes together or none.

## Data

The database has about 100 tables. The structure follows the way people use the app: a Clubhouse has members and competitions; a competition has members, teams or picks, and points.

**Where the sports data comes from**

| Data | Source | How often |
|---|---|---|
| Football matches and deadlines | Forza Football | Every 30 minutes |
| Football players, injuries | Forza Football | Every 6 hours |
| Goals, cards, minutes, statistics | Forza Football | Every 5 minutes during matches |
| Formula 1 results | OpenF1 | Every 30 minutes |
| Tennis draws and results | A tennis results feed | 3 times a day |

Points are counted every 2 minutes while matches are on. A football round is settled for good about three hours after its last kick-off, and settled totals are compared with a fresh count every day. If a feed fails once, the next run catches up.

Each season is a set of data of its own, so old tables stay as they were.

## Security and privacy

**Access.** People sign in with email and password, handled by Supabase Auth. Every table has access rules in the database (row level security) that are applied to each request. Messages, bets and Clubhouses are only for members. Coins, points and results are written only by the server.

**Secrets.** Keys of the server and of data providers are stored in the backend, never in the app. Everything travels over HTTPS.

**Fair play.** Lists, picks and answers stay private until their deadline has passed, and the database enforces that, not the screen.

**Personal data** is kept small:

| What | Why |
|---|---|
| Email address | Signing in |
| Name in the app | Shown to others |
| Teams, picks, bets, messages | The game itself |
| Error reports from the app | Finding faults |

A person can download everything stored about them and delete their account from the settings. A test refuses a new table with personal data that is not in that download. For the newspaper, the AI provider gets the names people use in the app, with their standings, scores, transfers, answers to league bets and the news a league admin posted. It does not get email addresses.

## Testing and releases

The app makes more than 300 written promises to its users, such as "The captain's points count twice". Each one is linked to at least one automated test.

| When | What runs |
|---|---|
| Every change | All tests on throwaway databases, then a small season played by two test people in a real browser on a preview of the site |
| Every release | The same small season on the live site, at computer and phone size |
| Every week | Everything again in the browser engine of an iPhone, and a check for known holes in the packages used |

A change goes online only after all checks pass, usually within minutes and without a break for users. Changes to the database and to server programs are separate, planned steps, each with an approval and a way back.

## Running it, and known limits

Timed jobs and server programs report their own failures. The app admin sees on top of the screen which ones need attention, and crashes in the app are recorded too. The database has a daily backup.

**Known limits today**

- There is one database. Previews use it too, with test accounts that stay in their own corner.
- Football depends on one data provider. If it stops, points stop until it is back.
- The size is that of a pilot: tens of people, not thousands. It has not been tested under heavy load.
- There has been no security review by an independent company.
- The phone apps are not finished, and there are no push messages.
- The text of the newspaper is written by AI and appears without a check by a person.

---

Last Updated: 2027-01-01
