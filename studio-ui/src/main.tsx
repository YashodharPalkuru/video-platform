import '@primer/primitives/dist/css/primitives.css';
import '@primer/primitives/dist/css/functional/themes/light.css';
import '@primer/primitives/dist/css/functional/themes/dark.css';
import './studio.css';
import {createRoot} from 'react-dom/client';
import {StudioTheme, ToastProvider} from './ui';
import {App} from './App';
import {ConfirmProvider} from './parts/Confirm';

createRoot(document.getElementById('root')!).render(<StudioTheme><ToastProvider><ConfirmProvider><App /></ConfirmProvider></ToastProvider></StudioTheme>);

// Installable app: the service worker only works on https or localhost (Tailscale serve gives https; --lan is plain http,
// where the page still works and iOS "Add to Home Screen" still opens it as an app).
if ('serviceWorker' in navigator && window.isSecureContext && location.port !== '5173') { // not under vite dev
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* the app works without it */ }); });
}
