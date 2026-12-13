import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initServiceWorker } from './updates';
import App from './App';
import './styles.css';
import './dark.css';
import { initTheme } from './theme';
import { initSelectOnFocus } from './selectOnFocus';
import { applyPrefs } from './prefs';

initTheme();
initSelectOnFocus();
applyPrefs();

// Regista o service worker para a app funcionar offline.
initServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
