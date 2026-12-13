/** The running head of every chapter: index, name, a hairline to the margin, and an aside. */
export function ChapterHead({ n, name, aside }: { n: string; name: string; aside?: string }) {
  return (
    <div className="chapter-head" aria-hidden="true">
      <span className="num">{n}</span>
      <span className="name">{name}</span>
      {aside && <span className="aside hidden md:inline">{aside}</span>}
    </div>
  );
}
