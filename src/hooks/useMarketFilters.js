import { useState } from 'react';
import { PRICE_CEILING } from '../lib/marketFilters';
import { DEFAULT_MARKET_SORT, isMarketSort } from '../lib/marketSort';

const EVERYONE = {
  position: 'ALL', search: '', clubs: [], priceMin: 0, priceMax: PRICE_CEILING,
  signable: false, hideOut: false, hideTaken: false, minPoints: 0,
};
// These are remembered on this device, the others last as long as the market is open.
const KEYS = { position: 'market_filterPos', search: 'market_searchQuery', signable: 'market_affordable', sort: 'market_sort' };

const read  = key => { try { return localStorage.getItem(KEYS[key]); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(KEYS[key], value); } catch { /* storage blocked: it still works for this visit */ } };

/**
 * What I am looking for in the market. `initialPos`: I came to replace someone in that position,
 * so an old search must not hide the candidates.
 */
export function useMarketFilters(initialPos) {
  const [filters, setFilters] = useState(() => {
    const sort = read('sort');
    return {
      ...EVERYONE,
      position: initialPos || read('position') || 'ALL',
      search:   initialPos ? '' : read('search') || '',
      signable: read('signable') === '1',
      sort:     isMarketSort(sort) ? sort : DEFAULT_MARKET_SORT,
    };
  });
  const change = (next) => {
    setFilters(f => ({ ...f, ...next }));
    for (const key of Object.keys(next)) if (key in KEYS) write(key, key === 'signable' ? (next[key] ? '1' : '0') : next[key]);
  };
  return { filters, change, showEveryone: () => change(EVERYONE) };
}
