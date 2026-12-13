import { createElement, Fragment, useLayoutEffect, useRef, type ReactNode } from 'react';
import { DUR, EASE, gsap, useMotion } from './motion';

/**
 * Headline text that rises word by word out of a mask as it enters the viewport.
 * The words are real DOM text, always present (crawlers, screen readers, no-JS all read it);
 * JavaScript only offsets them before the reveal. Wrap a phrase in *asterisks* to set it in the
 * serif italic voice: in this system the serif is the human thought, the grotesk is the machine.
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
    const words = el.querySelectorAll<HTMLElement>('.kw-i');
    const ctx = gsap.context(() => {
      gsap.from(words, {
        yPercent: 140,
        rotate: 2.5,
        duration: DUR.reveal,
        ease: EASE.out,
        stagger: Math.min(0.05, 0.6 / Math.max(words.length, 1)),
        delay,
        scrollTrigger: immediate ? undefined : { trigger: el, start: 'top 88%', once: true },
      });
    }, el);
    return () => ctx.revert();
  }, [reduced, delay, immediate, text]);

  const words = parse(text);
  return createElement(
    as,
    { ref, className, id },
    <>
      {words.map((w, i) => (
        <Fragment key={i}>
          <span className="kw">
            <span className={`kw-i${w.serif ? ' serif' : ''}`}>{w.word}</span>
          </span>
          {i < words.length - 1 ? ' ' : ''}
        </Fragment>
      ))}
      {children}
    </>,
  );
}

/** Fades and lifts a block slightly as it enters. Starts from a visible state, never from nothing. */
export function useRise<T extends HTMLElement>(selector = '[data-rise]') {
  const ref = useRef<T>(null);
  const { reduced } = useMotion();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    const ctx = gsap.context(() => {
      el.querySelectorAll<HTMLElement>(selector).forEach((node) => {
        gsap.from(node, {
          y: 36,
          opacity: 0.25,
          duration: DUR.reveal,
          ease: EASE.out,
          scrollTrigger: { trigger: node, start: 'top 90%', once: true },
        });
      });
    }, el);
    return () => ctx.revert();
  }, [reduced, selector]);
  return ref;
}
