import './studio.css';
import {createRoot} from 'react-dom/client';
import {App} from './App';

createRoot(document.getElementById('root')!).render(<App />);

// Installable app: the service worker only works on https or localhost (Tailscale serve gives https).
if ('serviceWorker' in navigator && window.isSecureContext && location.port !== '5173') {
  // A tapped notification: the service worker says which video to show.
  navigator.serviceWorker.addEventListener('message', (e) => { if (typeof e.data?.open === 'string') location.hash = e.data.open; });
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* the app works without it */ }); });
}
