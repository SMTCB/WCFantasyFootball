import { useCallback, useMemo } from 'react';
import { useClubhouseContext } from '../context/ClubhouseContext';
import { useAllBets } from './useAllBets';
import { useChallengeLiveTotals } from './useChallengeLiveTotals';
import { useChallenges } from './useChallenges';
import { useGroupBets } from './useGroupBets';
import { useOneTap } from './useOneTap';
import { betLists, duelRecord } from '../lib/betList';

// Every bet of mine, in all my Clubhouses, sorted into the lists of the Bets screen.
export function useBetsScreen(user) {
  const userId = user?.id;
  const club = useClubhouseContext();
  const circles = useMemo(() => (club.myCircles ?? []).filter(c => !c.archived), [club.myCircles]);
  const circleIds = useMemo(() => circles.map(c => c.id), [circles]);
  const bettingIds = useMemo(() => circles.filter(c => c.p2p_betting_enabled).map(c => c.id), [circles]);
  const isOwnerOf = useCallback(id => circles.some(c => c.id === id && c.role === 'owner'), [circles]);
  const clubName = useCallback(id => circles.find(c => c.id === id)?.name, [circles]);

  const duels = useChallenges(userId, null, { openCircleIds: circleIds });
  const groups = useGroupBets(userId, bettingIds);
  const all = useAllBets(duels, groups, { isOwner: isOwnerOf, userId });
  const { has: oneTap, ready: oneTapReady } = useOneTap(userId);
  const { totals } = useChallengeLiveTotals(duels.challenges, userId);
  const myName = user?.user_metadata?.username;

  return {
    circles, bettingIds, clubName, duels, groups, totals,
    activeCircleId: club.activeCircleId,
    lists: useMemo(() => betLists(all, { userId, myName, totals, clubName, isOwnerOf, oneTap }), [all, userId, myName, totals, clubName, isOwnerOf, oneTap]),
    oneTap, oneTapReady,
    record: useMemo(() => duelRecord(all.history, userId), [all.history, userId]),
    clubs: { loading: club.loading, failed: !!club.error && !circles.length, retry: club.refresh },
    loading: all.loading,
    failed: !!(duels.error || groups.error),
    retry: () => Promise.all([duels.refetch(), groups.refetch()]),
  };
}
