# Code Map

**What each screen is made of, what data it touches, and which tests open it.** Generated from the source by `npm run map`; do not edit by hand.

How to use it: to change a screen, start at its entry in section 2. To change a table or database function, look it up in section 3 or 4 to see every screen that could be affected.

"Tests" lists the browser tests that open the screen's address. They all run with login switched off, as the demo user, so a listed test does **not** mean the screen was checked as a signed-in person. For that, see [Testing on the live site](../testing/TESTING_STRATEGY.md#testing-on-the-live-site).

Limits: it reads text, so names built at run time and data loaded by the shared frame around every screen (menus, clubhouse switcher) are not listed.

---

## 1. Screens at a glance

| Screen | Address | Parts | Tests |
|---|---|---|---|
| [AuthScreen](#authscreen) | `/auth` | 8 | auth-screen |
| [BetInviteScreen](#betinvitescreen) | `/bet/:betId` | 8 | **none** |
| [DesignKitScreen](#designkitscreen) | `/dev/kit` | 29 | **none** |
| [LeagueScreen](#leaguescreen) | `/league`, `/league/:leagueId` | 207 | autofill-draft-classic, bet-lifecycle, draft-allocation-e2e, platform, platform-trading |
| [DraftScreen](#draftscreen) | `/league/:leagueId/draft` | 26 | draft-allocation-e2e, draft-list, draft-mode-complete, platform |
| [DraftRecoveryScreen](#draftrecoveryscreen) | `/league/:leagueId/draft/recover` | 11 | **none** |
| [WishlistDraftScreen](#wishlistdraftscreen) | `/league/:leagueId/wishlist` | 37 | platform |
| [RecapScreen](#recapscreen) | `/recap` | 16 | platform, platform-digest |
| [BracketScreen](#bracketscreen) | `/predictions` | 3 | **none** |
| [SettingsScreen](#settingsscreen) | `/settings` | 10 | platform, settings-screen |
| [WalletScreen](#walletscreen) | `/wallet` | 7 | platform, wallet-screen |
| [BetsScreen](#betsscreen) | `/bets` | 56 | platform |
| [MyBetsScreen](#mybetsscreen) | `/my-bets` | 14 | platform |
| [PaddockLobbyScreen](#paddocklobbyscreen) | `/f1` | 24 | f1-screens, platform |
| [F1HomeScreen](#f1homescreen) | `/f1/:paddockId` | 30 | f1-screens, platform |
| [F1SeasonBetsScreen](#f1seasonbetsscreen) | `/f1/:paddockId/season` | 13 | f1-screens |
| [F1StandingsScreen](#f1standingsscreen) | `/f1/:paddockId/standings` | 12 | f1-screens |
| [F1ReportScreen](#f1reportscreen) | `/f1/:paddockId/report` | 13 | f1-screens |
| [F1AdminScreen](#f1adminscreen) | `/f1/:paddockId/admin` | 13 | f1-screens |
| [TennisHomeScreen](#tennishomescreen) | `/tennis` | 29 | platform, tennis-screens |
| [PlayerBoxScreen](#playerboxscreen) | `/tennis/box` | 20 | platform, tennis-screens |
| [TennisTournamentScreen](#tennistournamentscreen) | `/tennis/tournament/:id` | 9 | tennis-screens |
| [TennisLeaderboardScreen](#tennisleaderboardscreen) | `/tennis/leaderboard` | 12 | platform, tennis-screens |
| [TennisAtpFinalsScreen](#tennisatpfinalsscreen) | `/tennis/finals` | 10 | platform, tennis-screens |
| [TennisAdminScreen](#tennisadminscreen) | `/tennis/admin` | 11 | tennis-screens |
| [ClubhouseScreen](#clubhousescreen) | `/clubhouse`, `/clubhouse/:circleId` | 96 | platform, platform-clubhouse, platform-digest |
| [HomeDashboardScreen](#homedashboardscreen) | `/home` | 37 | platform, platform-clubhouse |
| [TrophyCabinetScreen](#trophycabinetscreen) | `/trophy` | 8 | platform, trophy-cabinet-screen |

"Parts" is how many other files the screen pulls in.

---

## 2. Screen by screen

### AuthScreen

[src/screens/AuthScreen.jsx](../../src/screens/AuthScreen.jsx)

- **Hooks:** `useAuth`
- **Tables:** none
- **Database functions:** none
- **Edge Functions:** none

### BetInviteScreen

[src/screens/BetInviteScreen.jsx](../../src/screens/BetInviteScreen.jsx)

- **Hooks:** `useAuth`
- **Tables:** `product_events`
- **Database functions:** `accept_bet_invite`, `answer_p2p_bet`, `get_bet_invite_preview`, `join_p2p_bet`
- **Edge Functions:** none

### DesignKitScreen

[src/screens/DesignKitScreen.jsx](../../src/screens/DesignKitScreen.jsx)

- **Hooks:** `useClubLogos`, `useToast`
- **Tables:** `club_logos`
- **Database functions:** none
- **Edge Functions:** none

### LeagueScreen

[src/screens/LeagueScreen.jsx](../../src/screens/LeagueScreen.jsx)

- **Hooks:** `useAuctions`, `useAuth`, `useAutoFill`, `useAutoSave`, `useAvailabilityFlag`, `useBetChoices`, `useBetSubmit`, `useBets`, `useBettingLeaderboard`, `useChips`, `useClubLogos`, `useCommissioner`, `useConfirmDialog`, `useEliminatedClubs`, `useLeague`, `useLeagueConfig`, `useLeagueMatchweek`, `useLeagueOwnership`, `useLeagueStats`, `useLeagueTransfers`, `useLineup`, `useLiveUpdates`, `useLoaded`, `useMarket`, `useMarketFilters`, `useMyLeagues`, `useMySquad`, `useMyTransfers`, `useNotifications`, `useOnboarding`, `usePlayerCards`, `usePlayerFullStats`, `usePlayerScoreDetail`, `usePlayerStats`, `usePullToRefresh`, `useRelaxationState`, `useRoomPulse`, `useRoundReport`, `useShowArchived`, `useToast`, `useTradeBuilder`, `useTradeProposals`, `useTransfer`, `useTransferWindow`, `useViewport`, `useWishlistDraft`
- **Tables:** `auction_listings`, `bet_instances`, `bet_submissions`, `bet_templates`, `circle_leagues`, `circle_members`, `club_cap_rules`, `club_logos`, `clubhouse_channels`, `clubhouse_messages`, `cup_active_clubs`, `daily_jokers`, `draft_allocations`, `draft_submissions`, `fantasy_points`, `fixtures`, `gazette_entries`, `h2h_records`, `h2h_schedule`, `league_config`, `league_members`, `league_notifications`, `leagues`, `matchday_deadlines`, `player_availability_flags`, `player_match_stats`, `player_status`, `players`, `product_events`, `squads`, `tournaments`, `trade_listings`, `trade_proposals`, `transfer_windows`, `users`, `wishlist_draft_submissions`
- **Database functions:** `accept_trade_proposal`, `activate_chip`, `bet_pick_counts`, `calculate_relaxation_state`, `cancel_trade_proposal`, `clear_joker`, `confirm_auction_win`, `create_league`, `generate_h2h_schedule`, `get_club_cap`, `get_h2h_standings`, `get_league_market_events`, `get_live_league_table`, `get_my_chips`, `get_p2p_config`, `get_transfer_window_status`, `get_unread_notification_count`, `get_wishlist_draft_status`, `get_wishlist_next_draft`, `join_league_by_code`, `mark_all_notifications_read`, `mark_notification_read`, `place_bid`, `reject_trade_proposal`, `reopen_wishlist_draft`, `resolve_bet`, `sell_now`, `set_captain`, `set_joker`, `set_lineup`, `set_wishlist_draft_mode`, `set_wishlist_next_draft`, `submit_bet`, `submit_trade_proposal`, `submit_wishlist_draft`, `update_p2p_config`, `void_bet`, `who_sent_draft_lists`
- **Edge Functions:** `generate-frontpage-edition`, `process-transfer`, `run-wishlist-draft`

### DraftScreen

[src/screens/DraftScreen.jsx](../../src/screens/DraftScreen.jsx)

- **Hooks:** `useAuth`, `useAutoSave`, `useDraftList`, `useLeagueConfig`, `useLiveUpdates`, `usePoolFilter`, `useRelaxationState`
- **Tables:** `draft_allocations`, `draft_submissions`, `league_config`, `leagues`
- **Database functions:** `calculate_relaxation_state`, `get_cup_available_players`
- **Edge Functions:** none

### DraftRecoveryScreen

[src/screens/DraftRecoveryScreen.jsx](../../src/screens/DraftRecoveryScreen.jsx)

- **Hooks:** `useAuth`, `useLeagueConfig`, `useLiveUpdates`, `useRelaxationState`
- **Tables:** `draft_allocations`, `league_config`, `leagues`
- **Database functions:** `calculate_relaxation_state`, `claim_draft_player`, `get_cup_available_players`
- **Edge Functions:** none

### WishlistDraftScreen

[src/screens/WishlistDraftScreen.jsx](../../src/screens/WishlistDraftScreen.jsx)

- **Hooks:** `useAuth`, `useAutoSave`, `useClubLogos`, `useLeagueConfig`, `useLeagueOwnership`, `usePlayerFullStats`, `usePlayerScoreDetail`, `usePlayerStats`, `usePoolFilter`, `useWishlistDraft`
- **Tables:** `club_logos`, `fixtures`, `leagues`, `player_match_stats`, `player_status`, `players`, `squads`, `users`, `wishlist_draft_submissions`
- **Database functions:** `get_wishlist_draft_status`, `submit_wishlist_draft`
- **Edge Functions:** none

### RecapScreen

[src/screens/RecapScreen.jsx](../../src/screens/RecapScreen.jsx)

- **Hooks:** `useAuth`, `useDigest`
- **Tables:** `fantasy_points`, `fixtures`, `gazette_entries`, `league_members`, `matchday_deadlines`, `player_match_stats`, `players`, `squads`, `transfers`
- **Database functions:** none
- **Edge Functions:** none

### BracketScreen

[src/screens/BracketScreen.jsx](../../src/screens/BracketScreen.jsx)

- **Hooks:** none
- **Tables:** `fixtures`
- **Database functions:** none
- **Edge Functions:** none

### SettingsScreen

[src/screens/SettingsScreen.jsx](../../src/screens/SettingsScreen.jsx)

- **Hooks:** `useAuth`, `useOnboarding`, `useToast`
- **Tables:** `product_events`, `users`
- **Database functions:** `export_user_data`
- **Edge Functions:** none

### WalletScreen

[src/screens/WalletScreen.jsx](../../src/screens/WalletScreen.jsx)

- **Hooks:** `useAuth`, `useLiveUpdates`, `useWallet`
- **Tables:** none
- **Database functions:** `get_coin_economy_stats`, `get_my_wallet`
- **Edge Functions:** none

### BetsScreen

[src/screens/BetsScreen.jsx](../../src/screens/BetsScreen.jsx)

- **Hooks:** `useAllBets`, `useAuth`, `useBetActions`, `useBetRounds`, `useBetsScreen`, `useChallengeLiveTotals`, `useChallenges`, `useClubhousePeople`, `useGroupBets`, `useLiveUpdates`, `useNextKickOff`, `useOneTap`, `useP2PStreak`, `useRoundPoints`, `useToast`, `useViewport`, `useWallet`
- **Tables:** `circle_members`, `clubhouse_channels`, `clubhouse_messages`, `fixtures`, `leagues`, `matchday_deadlines`, `p2p_bet_circles`, `p2p_bet_participants`, `p2p_bet_targets`, `product_events`, `users`
- **Database functions:** `accept_p2p_challenge`, `answer_p2p_bet`, `arbitrate_bet_outcome`, `arbitrate_freeform_result`, `cancel_p2p_bet`, `cancel_p2p_challenge`, `change_p2p_bet`, `claim_p2p_challenge`, `close_p2p_bet`, `confirm_freeform_result`, `confirm_p2p_bet`, `create_p2p_bet`, `create_p2p_challenge`, `declare_bet_outcome`, `declare_freeform_result`, `decline_p2p_bet`, `decline_p2p_challenge`, `dispute_bet_outcome`, `dispute_freeform_result`, `get_clubhouse_bets`, `get_clubhouse_competitions`, `get_live_league_table`, `get_my_challenges`, `get_my_p2p_streak`, `get_my_wallet`, `get_open_challenges`, `get_p2p_rounds`, `join_p2p_bet`, `p2p_bet_people`, `put_p2p_bet`, `put_round_p2p_bet`, `submit_bet_answer`
- **Edge Functions:** none

### MyBetsScreen

[src/screens/MyBetsScreen.jsx](../../src/screens/MyBetsScreen.jsx)

- **Hooks:** `useAuth`, `useLiveUpdates`, `useMyBets`
- **Tables:** none
- **Database functions:** `get_my_p2p_bets`
- **Edge Functions:** none

### PaddockLobbyScreen

[src/screens/f1/PaddockLobbyScreen.jsx](../../src/screens/f1/PaddockLobbyScreen.jsx)

- **Hooks:** `useAuth`, `useCompetitionArchive`, `useConfirmDialog`, `usePaddock`, `useSeason`, `useShowArchived`
- **Tables:** `circle_paddocks`, `f1_bets_race`, `f1_races`
- **Database functions:** `create_paddock`, `current_season`, `get_my_circles`, `get_my_paddocks`, `get_paddock_leaderboard`, `join_paddock_by_code`, `set_competition_archived`
- **Edge Functions:** none

### F1HomeScreen

[src/screens/f1/F1HomeScreen.jsx](../../src/screens/f1/F1HomeScreen.jsx)

- **Hooks:** `useAuth`, `useCompetitionArchive`, `useConfirmDialog`, `useIsAppAdmin`, `usePaddock`, `useSeason`, `useShowArchived`
- **Tables:** `circle_paddocks`, `f1_bets_race`, `f1_races`, `f1_scores`, `users`
- **Database functions:** `create_paddock`, `current_season`, `get_clubhouse_competitions`, `get_my_paddocks`, `get_paddock_leaderboard`, `join_clubhouse_group`, `join_league_by_code`, `join_paddock_by_code`, `set_competition_archived`
- **Edge Functions:** none

### F1SeasonBetsScreen

[src/screens/f1/F1SeasonBetsScreen.jsx](../../src/screens/f1/F1SeasonBetsScreen.jsx)

- **Hooks:** `useAuth`, `usePaddock`, `useSeason`
- **Tables:** `circle_paddocks`, `f1_bets_year`, `f1_races`, `f1_year_results`
- **Database functions:** `create_paddock`, `current_season`, `get_my_paddocks`, `join_paddock_by_code`
- **Edge Functions:** none

### F1StandingsScreen

[src/screens/f1/F1StandingsScreen.jsx](../../src/screens/f1/F1StandingsScreen.jsx)

- **Hooks:** `useAuth`, `usePaddock`, `useSeason`
- **Tables:** `circle_paddocks`, `f1_races`, `f1_year_results`
- **Database functions:** `create_paddock`, `current_season`, `get_my_paddocks`, `get_paddock_leaderboard`, `join_paddock_by_code`
- **Edge Functions:** none

### F1ReportScreen

[src/screens/f1/F1ReportScreen.jsx](../../src/screens/f1/F1ReportScreen.jsx)

- **Hooks:** `useAuth`, `usePaddock`, `useSeason`
- **Tables:** `circle_paddocks`, `f1_bets_race`, `f1_bets_year`, `f1_races`, `f1_scores`, `f1_year_results`
- **Database functions:** `create_paddock`, `current_season`, `get_my_paddocks`, `get_paddock_leaderboard`, `join_paddock_by_code`
- **Edge Functions:** none

### F1AdminScreen

[src/screens/f1/F1AdminScreen.jsx](../../src/screens/f1/F1AdminScreen.jsx)

- **Hooks:** `useAuth`, `useIsAppAdmin`, `usePaddock`, `useSeason`
- **Tables:** `circle_paddocks`, `f1_races`, `f1_year_results`, `users`
- **Database functions:** `create_paddock`, `current_season`, `get_my_paddocks`, `join_paddock_by_code`
- **Edge Functions:** `score-f1-race`

### TennisHomeScreen

[src/screens/tennis/TennisHomeScreen.jsx](../../src/screens/tennis/TennisHomeScreen.jsx)

- **Hooks:** `useAuth`, `useCompetitionArchive`, `useConfirmDialog`, `usePlayerBox`, `useSeason`, `useShowArchived`, `useTennisCalendar`, `useTennisLeaderboard`, `useTennisTournament`
- **Tables:** `circle_player_boxes`
- **Database functions:** `create_player_box`, `current_season`, `get_clubhouse_competitions`, `get_my_player_boxes`, `get_player_box_leaderboard`, `get_tennis_season_summary`, `get_tennis_tournament_for_user`, `get_tennis_tournament_list`, `join_clubhouse_group`, `join_league_by_code`, `join_player_box_by_code`, `set_competition_archived`, `set_tennis_qf_captain`, `submit_tennis_roster`
- **Edge Functions:** none

### PlayerBoxScreen

[src/screens/tennis/PlayerBoxScreen.jsx](../../src/screens/tennis/PlayerBoxScreen.jsx)

- **Hooks:** `useCompetitionArchive`, `useConfirmDialog`, `usePlayerBox`, `useSeason`, `useShowArchived`, `useTennisCalendar`
- **Tables:** `circle_player_boxes`
- **Database functions:** `create_player_box`, `current_season`, `get_my_circles`, `get_my_player_boxes`, `get_tennis_tournament_list`, `join_player_box_by_code`, `set_competition_archived`
- **Edge Functions:** none

### TennisTournamentScreen

[src/screens/tennis/TennisTournamentScreen.jsx](../../src/screens/tennis/TennisTournamentScreen.jsx)

- **Hooks:** `useAuth`, `useTennisTournament`
- **Tables:** `tennis_tournament_scores`
- **Database functions:** `get_tennis_tournament_for_user`, `set_tennis_qf_captain`, `submit_tennis_roster`
- **Edge Functions:** none

### TennisLeaderboardScreen

[src/screens/tennis/TennisLeaderboardScreen.jsx](../../src/screens/tennis/TennisLeaderboardScreen.jsx)

- **Hooks:** `useAuth`, `usePlayerBox`, `useTennisLeaderboard`
- **Tables:** `circle_player_boxes`
- **Database functions:** `create_player_box`, `get_my_player_boxes`, `get_player_box_leaderboard`, `get_tennis_season_summary`, `join_player_box_by_code`
- **Edge Functions:** none

### TennisAtpFinalsScreen

[src/screens/tennis/TennisAtpFinalsScreen.jsx](../../src/screens/tennis/TennisAtpFinalsScreen.jsx)

- **Hooks:** `useAtpFinalsPicks`, `usePlayerBox`, `useSeason`
- **Tables:** `circle_player_boxes`, `tennis_atp_finals_matches`, `tennis_atp_finals_picks`, `tennis_tournaments`
- **Database functions:** `create_player_box`, `current_season`, `get_my_player_boxes`, `join_player_box_by_code`, `submit_atp_finals_group_picks`, `submit_atp_finals_knockout_picks`
- **Edge Functions:** none

### TennisAdminScreen

[src/screens/tennis/TennisAdminScreen.jsx](../../src/screens/tennis/TennisAdminScreen.jsx)

- **Hooks:** `useAuth`, `useIsAppAdmin`, `useSeason`, `useTennisCalendar`
- **Tables:** `tennis_tournament_players`, `users`
- **Database functions:** `current_season`, `get_tennis_tournament_list`
- **Edge Functions:** `sync-tennis-results`

### ClubhouseScreen

[src/screens/ClubhouseScreen.jsx](../../src/screens/ClubhouseScreen.jsx)

- **Hooks:** `useAuth`, `useBetRecords`, `useBetRounds`, `useChallenges`, `useClubhouseChat`, `useClubhouseFrontpage`, `useConfirmDialog`, `useGroupBets`, `useHereNow`, `useLiveUpdates`, `useLoaded`, `useMyLeaguePositions`, `useNextKickOff`, `useOneTap`, `useRoomBets`, `useRoomChannel`, `useRoomHeight`, `useRoomPulse`, `useRoomReactions`, `useViewport`, `useWallet`, `useYourMove`
- **Tables:** `clubhouse_channels`, `clubhouse_messages`, `clubhouse_reactions`, `fixtures`, `frontpage_comments`, `frontpage_editions`, `frontpage_reactions`, `league_members`, `leagues`, `matchday_deadlines`, `p2p_bet_circles`, `p2p_bet_participants`, `squads`, `users`
- **Database functions:** `accept_p2p_challenge`, `answer_p2p_bet`, `arbitrate_bet_outcome`, `arbitrate_freeform_result`, `cancel_p2p_bet`, `cancel_p2p_challenge`, `change_p2p_bet`, `claim_p2p_challenge`, `close_p2p_bet`, `confirm_freeform_result`, `confirm_p2p_bet`, `create_p2p_bet`, `create_p2p_challenge`, `declare_bet_outcome`, `declare_freeform_result`, `decline_p2p_bet`, `decline_p2p_challenge`, `dispute_bet_outcome`, `dispute_freeform_result`, `get_clubhouse_bets`, `get_my_challenges`, `get_my_wallet`, `get_open_challenges`, `get_p2p_rounds`, `get_paddock_leaderboard`, `get_player_box_leaderboard`, `join_p2p_bet`, `p2p_bet_people`, `put_p2p_bet`, `put_round_p2p_bet`, `submit_bet_answer`
- **Edge Functions:** `generate-frontpage-edition`

### HomeDashboardScreen

[src/screens/HomeDashboardScreen.jsx](../../src/screens/HomeDashboardScreen.jsx)

- **Hooks:** `useAuth`, `useCircleMembersAcross`, `useHereNow`, `useHomeCompetitions`, `useLivePoints`, `useLiveUpdates`, `useMyLeaguePositions`, `usePullToRefresh`, `useRoomPulse`, `useShowArchived`, `useViewport`, `useYourMove`
- **Tables:** `circle_members`, `clubhouse_channels`, `clubhouse_messages`, `fantasy_points`, `fixtures`, `league_members`, `matchday_deadlines`, `player_match_stats`, `players`, `squads`, `users`
- **Database functions:** `get_clubhouse_bets`, `get_clubhouse_competitions`, `get_my_challenges`, `get_paddock_leaderboard`, `get_player_box_leaderboard`
- **Edge Functions:** none

### TrophyCabinetScreen

[src/screens/TrophyCabinetScreen.jsx](../../src/screens/TrophyCabinetScreen.jsx)

- **Hooks:** `useAuth`, `useViewport`
- **Tables:** `trophy_ledger`
- **Database functions:** none
- **Edge Functions:** none

---

## 3. Table to screens

| Table | Screens |
|---|---|
| `auction_listings` | League |
| `bet_instances` | League |
| `bet_submissions` | League |
| `bet_templates` | League |
| `circle_leagues` | League |
| `circle_members` | League, Bets, HomeDashboard |
| `circle_paddocks` | PaddockLobby, F1Home, F1SeasonBets, F1Standings, F1Report, F1Admin |
| `circle_player_boxes` | TennisHome, PlayerBox, TennisLeaderboard, TennisAtpFinals |
| `club_cap_rules` | League |
| `club_logos` | DesignKit, League, WishlistDraft |
| `clubhouse_channels` | League, Bets, Clubhouse, HomeDashboard |
| `clubhouse_messages` | League, Bets, Clubhouse, HomeDashboard |
| `clubhouse_reactions` | Clubhouse |
| `cup_active_clubs` | League |
| `daily_jokers` | League |
| `draft_allocations` | League, Draft, DraftRecovery |
| `draft_submissions` | League, Draft |
| `f1_bets_race` | PaddockLobby, F1Home, F1Report |
| `f1_bets_year` | F1SeasonBets, F1Report |
| `f1_races` | PaddockLobby, F1Home, F1SeasonBets, F1Standings, F1Report, F1Admin |
| `f1_scores` | F1Home, F1Report |
| `f1_year_results` | F1SeasonBets, F1Standings, F1Report, F1Admin |
| `fantasy_points` | League, Recap, HomeDashboard |
| `fixtures` | League, WishlistDraft, Recap, Bracket, Bets, Clubhouse, HomeDashboard |
| `frontpage_comments` | Clubhouse |
| `frontpage_editions` | Clubhouse |
| `frontpage_reactions` | Clubhouse |
| `gazette_entries` | League, Recap |
| `h2h_records` | League |
| `h2h_schedule` | League |
| `league_config` | League, Draft, DraftRecovery |
| `league_members` | League, Recap, Clubhouse, HomeDashboard |
| `league_notifications` | League |
| `leagues` | League, Draft, DraftRecovery, WishlistDraft, Bets, Clubhouse |
| `matchday_deadlines` | League, Recap, Bets, Clubhouse, HomeDashboard |
| `p2p_bet_circles` | Bets, Clubhouse |
| `p2p_bet_participants` | Bets, Clubhouse |
| `p2p_bet_targets` | Bets |
| `player_availability_flags` | League |
| `player_match_stats` | League, WishlistDraft, Recap, HomeDashboard |
| `player_status` | League, WishlistDraft |
| `players` | League, WishlistDraft, Recap, HomeDashboard |
| `product_events` | BetInvite, League, Settings, Bets |
| `squads` | League, WishlistDraft, Recap, Clubhouse, HomeDashboard |
| `tennis_atp_finals_matches` | TennisAtpFinals |
| `tennis_atp_finals_picks` | TennisAtpFinals |
| `tennis_tournament_players` | TennisAdmin |
| `tennis_tournament_scores` | TennisTournament |
| `tennis_tournaments` | TennisAtpFinals |
| `tournaments` | League |
| `trade_listings` | League |
| `trade_proposals` | League |
| `transfer_windows` | League |
| `transfers` | Recap |
| `trophy_ledger` | TrophyCabinet |
| `users` | League, WishlistDraft, Settings, Bets, F1Home, F1Admin, TennisAdmin, Clubhouse, HomeDashboard |
| `wishlist_draft_submissions` | League, WishlistDraft |

---

## 4. Database function to screens

| Function | Screens |
|---|---|
| `accept_bet_invite` | BetInvite |
| `accept_p2p_challenge` | Bets, Clubhouse |
| `accept_trade_proposal` | League |
| `activate_chip` | League |
| `answer_p2p_bet` | BetInvite, Bets, Clubhouse |
| `arbitrate_bet_outcome` | Bets, Clubhouse |
| `arbitrate_freeform_result` | Bets, Clubhouse |
| `bet_pick_counts` | League |
| `calculate_relaxation_state` | League, Draft, DraftRecovery |
| `cancel_p2p_bet` | Bets, Clubhouse |
| `cancel_p2p_challenge` | Bets, Clubhouse |
| `cancel_trade_proposal` | League |
| `change_p2p_bet` | Bets, Clubhouse |
| `claim_draft_player` | DraftRecovery |
| `claim_p2p_challenge` | Bets, Clubhouse |
| `clear_joker` | League |
| `close_p2p_bet` | Bets, Clubhouse |
| `confirm_auction_win` | League |
| `confirm_freeform_result` | Bets, Clubhouse |
| `confirm_p2p_bet` | Bets, Clubhouse |
| `create_league` | League |
| `create_p2p_bet` | Bets, Clubhouse |
| `create_p2p_challenge` | Bets, Clubhouse |
| `create_paddock` | PaddockLobby, F1Home, F1SeasonBets, F1Standings, F1Report, F1Admin |
| `create_player_box` | TennisHome, PlayerBox, TennisLeaderboard, TennisAtpFinals |
| `current_season` | PaddockLobby, F1Home, F1SeasonBets, F1Standings, F1Report, F1Admin, TennisHome, PlayerBox, TennisAtpFinals, TennisAdmin |
| `declare_bet_outcome` | Bets, Clubhouse |
| `declare_freeform_result` | Bets, Clubhouse |
| `decline_p2p_bet` | Bets, Clubhouse |
| `decline_p2p_challenge` | Bets, Clubhouse |
| `dispute_bet_outcome` | Bets, Clubhouse |
| `dispute_freeform_result` | Bets, Clubhouse |
| `export_user_data` | Settings |
| `generate_h2h_schedule` | League |
| `get_bet_invite_preview` | BetInvite |
| `get_club_cap` | League |
| `get_clubhouse_bets` | Bets, Clubhouse, HomeDashboard |
| `get_clubhouse_competitions` | Bets, F1Home, TennisHome, HomeDashboard |
| `get_coin_economy_stats` | Wallet |
| `get_cup_available_players` | Draft, DraftRecovery |
| `get_h2h_standings` | League |
| `get_league_market_events` | League |
| `get_live_league_table` | League, Bets |
| `get_my_challenges` | Bets, Clubhouse, HomeDashboard |
| `get_my_chips` | League |
| `get_my_circles` | PaddockLobby, PlayerBox |
| `get_my_p2p_bets` | MyBets |
| `get_my_p2p_streak` | Bets |
| `get_my_paddocks` | PaddockLobby, F1Home, F1SeasonBets, F1Standings, F1Report, F1Admin |
| `get_my_player_boxes` | TennisHome, PlayerBox, TennisLeaderboard, TennisAtpFinals |
| `get_my_wallet` | Wallet, Bets, Clubhouse |
| `get_open_challenges` | Bets, Clubhouse |
| `get_p2p_config` | League |
| `get_p2p_rounds` | Bets, Clubhouse |
| `get_paddock_leaderboard` | PaddockLobby, F1Home, F1Standings, F1Report, Clubhouse, HomeDashboard |
| `get_player_box_leaderboard` | TennisHome, TennisLeaderboard, Clubhouse, HomeDashboard |
| `get_tennis_season_summary` | TennisHome, TennisLeaderboard |
| `get_tennis_tournament_for_user` | TennisHome, TennisTournament |
| `get_tennis_tournament_list` | TennisHome, PlayerBox, TennisAdmin |
| `get_transfer_window_status` | League |
| `get_unread_notification_count` | League |
| `get_wishlist_draft_status` | League, WishlistDraft |
| `get_wishlist_next_draft` | League |
| `join_clubhouse_group` | F1Home, TennisHome |
| `join_league_by_code` | League, F1Home, TennisHome |
| `join_p2p_bet` | BetInvite, Bets, Clubhouse |
| `join_paddock_by_code` | PaddockLobby, F1Home, F1SeasonBets, F1Standings, F1Report, F1Admin |
| `join_player_box_by_code` | TennisHome, PlayerBox, TennisLeaderboard, TennisAtpFinals |
| `mark_all_notifications_read` | League |
| `mark_notification_read` | League |
| `p2p_bet_people` | Bets, Clubhouse |
| `place_bid` | League |
| `put_p2p_bet` | Bets, Clubhouse |
| `put_round_p2p_bet` | Bets, Clubhouse |
| `reject_trade_proposal` | League |
| `reopen_wishlist_draft` | League |
| `resolve_bet` | League |
| `sell_now` | League |
| `set_captain` | League |
| `set_competition_archived` | PaddockLobby, F1Home, TennisHome, PlayerBox |
| `set_joker` | League |
| `set_lineup` | League |
| `set_tennis_qf_captain` | TennisHome, TennisTournament |
| `set_wishlist_draft_mode` | League |
| `set_wishlist_next_draft` | League |
| `submit_atp_finals_group_picks` | TennisAtpFinals |
| `submit_atp_finals_knockout_picks` | TennisAtpFinals |
| `submit_bet` | League |
| `submit_bet_answer` | Bets, Clubhouse |
| `submit_tennis_roster` | TennisHome, TennisTournament |
| `submit_trade_proposal` | League |
| `submit_wishlist_draft` | League, WishlistDraft |
| `update_p2p_config` | League |
| `void_bet` | League |
| `who_sent_draft_lists` | League |

---

## 5. Edge Function to screens

| Edge Function | Screens |
|---|---|
| `generate-frontpage-edition` | League, Clubhouse |
| `process-transfer` | League |
| `run-wishlist-draft` | League |
| `score-f1-race` | F1Admin |
| `sync-tennis-results` | TennisAdmin |

Last Updated: 2027-01-01
