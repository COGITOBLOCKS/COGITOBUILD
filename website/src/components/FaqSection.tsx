import { COGITA_DOCS } from '../data/cogitaData';
import { FAQ_ITEMS } from '../data/cogitaData';
import { Kinetic } from '../motion/Kinetic';
import { ChapterHead } from './ChapterHead';
import { Icon } from './Icon';

export function FaqSection() {
  return (
    <section id="faq" data-scene="faq" className="chapter" aria-labelledby="faq-title">
      <div className="wrap">
        <ChapterHead n="10" name="Questions" aside={`${FAQ_ITEMS.length} answers`} />
        <div className="grid12 gap-y-10">
          <div className="col-span-4 lg:col-span-4">
            <div className="lg:sticky lg:top-[calc(var(--nav-h)+48px)]">
              <Kinetic as="h2" id="faq-title" className="t-h2" text="Asked, *answered.*" />
              <p className="t-small mt-6 max-w-[34ch]">Anything else is in the user guide, or ask in the open on GitHub.</p>
              <a className="link mt-2" href={COGITA_DOCS.userGuide} target="_blank" rel="noopener noreferrer">
                <span className="rule">Read the user guide</span>
                <Icon name="arrow-ur" className="ico" />
              </a>
            </div>
          </div>
          <div className="col-span-4 border-t border-[var(--line-2)] lg:col-span-8">
            {FAQ_ITEMS.map((f, i) => (
              <details key={f.q} className="qa">
                <summary>
                  <span className="t-data n">{String(i + 1).padStart(2, '0')}</span>
                  <span className="q">{f.q}</span>
                  <Icon name="plus" className="pm h-4 w-4" />
                </summary>
                <p className="t-body a">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
