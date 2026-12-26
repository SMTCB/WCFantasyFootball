// The guided tours of the league screen: what they point at and when they show.
import OnboardingTour from '../OnboardingTour';

const LEAGUE_TOUR_STEPS = [
  {
    target: 'league-standings',
    title:  'League Standings',
    body:   'See every manager\'s rank and total points. Tap a name to view their squad, propose a trade, or check your head-to-head record.',
  },
  {
    target: 'league-tabs',
    title:  'League Tabs',
    body:   'Switch between My team, Table, Market, Recap, Bets and Stats. Draft leagues also have Trading, and commissioners see an Admin tab.',
  },
];

// My team (S32 / MD-13): the squad, transfers and chips live on this tab now,
// so the old Squad and Market tours fold into the league tour here.
const MY_TEAM_TOUR_STEPS = [
  {
    target: 'my-team-pitch',
    title:  'Your team',
    body:   'Tap a player to make them captain, sub them out, see their stats or replace them while the transfer window is open.',
  },
  {
    target: 'squad-budget',
    title:  'Squad and budget',
    body:   'How many players you have and the money left to spend. Changes wait on the pitch until you tap Confirm transfers.',
  },
  {
    target: 'my-team-chips',
    title:  'Chips',
    body:   'Each chip boosts one round. Tap one to see how it works and play it before the round locks.',
  },
  LEAGUE_TOUR_STEPS[1],
];

const BETS_TOUR_STEPS = [
  {
    target: 'bets-header',
    title:  'Bets & Predictions',
    body:   'The Commissioner posts weekly challenges here — predict outcomes to earn bonus points. Picks lock at the deadline.',
  },
  {
    target: 'bets-list',
    title:  'Open Bets',
    body:   'Each card shows the question, the options, and how many points you\'ll win. Tap an option to submit your pick.',
  },
];

// Draft-only steps are tagged so they can be filtered out for Classic leagues.
const COMMISSIONER_TOUR_STEPS = [
  {
    target: 'comm-season-stepper',
    title:  'Season Lifecycle',
    body:   "This bar tracks your league's progress. Transfers open first, then (in Draft leagues) the draft and allocation, and finally the live season. Each stage has its own controls below.",
  },
  {
    target: 'comm-transfer-window',
    title:  'Transfer Window',
    body:   'Open the window between gameweeks so managers can buy and sell players on the market. Set an opening and closing time — the system enforces the deadline automatically. Close it at least 1 hour before the first match kicks off.',
  },
  {
    target:    'comm-draft-deadline',
    title:     'Draft & Allocation',
    body:      'Managers submit their ranked player wishlist before this deadline. Once it passes, the lottery runs automatically and resolves conflicts. Click "Run Allocation" to trigger it manually if needed.',
    draftOnly: true,
  },
  {
    target: 'comm-score-recalc',
    title:  'Score Recalculation',
    body:   'If a match result was corrected after the final whistle, re-run the scoring engine here. Enter the fixture ID and hit Recalculate — squad scores update immediately.',
  },
  {
    target: 'comm-bets',
    title:  'Create Bets',
    body:   'Post prediction challenges for your managers before each gameweek. Pick a template (Top Scorer, Match Result, or Clean Sheet), configure the options and reward points, then publish. Bets lock when the relevant match kicks off.',
  },
  {
    target: 'comm-resolve',
    title:  'Resolve Bets',
    body:   "After a match finishes, bet results that can't be auto-resolved will appear here. Select the correct answer to distribute reward points to winning managers. Match Result bets resolve automatically — only custom bets need manual resolution.",
  },
  {
    target: 'comm-bets',
    title:  'Weekly Gameweek Flow',
    body:   'Each gameweek: (1) Open transfer window → managers trade. (2) Close window 1h before kickoff. (3) Matches play — scores calculate automatically. (4) Create bets for next GW. (5) Resolve any pending bets. Repeat each round.',
  },
];

// `tours` is useOnboarding() of the screen, so that "replay" in the header starts them here.
export default function LeagueTours({ tours, tab, isAdmin, isDraft }) {
  if (tours.showLeagueTour && (tab === 'table' || tab === 'team')) {
    return <OnboardingTour key={tab} steps={tab === 'team' ? MY_TEAM_TOUR_STEPS : LEAGUE_TOUR_STEPS} onComplete={tours.completeLeagueTour} onSkip={tours.completeLeagueTour} />;
  }
  if (tours.showBetsTour && tab === 'bets') {
    return <OnboardingTour steps={BETS_TOUR_STEPS} onComplete={tours.completeBetsTour} onSkip={tours.completeBetsTour} />;
  }
  if (tours.showCommissionerTour && tab === 'admin' && isAdmin) {
    const steps = COMMISSIONER_TOUR_STEPS.filter(s => isDraft || !s.draftOnly);
    return <OnboardingTour steps={steps} onComplete={tours.completeCommissionerTour} onSkip={tours.completeCommissionerTour} />;
  }
  return null;
}
