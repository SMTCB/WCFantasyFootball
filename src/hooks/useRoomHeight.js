import { useEffect, useRef, useState } from 'react';

// The page lines up with the tabs (anchorRef) once, instantly, and the Room
// fills exactly the rest of the screen, so the composer sits on the bottom edge
// (owner 2026-11-21: it used to land mid-screen). Re-measured when anything above it
// changes height (the parent grows) or the viewport resizes.
// `whenMoved` is called when the manager scrolls the page; `userMoved` says it happened.
export function useRoomHeight(on, anchorRef, whenMoved) {
  const onMove = useRef(whenMoved);
  useEffect(() => { onMove.current = whenMoved; });
  const rootRef = useRef(null);
  const [fillH, setFillH] = useState(null);
  const alignTop = useRef(null);   // page offset that puts the tabs at the top
  const userMoved = useRef(false); // stop lining up once the manager scrolls the page
  useEffect(() => {
    if (!on) return undefined;
    const el = rootRef.current;
    const main = document.getElementById('main-content');
    if (!el || !main) return undefined;
    const yIn = (node) => node.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
    const anchor = anchorRef?.current;
    userMoved.current = false;
    const moved = () => { userMoved.current = true; onMove.current(); };
    main.addEventListener('wheel', moved, { passive: true });
    main.addEventListener('touchmove', moved, { passive: true });
    const measure = () => {
      // #main-content keeps room for the phone bottom nav; desktop (lg) has none
      const padB = window.matchMedia('(min-width: 1024px)').matches ? 0 : (parseFloat(getComputedStyle(main).paddingBottom) || 0);
      // Mobile top bar is sticky inside #main-content and covers the top of it
      const bar = main.querySelector(':scope > .sticky');
      const barH = bar && bar.offsetHeight && getComputedStyle(bar).display !== 'none' ? bar.offsetHeight : 0;
      const top = anchor ? yIn(anchor) - barH : 0;
      alignTop.current = anchor ? top : null;
      setFillH(Math.max(360, Math.floor(main.clientHeight - padB - (yIn(el) - top) - 8)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (el.parentElement) ro.observe(el.parentElement);
    ro.observe(main);
    return () => { ro.disconnect(); main.removeEventListener('wheel', moved); main.removeEventListener('touchmove', moved); };
  }, [on, anchorRef]);
  // After the new height is on screen the page is tall enough to line up (instant, no glide)
  useEffect(() => {
    if (fillH == null || alignTop.current == null || userMoved.current) return;
    document.getElementById('main-content')?.scrollTo({ top: alignTop.current });
  }, [fillH]);
  return { rootRef, fillH, userMoved };
}
