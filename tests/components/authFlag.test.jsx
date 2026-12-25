// Which builds ask for a login. Vercel previews leave VITE_AUTH_ENABLED unset and
// used to open as the shared demo user, so nobody could sign in on them.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../../src/lib/capacitor', () => ({ isNative: false }));
vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  },
}));

async function userShownWhenFlagIs(value) {
  vi.resetModules();
  vi.stubEnv('VITE_AUTH_ENABLED', value);
  const { AuthProvider, useAuthContext } = await import('../../src/context/AuthContext');
  function Who() {
    const { user, loading } = useAuthContext();
    return <p>{loading ? 'loading' : user?.email ?? 'signed out'}</p>;
  }
  render(<AuthProvider><Who /></AuthProvider>);
}

describe('VITE_AUTH_ENABLED', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([['unset', undefined], ['empty', ''], ['true', 'true'], ['misspelled', 'flase']])(
    'asks for a login when %s', async (_label, value) => {
      await userShownWhenFlagIs(value);
      expect(await screen.findByText('signed out')).toBeInTheDocument();
    });

  it('opens as the demo user only when set to false', async () => {
    await userShownWhenFlagIs('false');
    expect(screen.getByText('demo@forzakit.app')).toBeInTheDocument();
  });
});
