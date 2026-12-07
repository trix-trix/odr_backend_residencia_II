import { useEffect, useRef, useState } from 'react';

const STORAGE_KEY = 'odr-sidebar';
const FINE_POINTER = '(hover: hover) and (pointer: fine)';

/** The pinned choice is the only thing persisted; hovering a collapsed sidebar is a preview. */
export function useSidebarState() {
  const [pinned, setPinned] = useState(() => localStorage.getItem(STORAGE_KEY) !== 'collapsed');
  const [hovering, setHovering] = useState(false);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function toggle() {
    window.clearTimeout(timer.current);
    setHovering(false);
    localStorage.setItem(STORAGE_KEY, pinned ? 'collapsed' : 'expanded');
    setPinned(!pinned);
  }

  function hover(inside: boolean, pointerType: string) {
    window.clearTimeout(timer.current);
    if (inside && (pinned || pointerType === 'touch' || !window.matchMedia(FINE_POINTER).matches)) {
      return;
    }
    // A short wait, so crossing the edge by accident neither opens nor closes it.
    timer.current = window.setTimeout(() => setHovering(inside), inside ? 130 : 150);
  }

  const overlay = !pinned && hovering;
  return { pinned, overlay, expanded: pinned || overlay, toggle, hover };
}
