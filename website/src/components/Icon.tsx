/** The handful of glyphs the site needs, drawn on a 16px grid with 1.5px strokes. */
type Name = 'arrow' | 'arrow-ur' | 'copy' | 'check' | 'plus' | 'close' | 'menu' | 'github' | 'x' | 'mail' | 'download' | 'search' | 'refresh';

const PATHS: Record<Name, string> = {
  arrow: 'M2 8h11M9 4l4 4-4 4',
  'arrow-ur': 'M4.5 11.5l7-7M5.5 4.5h6v6',
  copy: 'M5.5 5.5h7v7h-7zM3.5 10.5v-7h7',
  check: 'M3 8.5l3 3 7-7',
  plus: 'M8 2.5v11M2.5 8h11',
  close: 'M3.5 3.5l9 9M12.5 3.5l-9 9',
  menu: 'M2 5.5h12M2 10.5h12',
  mail: 'M2 3.5h12v9H2zM2 4l6 5 6-5',
  download: 'M8 2v8M4.5 6.5L8 10l3.5-3.5M2.5 13.5h11',
  search: 'M7 12A5 5 0 107 2a5 5 0 000 10zM10.5 10.5L14 14',
  refresh: 'M13 8a5 5 0 11-1.5-3.5M13 2.5v3h-3',
  github: '',
  x: '',
};

export function Icon({ name, className = 'h-4 w-4' }: { name: Name; className?: string }) {
  if (name === 'github') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
        <path d="M12 .3a12 12 0 00-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 016 0C17.3 4.6 18.3 5 18.3 5c.6 1.6.2 2.8.1 3.1.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0012 .3" />
      </svg>
    );
  }
  if (name === 'x') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
        <path d="M14.2 10.2L23 0h-2.1l-7.6 8.8L7.3 0H.3l9.1 13.3L.3 24h2l8-9.3 6.4 9.3h7zm-2.8 3.3l-.9-1.3L3.1 1.6h3.2l6 8.5.9 1.3 7.7 11.1h-3.2z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The arrow pair used inside the primary action: one leaves, one arrives, the box stays still. */
export function ActArrow() {
  return (
    <span className="arrow" aria-hidden="true">
      <Icon name="arrow-ur" className="h-4 w-4" />
      <Icon name="arrow-ur" className="h-4 w-4" />
    </span>
  );
}
