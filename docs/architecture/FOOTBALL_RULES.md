# How the football game works

**The rules in force, with the place in the code that decides each one.** Written on 2026-12-27 from the running code and the live database. It replaces 13 design documents from 2026, now in [../archive/football-design-2026/](../archive/football-design-2026/).

The tests that prove these rules are in the [blueprint](BLUEPRINT.html). When a rule changes, change it here, in `docs/blueprint/blueprint.json` and in its test, in the same pull request.

---

## The round

| Moment | What happens | Where |
|---|---|---|
| Before the deadline | Buy, sell, set the eleven, captain and chips | |
| The deadline of the round | The market closes and chips are final | `matchday_deadlines`, filled by `sync-fixtures` |
| First match of the round starts | A copy of every team is kept | `squad_matchday_snapshots` |
| Each match starts | The starters of its two clubs are locked | `lock_lineups_for_fixture` |
| While matches are on | Match data every 5 minutes, points every 2 minutes | `ingest-match-events`, `calculate-scores` |
| Every match is over, and 3 h 5 min since the last kick-off | The round is settled for good | `roundReadyToFreeze` |
| 8 hours after the last kick-off | The market reopens: 2 hours for the match and 6 of waiting (`transfer_reopen_hours`) | `get_transfer_window_status` |

The 3 h 5 min is there because the data provider keeps correcting its numbers for three hours after kick-off.

---

## Points for a player

From the table `scoring_rules`, one set per tournament. If a tournament has none, or it cannot be read, the same values are in `STANDARD_POINTS` (`supabase/functions/calculate-scores/scoring-logic.js`). Change both together.

| | GK | DEF | MID | FWD |
|---|---|---|---|---|
| Goal | 8 | 6 | 5 | 4 |
| Penalty scored | 3 | 3 | 3 | 3 |
| Assist | 3 | 3 | 3 | 3 |
| Clean sheet | 4 | 4 | 1 | 0 |
| Each goal conceded after the first | -0.5 | -0.5 | 0 | 0 |
| Penalty saved | 5 | 0 | 0 | 0 |
| Save | 0.5 | 0 | 0 | 0 |
| Tackle won | 0.5 | 0.5 | 0.5 | 0.5 |
| Interception | 0.25 | 0.25 | 0.25 | 0.25 |
| Key pass | 0.25 | 0.25 | 0.25 | 0.25 |
| Big chance created | 0.5 | 0.5 | 0.5 | 0.5 |
| Shot on target | 0.5 | 0.5 | 0.25 | 0.25 |

For everyone: playing 1, playing 60 minutes or more 1 extra, yellow card -1, red card -3, own goal -2, penalty missed -2. In a penalty shoot-out: scored 1, missed -1, saved by the goalkeeper 0.5.

- A goal from a penalty counts as a penalty scored, not as a goal.
- A clean sheet needs 45 minutes for goalkeepers and defenders, 60 for midfielders.
- A red card replaces a yellow in the same match: -3 in total, never -4.
- There are no bonus points for the best players of a match.

---

## Points for a team

`team-total.js` adds up one team; `round.js` does it for all of them.

1. The eleven starters count, the bench does not.
2. Each player's points are rounded to a whole number, then the captain's are doubled (three times with Triple Captain).
3. The Joker's rounded points are added twice.
4. When the round is settled, a starter with 0 minutes is replaced by the first player on the bench who played and keeps the team valid. Bench order is the order of the `players` list.
5. If the captain is no longer in the eleven, the armband goes to the best starter with more than 0 points.
6. When the round is settled, paid transfers are taken off. A total can go below zero.

**Which team counts.** People change their team for the next round before this one is settled. So the total uses the copy kept when the round started, renewed at the moment the team moves on to the next round (migration 333).

**Settled is final.** `round_freeze_locks` lets only one call settle a round, and nothing recalculates it afterwards. `reconcile-scores` compares settled totals with a fresh count every day and reports differences. A copy of every settled round is in `round_backups`.

If a settled total is wrong, the old correction steps are in [the archived runbook](../archive/football-design-2026/MD1_CORRECTION_RUNBOOK.md). It changes live points: ask the owner first.

---

## The team

- 15 players: 2 goalkeepers, 5 defenders, 5 midfielders, 3 forwards. Budget 100 million.
- 11 start, with exactly one goalkeeper.
- **Smallest number per position.** The server accepts one defender, one midfielder and one forward (`set_lineup`, `isValidFormation`). The screen asks for what the league has in `leagues.min_formation`, which for leagues made since then is 3 defenders, 2 midfielders and 1 forward. The two do not agree: see FORMATION-1 in [BACKLOG.md](../../BACKLOG.md).
- A line-up change is free and is not a transfer.
- A bench player can come in until their own match starts.
- A starter can be taken out at any time. If their match has started, their points go with them and they cannot come back that round.
- Taking out the captain moves the armband to a starter who has not played yet.

---

## Transfers

Everything goes through the `process-transfer` function. The whole basket is saved or nothing is (`execute_transfers_atomic`). It asks the database everything it can at the same time; a new check belongs in one of those groups, not in a question of its own.

| Rule | Classic league | Draft league |
|---|---|---|
| Who can own a player | Anyone | One manager, more when a cup runs short of players ([POOL_RELAXATION_SYSTEM.md](POOL_RELAXATION_SYSTEM.md)) |
| Free signings per round | `transfers_per_round`: 6 in new leagues | No limit |
| Extra signings | `transfer_penalty`: 4 points each, or a list such as `[1, 2, 4]` | Free |

- Only signings count. Selling is always free of points.
- No limit applies before the first match of the competition, until a team has had 15 players for the first time, in a round marked `unlimited_transfers` in `club_cap_rules`, when the league has `free_transfers` on, or while the league admin has opened an unlimited window.
- Club limit: `club_cap_rules` for the round if there is a row, otherwise 3, then 4 with 8 clubs left, 5 with 4 left, and no limit with 2 left (`get_club_cap`).
- Not possible: a player without a price, from another tournament, from a club that is out of the cup, or whose match is on.
- A team that has never been complete may keep signing after the deadline.

**Between rounds in a draft league** the market waits for the wishlist draft. Before it, only trades are possible; while it runs, nothing is; after it, the market is open until one hour before the first match. The league admin chooses manual, automatic or off per round. How the draft shares players out: [DRAFT_MECHANICS_FOR_DUMMIES.md](DRAFT_MECHANICS_FOR_DUMMIES.md).

---

## Chips

Each once per tournament, and only changed before the deadline. The league admin can switch each one off (`chips_disabled`).

| Chip | Effect | Stored in |
|---|---|---|
| Triple Captain | The captain counts three times | `chips_used` |
| Max Cap | The best starter with more than 0 points counts twice, whoever the captain is | `chips_used` |
| Joker | A player I do not own counts twice, also when negative | `daily_jokers` |

Triple Captain and Max Cap cannot be used in the same round. `squads.is_triple_captain` and `squads.joker_player_id` are only for the screens; the points never read them.

---

## Trades and auctions

Draft leagues only.

- **Trade**: one player for one player in the same position, with money or points added by the one who offers. It needs an open market, or the wait before the wishlist draft (`accept_trade_proposal`). The new player takes over the place on the pitch and the armband.
- **Auction**: anyone else in the league can bid until the deadline, at least the smallest step above the last bid. A bid does not reserve money. The winner confirms while the market is open, with a free place and enough money (`confirm_auction_win`). If a whole open market goes by without that, the auction ends and the seller keeps the player (`process_auction_deadlines`, every 5 minutes).

---

## Related

- [DRAFT_SYSTEM_DESIGN.md](DRAFT_SYSTEM_DESIGN.md), [H2H_COMPETITION_DESIGN.md](H2H_COMPETITION_DESIGN.md), [POOL_RELAXATION_SYSTEM.md](POOL_RELAXATION_SYSTEM.md)
- [../deployment/DATA_PIPELINE_RUNBOOK.md](../deployment/DATA_PIPELINE_RUNBOOK.md): where the match data comes from
- [COMPETITION_MODEL.md](COMPETITION_MODEL.md): Formula 1 and tennis

Last Updated: 2026-12-27
