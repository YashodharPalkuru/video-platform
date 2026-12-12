import '@studio/monodot-react/fonts/fonts.css';
import '@studio/monodot-react/tokens.css';
import '@studio/monodot-react/monodot.css';
import './studio.css';
import {createRoot} from 'react-dom/client';
import {ToastProvider} from '@studio/monodot-react';
import {App} from './App';
import {ConfirmProvider} from './parts/Confirm';

createRoot(document.getElementById('root')!).render(<ToastProvider><ConfirmProvider><App /></ConfirmProvider></ToastProvider>);
