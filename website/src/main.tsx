import { createRoot, hydrateRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const root = document.getElementById('root')!;
// The build prerenders the page into #root (scripts/prerender.mjs); hydrate it when it is there.
if (root.firstElementChild) hydrateRoot(root, <App />);
else createRoot(root).render(<App />);
