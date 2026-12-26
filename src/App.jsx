import { BrowserRouter, HashRouter, Routes, Route, Navigate, useNavigate, useSearchParams, useParams, useLocation } from 'react-router-dom';
import { lazy, Suspense, useEffect, useState } from 'react';
import { isNative } from './lib/capacitor';
import { AuthProvider } from './context/AuthContext';
import { SportProvider } from './context/SportContext';
// useAuth is now a proper function wrapper (not a re-export), so importing it
// alongside AuthProvider no longer creates a TDZ live binding.
import { useAuth } from './hooks/useAuth';
// initNative lives here (not in main.jsx): main importing capacitor.js directly
// AND App→AuthContext→capacitor created a Rolldown TDZ at the entry point.
import { initNative } from './lib/capacitor';
initNative();
import ProtectedRoute from './components/ProtectedRoute';
import ErrorBoundary from './components/ErrorBoundary';
import AppLayout from './components/AppLayout';
import OnboardingWizard from './components/OnboardingWizard';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { useOnboarding } from './hooks/useOnboarding';
import { trackAppOpenOncePerDay } from './lib/analytics';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { ToastProvider } from './components/Toast';
import { ClubhouseNotifProvider } from './context/ClubhouseNotifProvider';
import { ClubhouseProvider } from './context/ClubhouseProvider';

// ── Route-level code splitting (LOW-1) ───────────────────────────────────────
// Each screen is loaded only when its route is first visited. This shrinks the
// initial JS bundle and eliminates the shared-module surface that causes
// Rolldown TDZ crashes in production (CODE-1).
const DesignKitScreen       = import.meta.env.DEV ? lazy(() => import('./screens/DesignKitScreen')) : null;
const BetInviteScreen       = lazy(() => import('./screens/BetInviteScreen'));
const TrophyCabinetScreen   = lazy(() => import('./screens/TrophyCabinetScreen'));
const HomeScreen            = lazy(() => import('./screens/HomeScreen'));
const AuthScreen            = lazy(() => import('./screens/AuthScreen'));
const LeagueScreen          = lazy(() => import('./screens/LeagueScreen'));
const AdminSeedScreen       = lazy(() => import('./screens/AdminSeedScreen'));
const LiveScreen            = lazy(() => import('./screens/LiveScreen'));
const RecapScreen           = lazy(() => import('./screens/RecapScreen'));
const BracketScreen         = lazy(() => import('./screens/BracketScreen'));
const DraftScreen           = lazy(() => import('./screens/DraftScreen'));
const DraftRecoveryScreen   = lazy(() => import('./screens/DraftRecoveryScreen'));
const WishlistDraftScreen   = lazy(() => import('./screens/WishlistDraftScreen'));
const SettingsScreen        = lazy(() => import('./screens/SettingsScreen'));
const WalletScreen          = lazy(() => import('./screens/WalletScreen'));
const BetsScreen            = lazy(() => import('./screens/BetsScreen'));
const MyBetsScreen          = lazy(() => import('./screens/MyBetsScreen'));
const NotFoundScreen        = lazy(() => import('./screens/NotFoundScreen'));
const ClubhouseScreen       = lazy(() => import('./screens/ClubhouseScreen'));
const HomeDashboardScreen   = lazy(() => import('./screens/HomeDashboardScreen'));
// F1 module
const PaddockLobbyScreen    = lazy(() => import('./screens/f1/PaddockLobbyScreen'));
const F1HomeScreen          = lazy(() => import('./screens/f1/F1HomeScreen'));
const F1SeasonBetsScreen    = lazy(() => import('./screens/f1/F1SeasonBetsScreen'));
const F1StandingsScreen     = lazy(() => import('./screens/f1/F1StandingsScreen'));
const F1ReportScreen        = lazy(() => import('./screens/f1/F1ReportScreen'));
const F1AdminScreen         = lazy(() => import('./screens/f1/F1AdminScreen'));
// Tennis module
const PlayerBoxScreen       = lazy(() => import('./screens/tennis/PlayerBoxScreen'));
const TennisHomeScreen      = lazy(() => import('./screens/tennis/TennisHomeScreen'));
const TennisTournamentScreen = lazy(() => import('./screens/tennis/TennisTournamentScreen'));
const TennisLeaderboardScreen = lazy(() => import('./screens/tennis/TennisLeaderboardScreen'));
const TennisAtpFinalsScreen = lazy(() => import('./screens/tennis/TennisAtpFinalsScreen'));
const TennisAdminScreen     = lazy(() => import('./screens/tennis/TennisAdminScreen'));

// Redirect to set-password form when Supabase fires a PASSWORD_RECOVERY event.
// This fires regardless of which URL the recovery link lands on.
function RecoveryRedirect() {
  const { recoveryMode } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (recoveryMode) navigate('/auth?type=recovery', { replace: true });
  }, [recoveryMode, navigate]);
  return null;
}

// JoinRoute: reads ?code= from query, redirects to LeagueScreen with code pre-filled.
// If unauthenticated, bounces to /auth preserving the return destination.
function JoinRoute() {
  const [searchParams] = useSearchParams();
  const code = searchParams.get('code') ?? '';
  // Pass the join code through to LeagueScreen via query param.
  return <Navigate to={`/league?joinCode=${code}`} replace />;
}

// JoinClubhouseRoute: reads ?code= from query, redirects to ClubhouseScreen with
// the invite code pre-filled — same pre/post-auth redirect-preservation pattern
// as JoinRoute above (ProtectedRoute keeps the full path+query across /auth).
function JoinClubhouseRoute() {
  const [searchParams] = useSearchParams();
  const code = searchParams.get('code') ?? '';
  return <Navigate to={`/clubhouse?circleCode=${code}`} replace />;
}

// SquadRedirect: the Squad page became the league's My team tab (S30, MD-11).
// Old /squad?leagueId= links and bookmarks land on that tab; without a league
// there is nothing to show, so they go to the Clubhouse list.
function SquadRedirect() {
  const [searchParams] = useSearchParams();
  const leagueId = searchParams.get('leagueId');
  return <Navigate to={leagueId ? `/league/${leagueId}?tab=team` : '/clubhouse'} replace />;
}

// MarketRedirect: the market became a sheet on the My team tab (S31, MD-12). Old
// /market?leagueId= links open that tab with the sheet up (keeping ?pos=); without a
// league there is no squad to shop for, so they go to the Clubhouse list.
function MarketRedirect() {
  const [searchParams] = useSearchParams();
  const leagueId = searchParams.get('leagueId');
  const pos = searchParams.get('pos');
  if (!leagueId) return <Navigate to="/clubhouse" replace />;
  return <Navigate to={`/league/${leagueId}?tab=team&market=1${pos ? `&pos=${encodeURIComponent(pos)}` : ''}`} replace />;
}

// OldBetsRedirect: the older bets screen (/challenges) became the Bets screen; its wallet tab, the wallet.
function OldBetsRedirect() {
  const [searchParams] = useSearchParams();
  return <Navigate to={searchParams.get('tab') === 'wallet' ? '/wallet' : `/bets?${searchParams}`} replace />;
}

// F1PicksRedirect: the standalone PICKS screen was folded into CALENDAR
// (race rows expand in place). Bounces old bookmarked/shared /picks links
// to the paddock's CALENDAR screen instead of 404ing.
function F1PicksRedirect() {
  const { paddockId } = useParams();
  return <Navigate to={`/f1/${paddockId}`} replace />;
}

// ── AppRoutes lives inside Router so useNavigate (used by OnboardingWizard) works
function AppRoutes() {
  const { user, authEnabled } = useAuth();
  const { showWizard, completeWizard, skipWizard } = useOnboarding();
  const { pathname } = useLocation();
  const [showHelpModal, setShowHelpModal] = useState(false);
  useKeyboardShortcuts(() => setShowHelpModal(true));
  // Also on return to the app: a tab or installed app left in memory never remounts.
  useEffect(() => {
    if (!user?.id) return undefined;
    const record = () => {
      if (document.visibilityState === 'visible') trackAppOpenOncePerDay(user.id);
    };
    record();
    document.addEventListener('visibilitychange', record);
    window.addEventListener('focus', record);
    return () => {
      document.removeEventListener('visibilitychange', record);
      window.removeEventListener('focus', record);
    };
  }, [user?.id]);

  return (
    <>
      {/* Keyboard shortcuts help modal */}
      <KeyboardShortcutsModal isOpen={showHelpModal} onClose={() => setShowHelpModal(false)} />

      {/* Redirect to set-password form when PASSWORD_RECOVERY event fires */}
      <RecoveryRedirect />

      {/* One-time onboarding wizard — only shown after auth is confirmed (U2), and not over
          the set-password form a reset link opens */}
      {showWizard && (!authEnabled || user) && !/^\/(dev|auth)\b/.test(pathname) && (
        <OnboardingWizard
          onComplete={completeWizard}
          onSkip={skipWizard}
          user={user}
        />
      )}

      <Suspense fallback={null}>
      <Routes>
        {/* Public route — only reachable when auth is enabled */}
        <Route path="/auth" element={<AuthScreen />} />
        <Route path="/bet/:betId" element={<BetInviteScreen />} />
        {import.meta.env.DEV && <Route path="/dev/kit" element={<DesignKitScreen />} />}

        {/* All other routes are protected.
            In demo mode (VITE_AUTH_ENABLED=false), ProtectedRoute always
            passes through — no redirect, no login screen shown. */}
        <Route
          path="/*"
          element={
            <ProtectedRoute>
              <ErrorBoundary screen="AppShell" variant="shell">
              <AppLayout>
                <Routes>
                  <Route path="/"                 element={<Navigate to="/home" replace />} />
                  <Route path="/scores"           element={<Navigate to="/live" replace />} />
                  <Route path="/squad"            element={<SquadRedirect />} />
                  <Route path="/league"           element={<ErrorBoundary screen="League"><LeagueScreen /></ErrorBoundary>} />
                  <Route path="/league/:leagueId" element={<ErrorBoundary screen="League"><LeagueScreen /></ErrorBoundary>} />
                  <Route path="/league/:leagueId/draft" element={<ErrorBoundary screen="Draft"><DraftScreen /></ErrorBoundary>} />
                  <Route path="/league/:leagueId/draft/recover" element={<ErrorBoundary screen="DraftRecovery"><DraftRecoveryScreen /></ErrorBoundary>} />
                  <Route path="/league/:leagueId/wishlist" element={<ErrorBoundary screen="WishlistDraft"><WishlistDraftScreen /></ErrorBoundary>} />
                  <Route path="/live"             element={<ErrorBoundary screen="Live"><LiveScreen /></ErrorBoundary>} />
                  <Route path="/market"           element={<MarketRedirect />} />
                  <Route path="/recap"            element={<ErrorBoundary screen="Recap"><RecapScreen /></ErrorBoundary>} />
                  <Route path="/predictions"      element={<ErrorBoundary screen="Bracket"><BracketScreen /></ErrorBoundary>} />
                  <Route path="/bracket"          element={<Navigate to="/predictions" replace />} />
                  <Route path="/admin"            element={<ErrorBoundary screen="Admin"><AdminSeedScreen /></ErrorBoundary>} />
                  <Route path="/settings"                   element={<ErrorBoundary screen="Settings"><SettingsScreen /></ErrorBoundary>} />
                  <Route path="/wallet"                     element={<ErrorBoundary screen="Wallet"><WalletScreen /></ErrorBoundary>} />
                  <Route path="/bets"                      element={<ErrorBoundary screen="Bets"><BetsScreen /></ErrorBoundary>} />
                  <Route path="/challenges"                element={<OldBetsRedirect />} />
                  <Route path="/my-bets"                    element={<ErrorBoundary screen="MyBets"><MyBetsScreen /></ErrorBoundary>} />
                  {/* F1 Module */}
                  <Route path="/f1"                         element={<ErrorBoundary screen="F1Lobby"><PaddockLobbyScreen /></ErrorBoundary>} />
                  <Route path="/f1/:paddockId"              element={<ErrorBoundary screen="F1Home"><F1HomeScreen /></ErrorBoundary>} />
                  <Route path="/f1/:paddockId/picks/:round?" element={<F1PicksRedirect />} />
                  <Route path="/f1/:paddockId/season"       element={<ErrorBoundary screen="F1Season"><F1SeasonBetsScreen /></ErrorBoundary>} />
                  <Route path="/f1/:paddockId/standings"    element={<ErrorBoundary screen="F1Standings"><F1StandingsScreen /></ErrorBoundary>} />
                  <Route path="/f1/:paddockId/report"       element={<ErrorBoundary screen="F1Report"><F1ReportScreen /></ErrorBoundary>} />
                  <Route path="/f1/:paddockId/admin"        element={<ErrorBoundary screen="F1Admin"><F1AdminScreen /></ErrorBoundary>} />
                  {/* Tennis Module */}
                  <Route path="/tennis"                       element={<ErrorBoundary screen="TennisHome"><TennisHomeScreen /></ErrorBoundary>} />
                  <Route path="/tennis/box"                   element={<ErrorBoundary screen="PlayerBox"><PlayerBoxScreen /></ErrorBoundary>} />
                  <Route path="/tennis/tournament/:id"        element={<ErrorBoundary screen="TennisTournament"><TennisTournamentScreen /></ErrorBoundary>} />
                  <Route path="/tennis/leaderboard"           element={<ErrorBoundary screen="TennisLeaderboard"><TennisLeaderboardScreen /></ErrorBoundary>} />
                  <Route path="/tennis/finals"                element={<ErrorBoundary screen="TennisAtpFinals"><TennisAtpFinalsScreen /></ErrorBoundary>} />
                  <Route path="/tennis/admin"                 element={<ErrorBoundary screen="TennisAdmin"><TennisAdminScreen /></ErrorBoundary>} />
                  <Route path="/clubhouse"            element={<ErrorBoundary screen="Clubhouse"><ClubhouseScreen /></ErrorBoundary>} />
                  <Route path="/clubhouse/:circleId"  element={<ErrorBoundary screen="Clubhouse"><ClubhouseScreen /></ErrorBoundary>} />
                  <Route path="/home"                 element={<ErrorBoundary screen="Home"><HomeDashboardScreen /></ErrorBoundary>} />
                  <Route path="/trophy"           element={<ErrorBoundary screen="TrophyCabinet"><TrophyCabinetScreen /></ErrorBoundary>} />
                  <Route path="/join"                       element={<JoinRoute />} />
                  <Route path="/join-clubhouse"             element={<JoinClubhouseRoute />} />
                  <Route path="*"                           element={<ErrorBoundary screen="NotFound"><NotFoundScreen /></ErrorBoundary>} />
                </Routes>
              </AppLayout>
              </ErrorBoundary>
            </ProtectedRoute>
          }
        />
      </Routes>
      </Suspense>
    </>
  );
}

// Use HashRouter for Capacitor native builds (file:// / capacitor:// origins),
// BrowserRouter for web. CLAUDE.md specifies "hash-based for Capacitor compatibility".
const Router = isNative ? HashRouter : BrowserRouter;

export default function App() {
  return (
    <AuthProvider>
      <SportProvider>
        <ClubhouseNotifProvider>
          <ClubhouseProvider>
            <Router>
              <ToastProvider>
                <AppRoutes />
              </ToastProvider>
            </Router>
          </ClubhouseProvider>
        </ClubhouseNotifProvider>
      </SportProvider>
    </AuthProvider>
  );
}
