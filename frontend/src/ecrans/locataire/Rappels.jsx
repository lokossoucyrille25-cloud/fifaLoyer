import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { Bouton, Etat, Interrupteur, Vide } from '../../composants/ui.jsx';
import { useAuth, useToast } from '../../contexte.jsx';
import { useDonnees } from '../../hooks.js';
import { patch, post } from '../../lib/api.js';
import { depuis } from '../../lib/format.js';
import { activerPush, desactiverPush, etatPush } from '../../lib/push.js';

const PREFERENCES_LOCATAIRE = [
  ['rappel_loyer', 'Rappel de loyer', "3 jours avant l'échéance, le jour même, et quand les pénalités commencent"],
  ['rappel_releve', 'Rappel de relevé', "À partir du 25 du mois, si un compteur n'est pas encore relevé"],
  ['nouvelle_facture', 'Nouvelle facture', 'Quand votre facture du mois est prête'],
  ['paiement_recu', 'Paiement confirmé', 'Quand votre propriétaire valide votre paiement'],
  ['email', 'Aussi par e-mail', "En plus des notifications dans l'application"],
  ['whatsapp', 'Par WhatsApp / SMS', "Reçoit aussi les alertes sur votre téléphone hors application"],
];

const PREFERENCES_PROPRIO = [
  ['paiement_recu', 'Preuves de paiement', 'Quand un locataire envoie une capture de paiement'],
  ['email', 'Aussi par e-mail', "En plus des notifications dans l'application"],
  ['whatsapp', 'Par WhatsApp / SMS', "Reçoit aussi les alertes sur votre téléphone hors application"],
];

function BlocWebPush() {
  const afficher = useToast();
  const [info, setInfo] = useState(null);
  const [occupe, setOccupe] = useState(false);

  async function rafraichir() {
    try {
      setInfo(await etatPush());
    } catch {
      setInfo({ supporte: false });
    }
  }

  useEffect(() => {
    rafraichir();
  }, []);

  if (!info) return null;
  if (!info.supporte) {
    return (
      <Interrupteur
        titre="Alertes Push sur cet appareil"
        texte="Votre navigateur actuel ne prend pas en charge les notifications Push."
        valeur={false}
        desactive
        onChange={() => {}}
      />
    );
  }

  const bloque = info.permission === 'denied';
  const actif = Boolean(info.abonneNavigateur);
  const texte = bloque
    ? "Bloqué dans votre navigateur : autorisez les notifications dans les réglages du site."
    : actif
      ? `Activé sur cet appareil (${info.nb_appareils || 1} appareil${(info.nb_appareils || 1) > 1 ? 's' : ''} abonné${(info.nb_appareils || 1) > 1 ? 's' : ''}).`
      : "Recevez les alertes sur votre écran même quand l'application est fermée.";

  async function basculer(coche) {
    if (occupe) return;
    setOccupe(true);
    try {
      if (coche) {
        await activerPush();
        afficher('Notifications Push activées sur cet appareil');
      } else {
        await desactiverPush();
        afficher('Notifications Push désactivées sur cet appareil');
      }
      await rafraichir();
    } catch (err) {
      afficher(err.message || 'Impossible de modifier les notifications Push.', 'erreur');
    } finally {
      setOccupe(false);
    }
  }

  return (
    <Interrupteur
      titre="Alertes Push sur cet appareil"
      texte={texte}
      valeur={actif}
      desactive={bloque || occupe}
      onChange={basculer}
    />
  );
}

function Preferences({ estProprio }) {
  const { utilisateur, mettreAJour } = useAuth();
  const afficher = useToast();
  const [prefs, setPrefs] = useState(utilisateur.preferences || {});
  const liste = estProprio ? PREFERENCES_PROPRIO : PREFERENCES_LOCATAIRE;

  async function changer(cle, valeur) {
    const avant = prefs;
    const apres = { ...prefs, [cle]: valeur };
    setPrefs(apres);
    try {
      const reponse = await patch('/moi/', { preferences: apres });
      mettreAJour(reponse.utilisateur);
    } catch {
      setPrefs(avant);
      afficher("Le réglage n'a pas pu être enregistré. Vérifiez votre connexion.", 'erreur');
    }
  }

  return (
    <>
      <h2 className="titre-section">{estProprio ? 'Mes préférences' : 'Mes rappels'}</h2>
      <BlocWebPush />
      {liste.map(([cle, titre, texte]) => (
        <Interrupteur
          key={cle}
          titre={titre}
          texte={
            cle === 'email' && !utilisateur.email
              ? "Ajoutez votre e-mail dans votre profil pour l'activer"
              : texte
          }
          valeur={Boolean(prefs[cle])}
          desactive={cle === 'email' && !utilisateur.email}
          onChange={(v) => changer(cle, v)}
        />
      ))}
    </>
  );
}

export default function Rappels() {
  const navigate = useNavigate();
  const { utilisateur } = useAuth();
  const estProprio = utilisateur?.role === 'proprietaire';
  const etat = useDonnees('/notifications/');

  async function ouvrir(n) {
    if (!n.lue) {
      // si on est hors ligne, on ouvre quand même : le marquage "lu" se fera une autre fois
      await post(`/notifications/${n.id}/lue/`).catch(() => {});
    }
    if (n.lien) navigate(n.lien);
    else etat.recharger();
  }

  return (
    <Ecran
      titre={estProprio ? 'Notifications' : 'Rappels et notifications'}
      retour={estProprio ? '/proprio/profil' : '/profil'}
      aide={!estProprio}
    >
      <Preferences estProprio={estProprio} />
      <div className="entre">
        <h2 className="titre-section">Notifications</h2>
        {etat.donnees?.some((n) => !n.lue) && (
          <Bouton
            variante="petit neutre"
            onClick={async () => {
              await post('/notifications/tout-lire/');
              await etat.recharger();
            }}
          >
            Tout marquer comme lu
          </Bouton>
        )}
      </div>
      <Etat etat={etat}>
        {(liste) =>
          liste.length ? (
            liste.map((n) => (
              <button
                key={n.id}
                type="button"
                className={`item-liste${n.lue ? '' : ' non-lu'}`}
                onClick={() => ouvrir(n)}
                style={{ textAlign: 'left', width: '100%' }}
              >
                <span className="plein">
                  <strong>{n.titre}</strong>
                  <span className="petit">{n.message}</span>
                  <span className="petit">{depuis(n.cree_le)}</span>
                </span>
                {!n.lue && <span className="point-non-lu" aria-label="Non lue" />}
              </button>
            ))
          ) : (
            <Vide
              titre="Aucune notification"
              texte={
                estProprio
                  ? 'Les nouveaux relevés, conflits et paiements à vérifier apparaîtront ici.'
                  : 'Vos rappels et confirmations apparaîtront ici.'
              }
            />
          )
        }
      </Etat>
    </Ecran>
  );
}
