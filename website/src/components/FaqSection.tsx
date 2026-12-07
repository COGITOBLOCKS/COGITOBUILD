import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { FAQ_ITEMS } from '../data/cogitaData';

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="cg-band relative py-16 lg:py-24"
    >
      <div className="mx-auto max-w-[1320px] px-4 sm:px-6">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="cg-eyebrow">
              FAQ
            </p>
            <h2 className="text-balance mt-4 text-[1.9rem] font-extrabold leading-[1.08] tracking-tight text-[var(--cg-text)] sm:text-5xl">
              Questions &amp; Technical Clarity
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--cg-muted)]">
              Answers grounded directly in Cogita Chain’s documentation covering
              Proof of Thought, ML-DSA-87 post-quantum security, key isolation,
              referrals, and mainnet readiness.
            </p>
          </div>

          <div className="divide-y divide-[var(--cg-line)] border-y border-[var(--cg-line)] lg:col-span-8">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openIndex === idx;
              return (
                <div key={item.q} className="py-1">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIndex(isOpen ? null : idx)}
                    className="flex min-h-[52px] w-full items-center justify-between gap-4 py-3.5 text-left text-base font-semibold text-[var(--cg-text)] transition-colors hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8175d]"
                  >
                    <span>{item.q}</span>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] backdrop-blur-xl text-[#e8175d]">
                      {isOpen ? (
                        <Minus className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="pb-4 pr-10 text-sm leading-relaxed text-[var(--cg-text-soft)]">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
