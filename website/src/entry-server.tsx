import { renderToString } from 'react-dom/server';
import App from './App';

/** Prerender: the homepage as static HTML, so every word is there before (and without) JavaScript. */
export function render(): string {
  return renderToString(<App />);
}

export { renderUsefulWork } from './useful-work/entry';
