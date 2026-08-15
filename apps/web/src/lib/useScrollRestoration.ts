import { useEffect, useLayoutEffect, useRef } from 'react';

/**
 * Put a list back where you left it.
 *
 * Opening a movie unmounts the list, so returning to it would otherwise start
 * at the top — which means scrolling back through the whole shelf every time
 * you glance at something. React Router only ships `<ScrollRestoration />` for
 * data routers, and this app uses a plain `<Routes>` tree, so the position is
 * kept per tab under an explicit key.
 *
 * The restore runs in a layout effect, before paint, so the list does not
 * visibly jump.
 */
export function useScrollRestoration(key: string): void {
  const storageKey = `physical-movies.scroll.${key}`;
  const restored = useRef(false);

  useLayoutEffect(() => {
    restored.current = false;
    try {
      const saved = Number(window.sessionStorage.getItem(storageKey));
      if (Number.isFinite(saved) && saved > 0) window.scrollTo(0, saved);
    } catch {
      // A browser that refuses session storage simply starts at the top.
    }
    restored.current = true;
  }, [storageKey]);

  useEffect(() => {
    const save = () => {
      // Ignore the browser's own reset to 0 as the screen unmounts.
      if (!restored.current) return;
      try {
        window.sessionStorage.setItem(storageKey, String(window.scrollY));
      } catch {
        // Not worth failing over.
      }
    };

    window.addEventListener('scroll', save, { passive: true });
    return () => {
      save();
      window.removeEventListener('scroll', save);
    };
  }, [storageKey]);
}
