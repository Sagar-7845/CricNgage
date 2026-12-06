import { useEffect, useState } from 'react';

/** Layout widths: narrow below 768, mid from 768 to 1199, wide from 1200. */
export const BREAKPOINTS = { mid: 768, wide: 1200 };

export const breakpointFor = (width) => (width >= BREAKPOINTS.wide ? 'wide' : width >= BREAKPOINTS.mid ? 'mid' : 'narrow');

const read = () => (typeof window === 'undefined' ? 'narrow' : breakpointFor(window.innerWidth));

/** 'narrow' | 'mid' | 'wide', following the window width. */
export function useBreakpoint() {
  const [bp, setBp] = useState(read);
  useEffect(() => {
    const onResize = () => setBp(read());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return bp;
}
