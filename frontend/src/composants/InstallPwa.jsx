/**
 * InstallPwa.jsx
 *
 * Affiche un bandeau d'installation PWA adapté à la plateforme :
 *  - Android / Chrome / Edge  → utilise l'événement natif `beforeinstallprompt`
 *  - iOS / Safari             → guide l'utilisateur (Partager → Sur l'écran d'accueil)
 *
 * Se masque automatiquement une fois l'appli installée (`standalone`) ou
 * après que l'utilisateur ait cliqué "Plus tard" (cookie sessionStorage).
 */
import { useEffect, useState } from 'react';

/** Détecte si l'appli tourne déjà en mode standalone (installée) */
function estInstalle() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

/** Détecte Safari iOS */
function estIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
}

/** Détecte Safari (pas Chrome/Firefox sur iOS) */
function estSafari() {
  return /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
}

/** Détecte un appareil mobile / tablette */
function estMobile() {
  return /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);
}

export default function InstallPwa() {
  const [promptDifere, setPromptDifere] = useState(null); // Android : événement natif
  const [afficherIos, setAfficherIos] = useState(false);   // iOS : guide manuel
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Déjà installé ou refusé ce coup-ci → rien à faire
    if (estInstalle()) return;
    if (sessionStorage.getItem('pwa-ignore')) return;

    // Android/Chrome/Edge : on intercepte l'événement natif
    const surPrompt = (e) => {
      e.preventDefault();
      setPromptDifere(e);
      setVisible(true);
    };
    window.addEventListener('beforeinstallprompt', surPrompt);

    // iOS Safari : on affiche un guide manuellement
    if (estIos() && estSafari()) {
      setAfficherIos(true);
      setVisible(true);
    }

    // Quand l'appli est installée depuis une autre source, masquer
    const surInstall = () => setVisible(false);
    window.addEventListener('appinstalled', surInstall);

    return () => {
      window.removeEventListener('beforeinstallprompt', surPrompt);
      window.removeEventListener('appinstalled', surInstall);
    };
  }, []);

  if (!visible) return null;

  const ignorer = () => {
    sessionStorage.setItem('pwa-ignore', '1');
    setVisible(false);
  };

  const installer = async () => {
    if (!promptDifere) return;
    promptDifere.prompt();
    const { outcome } = await promptDifere.userChoice;
    if (outcome === 'accepted') setVisible(false);
    setPromptDifere(null);
  };

  /* iOS : guide "Partager → Sur l'écran d'accueil" */
  if (afficherIos) {
    return (
      <div className="bandeau-install" role="complementary" aria-label="Installer l'application">
        <div className="bandeau-install-interieur">
          <span className="bandeau-install-texte">
            📲 Installez <strong>fifaLoyer</strong> : appuyez sur{' '}
            <span className="ios-partage">⬆️</span> puis{' '}
            <em>« Sur l'écran d'accueil »</em>
          </span>
          <button className="bandeau-install-fermer" onClick={ignorer} aria-label="Fermer">
            ✕
          </button>
        </div>
      </div>
    );
  }

  /* Android / Chrome / Edge (mobile et ordinateur) : bannière native différée */
  return (
    <div className="bandeau-install" role="complementary" aria-label="Installer l'application">
      <div className="bandeau-install-interieur">
        <img src={`${import.meta.env.BASE_URL || '/app/'}icones/icone-96.png`} alt="" className="logo-mini" />
        <span className="bandeau-install-texte">
          {estMobile()
            ? <>Installez <strong>fifaLoyer</strong> sur votre téléphone</>
            : <>Installez l'application <strong>fifaLoyer</strong> sur votre ordinateur</>}
        </span>
        <button className="bouton petit ambre" style={{ flex: 'none', height: 36 }} onClick={installer}>
          Installer
        </button>
        <button className="bandeau-install-fermer" onClick={ignorer} aria-label="Plus tard">
          ✕
        </button>
      </div>
    </div>
  );
}
