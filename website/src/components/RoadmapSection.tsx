import { CheckCircle2, Clock, Cog, ExternalLink } from 'lucide-react';
import { COGITA_PAGES, ROADMAP_STAGES, type RoadmapStage } from '../data/cogitaData';

function StageStatus({ status, label }: { status: RoadmapStage['status']; label: string }) {
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--cg-good)]">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'in_progress') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--cg-warn)]">
        <Cog className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--cg-muted)]">
      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function RoadmapSection() {
  return (
    <section id="roadmap" className="mx-auto max-w-[1320px] px-4 py-16 sm:px-6 lg:py-24">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="max-w-2xl">
          <p className="cg-eyebrow">
            Technology Roadmap
          </p>
          <h2 className="text-balance mt-4 text-[1.9rem] font-extrabold leading-[1.08] tracking-tight text-[var(--cg-text)] sm:text-5xl">
            Testnet first. Mainnet only after audits.
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[var(--cg-muted)]">
            Transparent progression from live post-quantum testnet to
            multi-validator decentralization and externally audited mainnet
            launch.
          </p>
        </div>

        <a
          href={COGITA_PAGES.roadmap}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[42px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] backdrop-blur-xl px-4 py-2 text-xs font-semibold text-[var(--cg-text)] transition-colors hover:border-[#e8175d]/60"
        >
          <span>See Full Roadmap</span>
          <ExternalLink className="h-3.5 w-3.5 text-[#e8175d]" aria-hidden="true" />
        </a>
      </div>

      <div className="relative mt-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-7 right-0 left-0 hidden h-[2px] bg-gradient-to-r from-[var(--cg-good)] via-[var(--cg-warn)]/70 to-[var(--cg-line)] lg:block"
        />

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {ROADMAP_STAGES.map((stage) => (
            <article
              key={stage.id}
              className="cg-surface relative flex flex-col rounded-xl p-5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--cg-line)] pb-3">
                <span className="font-mono text-xs text-[var(--cg-muted)]">
                  {stage.phase}
                </span>
                <StageStatus status={stage.status} label={stage.statusLabel} />
              </div>

              <h3 className="mt-4 text-lg font-bold text-[var(--cg-text)]">
                {stage.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--cg-muted)]">
                {stage.summary}
              </p>

              <ul className="mt-4 space-y-2 border-t border-[var(--cg-line)] pt-4 text-sm text-[var(--cg-text-soft)]">
                {stage.items.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-xs leading-relaxed">
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                        stage.status === 'completed'
                          ? 'bg-[var(--cg-good)]'
                          : stage.status === 'in_progress'
                            ? 'bg-[var(--cg-warn)]'
                            : 'bg-[var(--cg-muted)]'
                      }`}
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
