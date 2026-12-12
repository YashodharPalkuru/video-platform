import '@primer/primitives/dist/css/primitives.css';
import '@primer/primitives/dist/css/functional/themes/light.css';
import '@primer/primitives/dist/css/functional/themes/dark.css';
import './studio.css';
import {createRoot} from 'react-dom/client';
import {StudioTheme, ToastProvider} from './ui';
import {App} from './App';
import {ConfirmProvider} from './parts/Confirm';

createRoot(document.getElementById('root')!).render(<StudioTheme><ToastProvider><ConfirmProvider><App /></ConfirmProvider></ToastProvider></StudioTheme>);
