// Saves an edition: one per day for each league and Clubhouse.
import type { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { today } from './when.ts';
import { type Generated, str } from './groq.ts';

export async function writeLeagueEdition(
  sb: ReturnType<typeof createClient>,
  leagueId: string,
  generated: Generated,
  rawInput: Record<string, unknown>,
  isManual: boolean
) {
  const editionDate = today();
  const { data: existing } = await sb.from('frontpage_editions').select('id, edition_number').eq('league_id', leagueId).eq('edition_date', editionDate).maybeSingle();

  const payload = {
    headline: str(generated.headline), deck: str(generated.deck),
    hot_take: str(generated.hot_take), wooden_spoon: str(generated.wooden_spoon),
    transfer_rumour: str(generated.transfer_rumour), raw_input: rawInput,
    is_manual: isManual, generated_at: new Date().toISOString(),
  };

  if (existing) {
    await sb.from('frontpage_editions').update(payload).eq('id', existing.id);
  } else {
    const { count } = await sb.from('frontpage_editions').select('*', { count: 'exact', head: true }).eq('league_id', leagueId);
    await sb.from('frontpage_editions').insert({ league_id: leagueId, edition_date: editionDate, edition_number: (count ?? 0) + 1, ...payload });
  }
}

export async function writeCircleEdition(
  sb: ReturnType<typeof createClient>,
  circleId: string,
  generated: Generated,
  rawInput: Record<string, unknown>,
  isManual: boolean
) {
  const editionDate = today();
  const { data: existing } = await sb.from('frontpage_editions').select('id, edition_number').eq('circle_id', circleId).eq('edition_date', editionDate).maybeSingle();

  // The extra Portuguese sections have no columns of their own; they ride in raw_input.ai.
  const movers = Array.isArray(generated.movers)
    ? (generated.movers as { name?: unknown; line?: unknown }[])
        .map(m => ({ name: str(m?.name), line: str(m?.line) }))
        .filter((m): m is { name: string; line: string } => !!m.name && !!m.line)
        .slice(0, 5)
    : [];
  const ai = { round_recap: str(generated.round_recap), movers, bets_take: str(generated.bets_take) };

  const payload = {
    headline: str(generated.headline), deck: str(generated.deck),
    hot_take: str(generated.hot_take), wooden_spoon: str(generated.wooden_spoon),
    transfer_rumour: str(generated.transfer_rumour), raw_input: { ...rawInput, ai },
    is_manual: isManual, generated_at: new Date().toISOString(),
  };

  if (existing) {
    await sb.from('frontpage_editions').update(payload).eq('id', existing.id);
  } else {
    const { count } = await sb.from('frontpage_editions').select('*', { count: 'exact', head: true }).eq('circle_id', circleId);
    await sb.from('frontpage_editions').insert({ circle_id: circleId, edition_date: editionDate, edition_number: (count ?? 0) + 1, ...payload });
  }
}
