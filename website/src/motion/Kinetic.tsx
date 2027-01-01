import { createElement, Fragment, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { onceVisible, onScreen, useMotion } from './motion';

/**
 * Headline text that rises word by word out of a mask as it enters the viewport.
 * The words are real DOM text, always present (crawlers, screen readers, no-JS all read it). A script only arms a
 * headline that is still below the screen; CSS moves the words (transform only), started once by an observer.
 * Wrap a phrase in *asterisks* to set it in the perforated Brukt face.
 */
type Tag = 'h1' | 'h2' | 'h3' | 'p' | 'span';

function parse(text: string): Array<{ word: string; serif: boolean }> {
  const out: Array<{ word: string; serif: boolean }> = [];
  text.split(/(\*[^*]+\*)/g).forEach((chunk) => {
    if (!chunk) return;
    const serif = chunk.startsWith('*') && chunk.endsWith('*');
    const clean = serif ? chunk.slice(1, -1) : chunk;
    clean.split(/\s+/).filter(Boolean).forEach((word) => out.push({ word, serif }));
  });
  return out;
}

interface KineticProps {
  as?: Tag;
  text: string;
  className?: string;
  id?: string;
  /** Seconds before the reveal starts (for hero choreography). */
  delay?: number;
  /** Reveal on mount instead of on scroll. */
  immediate?: boolean;
  children?: ReactNode;
}

export function Kinetic({ as = 'h2', text, className, id, delay = 0, immediate = false, children }: KineticProps) {
  const ref = useRef<HTMLElement>(null);
  const { reduced } = useMotion();

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    // Already on screen and not the hero: leave it still rather than hide what the visitor is reading.
    if (!immediate && onScreen(el)) return;
    el.classList.add('kin-armed');
    const go = () => requestAnimationFrame(() => el.classList.add('kin-in'));
    const stop = immediate ? (go(), () => {}) : onceVisible(el, go, '0px 0px -12% 0px');
    return () => {
      stop();
      el.classList.remove('kin-armed', 'kin-in');
    };
  }, [reduced, immediate, text]);

  const words = parse(text);
  const stagger = Math.min(0.05, 0.6 / Math.max(words.length, 1));
  return createElement(
    as,
    { ref, className: `${className ?? ''} kin`.trim(), id, style: { '--kd': `${delay}s`, '--ks': `${stagger}s` } as CSSProperties },
    <>
      {words.map((w, i) => (
        <Fragment key={i}>
          <span className="kw">
            <span className={`kw-i${w.serif ? ' serif' : ''}`} style={{ '--i': i } as CSSProperties}>
              {w.word}
            </span>
          </span>
          {i < words.length - 1 ? ' ' : ''}
        </Fragment>
      ))}
      {children}
    </>,
  );
}

/** Fades and lifts each [data-rise] block slightly as it enters, once. Starts from a visible state, never from nothing. */
export function useRise<T extends HTMLElement>(selector = '[data-rise]') {
  const ref = useRef<T>(null);
  const { reduced } = useMotion();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    const stops: Array<() => void> = [];
    el.querySelectorAll<HTMLElement>(selector).forEach((node) => {
      if (onScreen(node)) return;
      node.classList.add('rise-armed');
      stops.push(onceVisible(node, () => requestAnimationFrame(() => node.classList.add('rise-in'))));
    });
    return () => {
      stops.forEach((s) => s());
      el.querySelectorAll<HTMLElement>(selector).forEach((n) => n.classList.remove('rise-armed', 'rise-in'));
    };
  }, [reduced, selector]);
  return ref;
}
