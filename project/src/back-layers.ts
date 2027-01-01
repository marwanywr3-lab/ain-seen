/** What the back button needs of the browser, so the rules can be tested without one. */
export interface Trail {
  /** Whether the present history entry is the one added for open windows. */
  onLayer: () => boolean;
  href: () => string;
  push: () => void;
  back: () => void;
  later: (work: () => void) => void;
}
/**
 * While any window is open, one extra history entry stands for them: going back closes the top window
 * instead of leaving the page. Windows closed by their own buttons take the entry away again.
 */
export function backLayers(trail: Trail) {
  const open: { close: () => void }[] = [];
  let href = "", leaving = false;
  const mark = () => {
    if (leaving || trail.onLayer()) return;
    trail.push();
    href = trail.href();
  };
  return {
    add(close: () => void): () => void {
      const layer = { close };
      open.push(layer);
      mark();
      return () => {
        const at = open.indexOf(layer);
        if (at >= 0) open.splice(at, 1);
        // Another window may open in the same moment; it then keeps the entry.
        trail.later(() => {
          if (open.length || leaving || !trail.onLayer()) return;
          leaving = true;
          trail.back();
        });
      };
    },
    /** The browser moved to another entry. */
    moved(): void {
      if (leaving) {
        leaving = false;
        if (open.length) mark();
        return;
      }
      if (trail.onLayer()) {
        // An entry left behind by a window that closed when a link was followed: pass over it.
        if (!open.length) trail.back();
        return;
      }
      // A link inside a window leads to another page; that is not the back button.
      if (!open.length || trail.href() !== href) return;
      open.pop()!.close();
      if (open.length) mark();
    },
  };
}
