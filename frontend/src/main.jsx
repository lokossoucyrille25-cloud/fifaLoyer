import '@fontsource-variable/plus-jakarta-sans';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import Application from './Application.jsx';
import InstallPwa from './composants/InstallPwa.jsx';
import { Fournisseurs } from './contexte.jsx';
import './styles.css';

registerSW({
  immediate: true,
  onNeedRefresh() {
    // Proposer la mise à jour au prochain rechargement (géré par autoUpdate)
  },
  onOfflineReady() {
    // L'appli est prête pour le mode hors ligne
    console.info('[PWA] Prête pour le mode hors ligne.');
  },
});

const baseRouter = (import.meta.env.BASE_URL || '/').replace(/\/$/, '') || '/';

createRoot(document.getElementById('racine')).render(
  <StrictMode>
    <BrowserRouter basename={baseRouter === '/' ? undefined : baseRouter}>
      <Fournisseurs>
        {/* Bannière d'installation PWA (Android natif + guide iOS) */}
        <InstallPwa />
        <div className="appli">
          <Application />
        </div>
      </Fournisseurs>
    </BrowserRouter>
  </StrictMode>,
);
