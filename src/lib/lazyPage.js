import { lazy } from 'react';

const RELOADED_AT = 'pageReloadedAt';

/** One reload a minute at most, so a page that stays away cannot keep the app reloading. */
function mayReload() {
  try {
    if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(RELOADED_AT) ?? 0) < 60_000) return false;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    return true;
  } catch {
    return false; // no storage, so no way to know that it was tried already
  }
}

async function load(getPage) {
  try {
    return await getPage();
  } catch {
    // A connection that dropped for a moment, or somebody who is already leaving this page.
    await new Promise(done => setTimeout(done, 500));
  }
  try {
    return await getPage();
  } catch (error) {
    // After a release the old files are gone. The address stays, so a reload opens the same page in the new version.
    if (!mayReload()) throw error;
    window.location.reload();
    return new Promise(() => {});
  }
}

/** React's `lazy` for a part of the app with a file of its own, which can fail to arrive. */
export function lazyPage(getPage) {
  return lazy(() => load(getPage));
}
