import { useEffect, useRef, useState } from 'react';
import { formatBytes } from '../lib/formatters';

interface AnimatedBytesProps {
  bytes: number;
  className?: string;
}

export function AnimatedBytes({ bytes, className }: AnimatedBytesProps) {
  const [display, setDisplay] = useState(bytes);
  const prevRef = useRef(bytes);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const from = prevRef.current;
    const to = bytes;
    if (from === to) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplay(to);
      prevRef.current = to;
      return;
    }

    const duration = 260;
    const start = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + (to - from) * eased);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        prevRef.current = to;
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [bytes]);

  return <span className={`tabular-nums ${className ?? ''}`}>{formatBytes(display)}</span>;
}
