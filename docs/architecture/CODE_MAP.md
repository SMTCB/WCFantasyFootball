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
| [BetInviteScreen](#betinvitescreen) | `/bet/:betId` | 5 | **none** |
| [DesignKitScreen](#designkitscreen) | `/dev/kit` | 29 | **none** |
| [LeagueScreen](#leaguescreen) | `/league`, `/league/:leagueId` | 115 | autofill-draft-classic, bet-lifecycle, draft-allocation-e2e, platform |
| [DraftScreen](#draftscreen) | `/league/:leagueId/draft` | 12 | draft-allocation-e2e, draft-list, draft-mode-complete |
| [DraftRecoveryScreen](#draftrecoveryscreen) | `/league/:leagueId/draft/recover` | 11 | **none** |
| [WishlistDraftScreen](#wishlistdraftscreen) | `/league/:leagueId/wishlist` | 25 | **none** |
| [LiveScreen](#livescreen) | `/live` | 16 | autofill-draft-classic, platform |
| [RecapScreen](#recapscreen) | `/recap` | 5 | platform |
| [BracketScreen](#bracketscreen) | `/predictions` | 3 | **none** |
| [AdminSeedScreen](#adminseedscreen) | `/admin` | 6 | **none** |
| [SettingsScreen](#settingsscreen) | `/settings` | 10 | platform, settings-screen |
| [WalletScreen](#walletscreen) | `/wallet` | 7 | platform, wallet-screen |
| [BetsScreen](#betsscreen) | `/bets` | 24 | platform |
| [ChallengeScreen](#challengescreen) | `/challenges` | 22 | challenge-screen, platform |
| [MyBetsScreen](#mybetsscreen) | `/my-bets` | 12 | platform |
| [PaddockLobbyScreen](#paddocklobbyscreen) | `/f1` | 22 | f1-screens, platform |
| [F1HomeScreen](#f1homescreen) | `/f1/:paddockId` | 24 | f1-screens |
| [F1SeasonBetsScreen](#f1seasonbetsscreen) | `/f1/:paddockId/season` | 11 | f1-screens |
| [F1StandingsScreen](#f1standingsscreen) | `/f1/:paddockId/standings` | 10 | f1-screens |
| [F1ReportScreen](#f1reportscreen) | `/f1/:paddockId/report` | 11 | f1-screens |
| [F1AdminScreen](#f1adminscreen) | `/f1/:paddockId/admin` | 11 | f1-screens |
| [TennisHomeScreen](#tennishomescreen) | `/tennis` | 23 | platform, tennis-screens |
| [PlayerBoxScreen](#playerboxscreen) | `/tennis/box` | 18 | platform, tennis-screens |
| [TennisTournamentScreen](#tennistournamentscreen) | `/tennis/tournament/:id` | 9 | tennis-screens |
| [TennisLeaderboardScreen](#tennisleaderboardscreen) | `/tennis/leaderboard` | 10 | platform, tennis-screens |
| [TennisAtpFinalsScreen](#tennisatpfinalsscreen) | `/tennis/finals` | 8 | platform, tennis-screens |
| [TennisAdminScreen](#tennisadminscreen) | `/tennis/admin` | 10 | tennis-screens |
| [ClubhouseScreen](#clubhousescreen) | `/clubhouse`, `/clubhouse/:circleId` | 45 | platform |
| [HomeDashboardScreen](#homedashboardscreen) | `/home` | 31 | platform |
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
- **Tables:** none
- **Database functions:** `accept_bet_invite`, `get_bet_invite_preview`
- **Edge Functions:** none

### DesignKitScreen

[src/screens/DesignKitScreen.jsx](../../src/screens/DesignKitScreen.jsx)

- **Hooks:** `useClubLogos`, `useToast`
- **Tables:** `club_logos`
- **Database functions:** none
- **Edge Functions:** none

### LeagueScreen

[src/screens/LeagueScreen.jsx](../../src/screens/LeagueScreen.jsx)

- **Hooks:** `useAuctions`, `useAuth`, `useAutoFill`, `useAvailabilityFlag`, `useBetSubmit`, `useBets`, `useBettingLeaderboard`, `useChips`, `useClubLogos`, `useCommissioner`, `useConfirmDialog`, `useEliminatedClubs`, `useLeagueConfig`, `useLeagueMatchweek`, `useLeagueOwnership`, `useLeagueStats`, `useLiveUpdates`, `useNotifications`, `useOnboarding`, `usePlayerCards`, `usePlayerFullStats`, `usePlayerScoreDetail`, `usePlayerStats`, `usePullToRefresh`, `useRelaxationState`, `useRoomPulse`, `useShowArchived`, `useToast`, `useTradeProposals`, `useTransfer`, `useTransferWindow`, `useViewport`, `useWishlistDraft`
- **Tables:** `auction_listings`, `bet_instances`, `bet_submissions`, `bet_templates`, `circle_leagues`, `circle_members`, `club_logos`, `clubhouse_channels`, `clubhouse_messages`, `cup_active_clubs`, `daily_jokers`, `draft_allocations`, `draft_submissions`, `fantasy_points`, `fixtures`, `gazette_entries`, `h2h_records`, `h2h_schedule`, `league_config`, `league_members`, `league_notifications`, `leagues`, `matchday_deadlines`, `player_availability_flags`, `player_match_stats`, `player_status`, `players`, `product_events`, `squads`, `tournaments`, `trade_listings`, `trade_proposals`, `transfer_windows`, `users`, `wishlist_draft_submissions`
- **Database functions:** `accept_trade_proposal`, `activate_chip`, `bet_pick_counts`, `calculate_relaxation_state`, `cancel_trade_proposal`, `clear_joker`, `confirm_auction_win`, `create_league`, `generate_h2h_schedule`, `get_club_cap`, `get_h2h_standings`, `get_league_market_events`, `get_league_stats`, `get_live_league_table`, `get_my_chips`, `get_p2p_config`, `get_transfer_window_status`, `get_unread_notification_count`, `get_wishlist_draft_status`, `get_wishlist_next_draft`, `join_league_by_code`, `mark_all_notifications_read`, `mark_notification_read`, `place_bid`, `reject_trade_proposal`, `reopen_wishlist_draft`, `resolve_bet`, `sell_now`, `set_captain`, `set_joker`, `set_lineup`, `set_wishlist_draft_mode`, `set_wishlist_next_draft`, `submit_bet`, `submit_trade_proposal`, `submit_wishlist_draft`, `update_p2p_config`, `void_bet`, `who_sent_draft_lists`
- **Edge Functions:** `generate-frontpage-edition`, `process-transfer`, `run-wishlist-draft`

### DraftScreen

[src/screens/DraftScreen.jsx](../../src/screens/DraftScreen.jsx)

- **Hooks:** `useAuth`, `useLeagueConfig`, `useLiveUpdates`, `useRelaxationState`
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

- **Hooks:** `useAuth`, `useClubLogos`, `useLeagueConfig`, `useLeagueOwnership`, `usePlayerFullStats`, `usePlayerScoreDetail`, `usePlayerStats`, `useWishlistDraft`
- **Tables:** `club_logos`, `fixtures`, `leagues`, `player_match_stats`, `player_status`, `players`, `squads`, `users`, `wishlist_draft_submissions`
- **Database functions:** `get_wishlist_draft_status`, `set_wishlist_draft_mode`, `submit_wishlist_draft`
- **Edge Functions:** `run-wishlist-draft`

### LiveScreen

[src/screens/LiveScreen.jsx](../../src/screens/LiveScreen.jsx)

- **Hooks:** `useAuth`, `useClubLogos`, `usePullToRefresh`
- **Tables:** `club_logos`, `fantasy_points`, `fixtures`, `league_members`, `matchday_deadlines`, `player_match_stats`, `players`, `squads`
- **Database functions:** `get_transfer_window_status`
- **Edge Functions:** none

### RecapScreen

[src/screens/RecapScreen.jsx](../../src/screens/RecapScreen.jsx)

- **Hooks:** `useAuth`
- **Tables:** `fantasy_points`, `fixtures`, `gazette_entries`, `league_members`, `matchday_deadlines`, `player_match_stats`, `players`, `squads`, `transfers`
- **Database functions:** none
- **Edge Functions:** none

### BracketScreen

[src/screens/BracketScreen.jsx](../../src/screens/BracketScreen.jsx)

- **Hooks:** none
- **Tables:** `fixtures`
- **Database functions:** none
- **Edge Functions:** none

### AdminSeedScreen

[src/screens/AdminSeedScreen.jsx](../../src/screens/AdminSeedScreen.jsx)

- **Hooks:** `useAuth`
- **Tables:** `client_errors`, `draft_allocations`, `edge_function_errors`, `fixtures`, `league_members`, `leagues`, `match_events`, `matchday_deadlines`, `player_match_stats`, `players`, `scoring_rules`, `tournaments`
- **Database functions:** `get_cron_status`, `get_wishlist_draft_status`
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

- **Hooks:** `useAllBets`, `useAuth`, `useChallengeLiveTotals`, `useChallenges`, `useGroupBets`, `useLiveUpdates`, `useViewport`, `useWallet`
- **Tables:** `circle_members`, `clubhouse_channels`, `clubhouse_messages`, `leagues`, `matchday_deadlines`, `p2p_bet_participant_answers`, `p2p_bet_participants`, `users`
- **Database functions:** `accept_p2p_challenge`, `arbitrate_bet_outcome`, `arbitrate_freeform_result`, `cancel_p2p_bet`, `cancel_p2p_challenge`, `claim_p2p_challenge`, `close_p2p_bet`, `confirm_freeform_result`, `create_p2p_bet`, `create_p2p_challenge`, `declare_bet_outcome`, `declare_freeform_result`, `decline_p2p_bet`, `decline_p2p_challenge`, `dispute_bet_outcome`, `dispute_freeform_result`, `get_clubhouse_bets`, `get_clubhouse_competitions`, `get_coin_economy_stats`, `get_live_league_table`, `get_my_challenges`, `get_my_wallet`, `get_open_challenges`, `join_p2p_bet`, `submit_bet_answer`
- **Edge Functions:** none

### ChallengeScreen

[src/screens/ChallengeScreen.jsx](../../src/screens/ChallengeScreen.jsx)

- **Hooks:** `useAllBets`, `useAuth`, `useChallenges`, `useGroupBets`, `useLiveUpdates`, `useP2PStreak`, `useViewport`, `useWallet`
- **Tables:** `leagues`, `matchday_deadlines`, `p2p_bet_participant_answers`, `p2p_bet_participants`, `p2p_bet_targets`
- **Database functions:** `accept_p2p_challenge`, `arbitrate_bet_outcome`, `arbitrate_freeform_result`, `cancel_p2p_bet`, `cancel_p2p_challenge`, `claim_p2p_challenge`, `close_p2p_bet`, `confirm_freeform_result`, `create_p2p_bet`, `create_p2p_challenge`, `declare_bet_outcome`, `declare_freeform_result`, `decline_p2p_bet`, `decline_p2p_challenge`, `dispute_bet_outcome`, `dispute_freeform_result`, `get_clubhouse_bets`, `get_coin_economy_stats`, `get_my_challenges`, `get_my_p2p_streak`, `get_my_wallet`, `get_open_challenges`, `join_p2p_bet`, `submit_bet_answer`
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
- **Tables:** `f1_bets_race`, `f1_races`
- **Database functions:** `create_paddock`, `current_season`, `get_my_circles`, `get_my_paddocks`, `get_paddock_leaderboard`, `join_paddock_by_code`, `set_competition_archived`
- **Edge Functions:** none

### F1HomeScreen

[src/screens/f1/F1HomeScreen.jsx](../../src/screens/f1/F1HomeScreen.jsx)

- **Hooks:** `useAuth`, `useCompetitionArchive`, `useConfirmDialog`, `useIsAppAdmin`, `usePaddock`, `useSeason`, `useShowArchived`
- **Tables:** `f1_bets_race`, `f1_races`, `f1_scores`, `users`
- **Database functions:** `create_paddock`, `current_season`, `get_my_paddocks`, `get_paddock_leaderboard`, `join_paddock_by_code`, `set_competition_archived`
- **Edge Functions:** none

### F1SeasonBetsScreen

[src/screens/f1/F1SeasonBetsScreen.jsx](../../src/screens/f1/F1SeasonBetsScreen.jsx)

- **Hooks:** `useAuth`, `usePaddock`, `useSeason`
- **Tables:** `f1_bets_year`, `f1_races`, `f1_year_results`
- **Database functions:** `create_paddock`, `current_season`, `get_my_paddocks`, `join_paddock_by_code`
- **Edge Functions:** none

### F1StandingsScreen

[src/screens/f1/F1StandingsScreen.jsx](../../src/screens/f1/F1StandingsScreen.jsx)

- **Hooks:** `useAuth`, `usePaddock`, `useSeason`
- **Tables:** `f1_races`, `f1_year_results`
- **Database functions:** `create_paddock`, `current_season`, `get_my_paddocks`, `get_paddock_leaderboard`, `join_paddock_by_code`
- **Edge Functions:** none

### F1ReportScreen

[src/screens/f1/F1ReportScreen.jsx](../../src/screens/f1/F1ReportScreen.jsx)

- **Hooks:** `useAuth`, `usePaddock`, `useSeason`
- **Tables:** `f1_bets_race`, `f1_bets_year`, `f1_races`, `f1_scores`, `f1_year_results`
- **Database functions:** `create_paddock`, `current_season`, `get_my_paddocks`, `get_paddock_leaderboard`, `join_paddock_by_code`
- **Edge Functions:** none

### F1AdminScreen

[src/screens/f1/F1AdminScreen.jsx](../../src/screens/f1/F1AdminScreen.jsx)

- **Hooks:** `useAuth`, `useIsAppAdmin`, `usePaddock`, `useSeason`
- **Tables:** `f1_races`, `f1_year_results`, `users`
- **Database functions:** `create_paddock`, `current_season`, `get_my_paddocks`, `join_paddock_by_code`
- **Edge Functions:** `score-f1-race`

### TennisHomeScreen

[src/screens/tennis/TennisHomeScreen.jsx](../../src/screens/tennis/TennisHomeScreen.jsx)

- **Hooks:** `useAuth`, `useCompetitionArchive`, `useConfirmDialog`, `usePlayerBox`, `useSeason`, `useShowArchived`, `useTennisCalendar`, `useTennisLeaderboard`, `useTennisTournament`
- **Tables:** none
- **Database functions:** `create_player_box`, `current_season`, `get_my_player_boxes`, `get_player_box_leaderboard`, `get_tennis_season_summary`, `get_tennis_tournament_for_user`, `get_tennis_tournament_list`, `join_player_box_by_code`, `set_competition_archived`, `set_tennis_qf_captain`, `submit_tennis_roster`
- **Edge Functions:** none

### PlayerBoxScreen

[src/screens/tennis/PlayerBoxScreen.jsx](../../src/screens/tennis/PlayerBoxScreen.jsx)

- **Hooks:** `useCompetitionArchive`, `useConfirmDialog`, `usePlayerBox`, `useSeason`, `useShowArchived`, `useTennisCalendar`
- **Tables:** none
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
- **Tables:** none
- **Database functions:** `create_player_box`, `get_my_player_boxes`, `get_player_box_leaderboard`, `get_tennis_season_summary`, `join_player_box_by_code`
- **Edge Functions:** none

### TennisAtpFinalsScreen

[src/screens/tennis/TennisAtpFinalsScreen.jsx](../../src/screens/tennis/TennisAtpFinalsScreen.jsx)

- **Hooks:** `useAtpFinalsPicks`, `usePlayerBox`, `useSeason`
- **Tables:** `tennis_atp_finals_matches`, `tennis_atp_finals_picks`, `tennis_tournaments`
- **Database functions:** `create_player_box`, `current_season`, `get_my_player_boxes`, `join_player_box_by_code`, `submit_atp_finals_group_picks`, `submit_atp_finals_knockout_picks`
- **Edge Functions:** none

### TennisAdminScreen

[src/screens/tennis/TennisAdminScreen.jsx](../../src/screens/tennis/TennisAdminScreen.jsx)

- **Hooks:** `useAuth`, `useIsAppAdmin`, `useSeason`, `useTennisCalendar`
- **Tables:** `tennis_tournament_players`, `users`
- **Database functions:** `current_season`, `get_tennis_tournament_list`
- **Edge Functions:** none

### ClubhouseScreen

[src/screens/ClubhouseScreen.jsx](../../src/screens/ClubhouseScreen.jsx)

- **Hooks:** `useAuth`, `useChallenges`, `useClubhouseChat`, `useClubhouseFrontpage`, `useConfirmDialog`, `useGroupBets`, `useHereNow`, `useLiveUpdates`, `useMyLeaguePositions`, `useRoomPulse`, `useRoomReactions`, `useWallet`, `useYourMove`
- **Tables:** `clubhouse_channels`, `clubhouse_messages`, `clubhouse_reactions`, `fixtures`, `frontpage_comments`, `frontpage_editions`, `frontpage_reactions`, `league_members`, `leagues`, `matchday_deadlines`, `p2p_bet_participant_answers`, `p2p_bet_participants`, `squads`, `users`
- **Database functions:** `accept_p2p_challenge`, `arbitrate_bet_outcome`, `arbitrate_freeform_result`, `cancel_p2p_bet`, `cancel_p2p_challenge`, `claim_p2p_challenge`, `close_p2p_bet`, `confirm_freeform_result`, `create_p2p_bet`, `create_p2p_challenge`, `declare_bet_outcome`, `declare_freeform_result`, `decline_p2p_bet`, `decline_p2p_challenge`, `dispute_bet_outcome`, `dispute_freeform_result`, `get_clubhouse_bets`, `get_coin_economy_stats`, `get_my_challenges`, `get_my_wallet`, `get_open_challenges`, `get_paddock_leaderboard`, `get_player_box_leaderboard`, `join_p2p_bet`, `submit_bet_answer`
- **Edge Functions:** `generate-frontpage-edition`

### HomeDashboardScreen

[src/screens/HomeDashboardScreen.jsx](../../src/screens/HomeDashboardScreen.jsx)

- **Hooks:** `useAuth`, `useCircleMembersAcross`, `useHereNow`, `useLivePoints`, `useLiveUpdates`, `useMyLeaguePositions`, `usePullToRefresh`, `useRoomPulse`, `useShowArchived`, `useViewport`, `useYourMove`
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
| `client_errors` | AdminSeed |
| `club_logos` | DesignKit, League, WishlistDraft, Live |
| `clubhouse_channels` | League, Bets, Clubhouse, HomeDashboard |
| `clubhouse_messages` | League, Bets, Clubhouse, HomeDashboard |
| `clubhouse_reactions` | Clubhouse |
| `cup_active_clubs` | League |
| `daily_jokers` | League |
| `draft_allocations` | League, Draft, DraftRecovery, AdminSeed |
| `draft_submissions` | League, Draft |
| `edge_function_errors` | AdminSeed |
| `f1_bets_race` | PaddockLobby, F1Home, F1Report |
| `f1_bets_year` | F1SeasonBets, F1Report |
| `f1_races` | PaddockLobby, F1Home, F1SeasonBets, F1Standings, F1Report, F1Admin |
| `f1_scores` | F1Home, F1Report |
| `f1_year_results` | F1SeasonBets, F1Standings, F1Report, F1Admin |
| `fantasy_points` | League, Live, Recap, HomeDashboard |
| `fixtures` | League, WishlistDraft, Live, Recap, Bracket, AdminSeed, Clubhouse, HomeDashboard |
| `frontpage_comments` | Clubhouse |
| `frontpage_editions` | Clubhouse |
| `frontpage_reactions` | Clubhouse |
| `gazette_entries` | League, Recap |
| `h2h_records` | League |
| `h2h_schedule` | League |
| `league_config` | League, Draft, DraftRecovery |
| `league_members` | League, Live, Recap, AdminSeed, Clubhouse, HomeDashboard |
| `league_notifications` | League |
| `leagues` | League, Draft, DraftRecovery, WishlistDraft, AdminSeed, Bets, Challenge, Clubhouse |
| `match_events` | AdminSeed |
| `matchday_deadlines` | League, Live, Recap, AdminSeed, Bets, Challenge, Clubhouse, HomeDashboard |
| `p2p_bet_participant_answers` | Bets, Challenge, Clubhouse |
| `p2p_bet_participants` | Bets, Challenge, Clubhouse |
| `p2p_bet_targets` | Challenge |
| `player_availability_flags` | League |
| `player_match_stats` | League, WishlistDraft, Live, Recap, AdminSeed, HomeDashboard |
| `player_status` | League, WishlistDraft |
| `players` | League, WishlistDraft, Live, Recap, AdminSeed, HomeDashboard |
| `product_events` | League, Settings |
| `scoring_rules` | AdminSeed |
| `squads` | League, WishlistDraft, Live, Recap, Clubhouse, HomeDashboard |
| `tennis_atp_finals_matches` | TennisAtpFinals |
| `tennis_atp_finals_picks` | TennisAtpFinals |
| `tennis_tournament_players` | TennisAdmin |
| `tennis_tournament_scores` | TennisTournament |
| `tennis_tournaments` | TennisAtpFinals |
| `tournaments` | League, AdminSeed |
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
| `accept_p2p_challenge` | Bets, Challenge, Clubhouse |
| `accept_trade_proposal` | League |
| `activate_chip` | League |
| `arbitrate_bet_outcome` | Bets, Challenge, Clubhouse |
| `arbitrate_freeform_result` | Bets, Challenge, Clubhouse |
| `bet_pick_counts` | League |
| `calculate_relaxation_state` | League, Draft, DraftRecovery |
| `cancel_p2p_bet` | Bets, Challenge, Clubhouse |
| `cancel_p2p_challenge` | Bets, Challenge, Clubhouse |
| `cancel_trade_proposal` | League |
| `claim_draft_player` | DraftRecovery |
| `claim_p2p_challenge` | Bets, Challenge, Clubhouse |
| `clear_joker` | League |
| `close_p2p_bet` | Bets, Challenge, Clubhouse |
| `confirm_auction_win` | League |
| `confirm_freeform_result` | Bets, Challenge, Clubhouse |
| `create_league` | League |
| `create_p2p_bet` | Bets, Challenge, Clubhouse |
| `create_p2p_challenge` | Bets, Challenge, Clubhouse |
| `create_paddock` | PaddockLobby, F1Home, F1SeasonBets, F1Standings, F1Report, F1Admin |
| `create_player_box` | TennisHome, PlayerBox, TennisLeaderboard, TennisAtpFinals |
| `current_season` | PaddockLobby, F1Home, F1SeasonBets, F1Standings, F1Report, F1Admin, TennisHome, PlayerBox, TennisAtpFinals, TennisAdmin |
| `declare_bet_outcome` | Bets, Challenge, Clubhouse |
| `declare_freeform_result` | Bets, Challenge, Clubhouse |
| `decline_p2p_bet` | Bets, Challenge, Clubhouse |
| `decline_p2p_challenge` | Bets, Challenge, Clubhouse |
| `dispute_bet_outcome` | Bets, Challenge, Clubhouse |
| `dispute_freeform_result` | Bets, Challenge, Clubhouse |
| `export_user_data` | Settings |
| `generate_h2h_schedule` | League |
| `get_bet_invite_preview` | BetInvite |
| `get_club_cap` | League |
| `get_clubhouse_bets` | Bets, Challenge, Clubhouse, HomeDashboard |
| `get_clubhouse_competitions` | Bets, HomeDashboard |
| `get_coin_economy_stats` | Wallet, Bets, Challenge, Clubhouse |
| `get_cron_status` | AdminSeed |
| `get_cup_available_players` | Draft, DraftRecovery |
| `get_h2h_standings` | League |
| `get_league_market_events` | League |
| `get_league_stats` | League |
| `get_live_league_table` | League, Bets |
| `get_my_challenges` | Bets, Challenge, Clubhouse, HomeDashboard |
| `get_my_chips` | League |
| `get_my_circles` | PaddockLobby, PlayerBox |
| `get_my_p2p_bets` | MyBets |
| `get_my_p2p_streak` | Challenge |
| `get_my_paddocks` | PaddockLobby, F1Home, F1SeasonBets, F1Standings, F1Report, F1Admin |
| `get_my_player_boxes` | TennisHome, PlayerBox, TennisLeaderboard, TennisAtpFinals |
| `get_my_wallet` | Wallet, Bets, Challenge, Clubhouse |
| `get_open_challenges` | Bets, Challenge, Clubhouse |
| `get_p2p_config` | League |
| `get_paddock_leaderboard` | PaddockLobby, F1Home, F1Standings, F1Report, Clubhouse, HomeDashboard |
| `get_player_box_leaderboard` | TennisHome, TennisLeaderboard, Clubhouse, HomeDashboard |
| `get_tennis_season_summary` | TennisHome, TennisLeaderboard |
| `get_tennis_tournament_for_user` | TennisHome, TennisTournament |
| `get_tennis_tournament_list` | TennisHome, PlayerBox, TennisAdmin |
| `get_transfer_window_status` | League, Live |
| `get_unread_notification_count` | League |
| `get_wishlist_draft_status` | League, WishlistDraft, AdminSeed |
| `get_wishlist_next_draft` | League |
| `join_league_by_code` | League |
| `join_p2p_bet` | Bets, Challenge, Clubhouse |
| `join_paddock_by_code` | PaddockLobby, F1Home, F1SeasonBets, F1Standings, F1Report, F1Admin |
| `join_player_box_by_code` | TennisHome, PlayerBox, TennisLeaderboard, TennisAtpFinals |
| `mark_all_notifications_read` | League |
| `mark_notification_read` | League |
| `place_bid` | League |
| `reject_trade_proposal` | League |
| `reopen_wishlist_draft` | League |
| `resolve_bet` | League |
| `sell_now` | League |
| `set_captain` | League |
| `set_competition_archived` | PaddockLobby, F1Home, TennisHome, PlayerBox |
| `set_joker` | League |
| `set_lineup` | League |
| `set_tennis_qf_captain` | TennisHome, TennisTournament |
| `set_wishlist_draft_mode` | League, WishlistDraft |
| `set_wishlist_next_draft` | League |
| `submit_atp_finals_group_picks` | TennisAtpFinals |
| `submit_atp_finals_knockout_picks` | TennisAtpFinals |
| `submit_bet` | League |
| `submit_bet_answer` | Bets, Challenge, Clubhouse |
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
| `run-wishlist-draft` | League, WishlistDraft |
| `score-f1-race` | F1Admin |

Last Updated: 2026-12-26
