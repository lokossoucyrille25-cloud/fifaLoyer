import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../contexte.jsx';
import { recupererFichier } from '../lib/api.js';
import { infoStatut } from '../lib/statuts.js';
import { IcImage } from './icones.jsx';

export function Rond() {
  return <span className="rond" aria-hidden="true" />;
}

// Un bouton réagit tout de suite : il se bloque et affiche un indicateur
// pendant que l'action (promesse) tourne, et l'erreur éventuelle sort en message.
export function Bouton({ variante = 'primaire', to, href, onClick, desactive, enCours, children, ...reste }) {
  const [attente, setAttente] = useState(false);
  const afficher = useToast();
  const classes = `bouton ${variante}${desactive ? ' desactive' : ''}`;

  // lien vers l'extérieur (WhatsApp, par exemple)
  if (href && !desactive) {
    return (
      <a href={href} className={classes} target="_blank" rel="noopener noreferrer" {...reste}>
        {children}
      </a>
    );
  }

  if (to && !desactive) {
    return (
      <Link to={to} className={classes} {...reste}>
        {children}
      </Link>
    );
  }

  async function clic(evenement) {
    if (attente || desactive || !onClick) return;
    const suite = onClick(evenement);
    if (suite && typeof suite.then === 'function') {
      setAttente(true);
      try {
        await suite;
      } catch (erreur) {
        afficher(erreur.message || 'Une erreur est survenue.', 'erreur');
      } finally {
        setAttente(false);
      }
    }
  }

  const occupe = attente || enCours;
  return (
    <button type="button" className={classes} onClick={clic} disabled={desactive || occupe} {...reste}>
      {occupe && <Rond />}
      {children}
    </button>
  );
}

export function Pastille({ statut, libelle, ton }) {
  const info = infoStatut(statut);
  return <span className={`pastille ${ton || info.ton}`}>{libelle || info.libelle}</span>;
}

export const Carte = ({ children, className = '', ...reste }) => (
  <div className={`carte ${className}`} {...reste}>
    {children}
  </div>
);

export function LigneInfo({ libelle, valeur, fort, ton }) {
  return (
    <div className={`ligne-info${fort ? ' fort' : ''}`}>
      <span className="libelle">{libelle}</span>
      <span className={`valeur ${ton || ''}`}>{valeur}</span>
    </div>
  );
}

export function Champ({ libelle, aide, erreur, ...reste }) {
  return (
    <label className="champ">
      <span>{libelle}</span>
      <input {...reste} aria-invalid={erreur ? 'true' : undefined} />
      {aide && !erreur && <small>{aide}</small>}
      {erreur && <small className="erreur">{erreur}</small>}
    </label>
  );
}

export function Onglets({ options, valeur, onChange, etiquette }) {
  return (
    <div className="onglets" role="tablist" aria-label={etiquette}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={valeur === o.id}
          className={`chip${valeur === o.id ? ' actif' : ''}`}
          onClick={() => onChange(o.id)}
        >
          {o.libelle}
        </button>
      ))}
    </div>
  );
}

export function Interrupteur({ titre, texte, valeur, desactive, onChange }) {
  return (
    <label className="interrupteur">
      <span className="plein">
        <strong>{titre}</strong>
        {texte && <span className="petit">{texte}</span>}
      </span>
      <input type="checkbox" checked={valeur} disabled={desactive} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function Avatar({ texte }) {
  return (
    <div className="avatar" aria-hidden="true">
      {texte}
    </div>
  );
}

export function Squelettes({ n = 3, hauteur = 88 }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="squelette" style={{ height: hauteur }} />
      ))}
    </>
  );
}

export function EtatErreur({ message, onRecharger }) {
  return (
    <Carte>
      <strong>Impossible d'afficher cet écran</strong>
      <span className="discret">{message}</span>
      {onRecharger && (
        <Bouton variante="secondaire" onClick={onRecharger}>
          Réessayer
        </Bouton>
      )}
    </Carte>
  );
}

export function Vide({ titre, texte }) {
  return (
    <div className="vide">
      <strong>{titre}</strong>
      {texte && <span>{texte}</span>}
    </div>
  );
}

// Les photos sont protégées : on les charge avec le jeton, puis on les affiche
export function ImageProtegee({ chemin, alt }) {
  const [url, setUrl] = useState(null);
  const [erreur, setErreur] = useState(false);
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    let objet;
    let fini = false;
    setUrl(null);
    setErreur(false);
    recupererFichier(chemin)
      .then((blob) => {
        if (fini) return;
        objet = URL.createObjectURL(blob);
        setUrl(objet);
      })
      .catch(() => !fini && setErreur(true));
    return () => {
      fini = true;
      if (objet) URL.revokeObjectURL(objet);
    };
  }, [chemin]);

  if (erreur) {
    return (
      <div className="image-vide">
        <IcImage />
        <span>Photo indisponible pour le moment</span>
      </div>
    );
  }
  if (!url) return <div className="squelette" style={{ height: 200 }} />;
  return (
    <>
      <button type="button" className="image-bouton" onClick={() => setZoom(true)} aria-label="Agrandir la photo">
        <img src={url} alt={alt} />
      </button>
      {zoom && (
        <button type="button" className="zoom" onClick={() => setZoom(false)} aria-label="Fermer la photo">
          <img src={url} alt={alt} />
        </button>
      )}
    </>
  );
}

export function Feuille({ titre, onFermer, children }) {
  return (
    <div className="fond-feuille" onClick={onFermer} role="presentation">
      <div className="feuille" role="dialog" aria-modal="true" aria-label={titre} onClick={(e) => e.stopPropagation()}>
        <h2>{titre}</h2>
        {children}
      </div>
    </div>
  );
}

// Affiche la donnée dès qu'on en a une (même ancienne, gardée sur le téléphone)
export function Etat({ etat, squelettes, children }) {
  if (etat.donnees) return children(etat.donnees);
  if (etat.erreur) return <EtatErreur message={etat.erreur} onRecharger={etat.recharger} />;
  if (etat.horsLigne) {
    return (
      <Vide
        titre="Pas encore de données sur ce téléphone"
        texte="Ouvrez cet écran une fois avec du réseau : il sera ensuite disponible hors connexion."
      />
    );
  }
  return squelettes || <Squelettes />;
}
