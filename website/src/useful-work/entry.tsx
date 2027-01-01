import { renderToStaticMarkup } from 'react-dom/server';
import { UsefulWorkPage } from './UsefulWorkPage';

/** Prerender /useful-work to plain HTML. It ships no script: nothing on it needs one. */
export function renderUsefulWork(): string {
  return renderToStaticMarkup(<UsefulWorkPage />);
}
