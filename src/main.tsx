import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initServiceWorker } from './updates';
import App from './App';
import './styles.css';
import './dark.css';
import { initTheme } from './theme';
import { initSelectOnFocus } from './selectOnFocus';
import { applyPrefs } from './prefs';
import { getLang } from './i18n';

document.documentElement.lang = getLang() === 'en' ? 'en' : 'pt-PT';
initTheme();
initSelectOnFocus();
applyPrefs();

// Depois de rodar o iPhone/iPad, repõe a página no topo (o iOS pode deixá-la deslocada).
const resetScroll = () => { if (window.scrollX || window.scrollY) window.scrollTo(0, 0); };
window.addEventListener('orientationchange', () => setTimeout(resetScroll, 300));
window.addEventListener('resize', resetScroll);
window.visualViewport?.addEventListener('resize', resetScroll);

// Regista o service worker para a app funcionar offline.
initServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
