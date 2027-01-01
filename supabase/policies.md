# Who may read and change what in the database

Every table has access rules (row level security), and the app cannot go around them. This page says how they are meant. The rules themselves are in `supabase/schema.sql` and the newer files in `supabase/migrations/`. Checked on the live database on 2027-01-01: no table is without them.

## The principles

| Data | Who reads it | Who changes it |
|---|---|---|
| Players, matches, deadlines, calendars, rules of the game | Everybody | Only the server |
| Points and scores of rounds | Everybody | Only the server |
| Standings and trophies | The league or the Clubhouse | Only the server |
| A team, lists, picks | The owner; others once the deadline has passed | The owner, through a database function or server program that checks the rules |
| A league and its settings | Its members and its Clubhouse | The league admin |
| A Clubhouse, its Room, its newspaper and its bets | Its members | Its members, each their own part |
| Coins | The owner | Only database functions |
| Notices | The person they are for | The server; the person can mark them as read |
| Crash reports | The app admin | Anybody may send one |

## Bets between friends

- Nobody writes in the tables `p2p_…`. Everything goes through functions that check who is asking: `put_p2p_bet`, `answer_p2p_bet`, `change_p2p_bet`, `put_round_p2p_bet` and so on.
- What others answered stays closed until the bet closes. Who is in it is always visible to the Clubhouse.
- A result is only given by who made the bet, agreed or disputed by who is in it, and decided by a Clubhouse owner who is not in it. A bet on a round is settled by the app alone.
- `p2p_bet_circles` says which Clubhouses make bets in one tap. Members can read it; nobody can change it. A new Clubhouse is added by itself (`trg_p2p_one_tap`).

## A new table or function

1. The table gets its access rules in the same migration.
2. A function that skips the rules (`SECURITY DEFINER`) checks who is calling with `auth.uid()` itself, never with a person's number from the outside.
3. A function for the server only is closed to people: `REVOKE EXECUTE … FROM PUBLIC, anon, authenticated`.
4. Personal data also goes in "Download my data" and "Delete my account". A test refuses a table that is not in them.
5. Live updates: add the table to the publication `supabase_realtime`. People only get the rows they may read.

More: [CONVENTIONS.md](../docs/reference/CONVENTIONS.md), [SERVER.md](../docs/playbook/SERVER.md).

Last Updated: 2027-01-01
