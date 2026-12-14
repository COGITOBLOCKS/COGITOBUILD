/** The live block hash in miniature: 16 columns from the first 16 hex digits. It changes with every
 *  block, the same picture the lattice draws at full size in its "seed" stage. */
export function HashGlyph({ hash, className = '' }: { hash: string | null | undefined; className?: string }) {
  const hex = hash && /^[0-9a-f]{16}/i.test(hash) ? hash.slice(0, 16) : '0000000000000000';
  return (
    <span className={`hashglyph ${className}`} aria-hidden="true">
      {hex.split('').map((c, i) => {
        const v = parseInt(c, 16);
        return <i key={i} className={v === 15 ? 'hot' : undefined} style={{ height: `${2 + (v / 15) * 12}px` }} />;
      })}
    </span>
  );
}
