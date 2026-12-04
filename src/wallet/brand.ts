// Terminal branding for Cogito (crimson #CF0348 from the logo).

const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const rgb = (r: number, g: number, b: number) => (s: string) => (tty ? `\x1b[38;2;${r};${g};${b}m${s}\x1b[0m` : s);

export const crimson = rgb(232, 23, 93);
export const muted = rgb(139, 150, 163);
export const ok = rgb(110, 231, 160);
export const bad = rgb(255, 123, 123);
export const bold = (s: string) => (tty ? `\x1b[1m${s}\x1b[22m` : s);

export function banner(subtitle = 'post-quantum wallet'): string {
  return `${crimson(bold('<Cogito>'))} ${muted(`· ${subtitle} · Cogito, ergo sum.`)}`;
}
