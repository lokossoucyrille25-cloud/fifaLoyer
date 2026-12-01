import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcCoche, IcImage } from '../../composants/icones.jsx';
import { Bouton, Carte, Etat, ImageProtegee, LigneInfo } from '../../composants/ui.jsx';
import { useToast } from '../../contexte.jsx';
import { useDonnees } from '../../hooks.js';
import { envoyerFormulaire, post } from '../../lib/api.js';
import { afficherTel, fcfa, moisAnnee } from '../../lib/format.js';
import { reduire } from '../../lib/image.js';

// Où en est le paiement, du point de vue du locataire
function etape(p) {
  if (p.statut === 'confirme') return 'confirme';
  if (p.statut === 'preuve_soumise') return 'verification';
  if (p.statut === 'echoue') return 'echoue';
  if (p.statut === 'annule') return 'annule';
  if (p.mode === 'direct') return 'direct';
  if (p.prestataire_statut === 'ecart') return 'ecart';
  if (p.prestataire_statut === 'confirme') return 'preuve';
  return 'pin';
}

const POSITION_OPERATEUR = { pin: 0, preuve: 1, verification: 2, confirme: 3 };
const POSITION_DIRECT = { direct: 0, verification: 1, confirme: 2 };

function Etapes({ actuelle, mode }) {
  const libelles = mode === 'direct' ? ['Transfert & capture', 'Vérification'] : ['Code PIN', 'Capture', 'Vérification'];
  return (
    <ol className="etapes" aria-label="Étapes du paiement">
      {libelles.map((titre, i) => (
        <li key={titre} className={i < actuelle ? 'fait' : i === actuelle ? 'actif' : ''}>{titre}</li>
      ))}
    </ol>
  );
}

// Le serveur donne le temps restant à chaque relevé ; entre deux, on décompte ici
function useCompteARebours(secondes) {
  const [reste, setReste] = useState(secondes ?? 0);
  useEffect(() => {
    if (secondes == null) return undefined;
    setReste(secondes);
    const debut = Date.now();
    const minuteur = setInterval(() => {
      setReste(Math.max(0, secondes - Math.floor((Date.now() - debut) / 1000)));
    }, 1000);
    return () => clearInterval(minuteur);
  }, [secondes]);
  return reste;
}

const horloge = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function DemandePin({ p, recharger }) {
  const navigate = useNavigate();
  const reste = useCompteARebours(p.demande_expire_dans);
  const expiree = p.demande_expiree || reste === 0;

  return (
    <>
      <div className={`telephone-demande${expiree ? '' : ' pulse'}`}>
        <strong>{expiree ? 'Demande expirée' : 'Regardez votre téléphone'}</strong>
        <span className="petit">
          {p.operateur_libelle} vous demande de confirmer {fcfa(p.montant)} FCFA avec votre code secret.
        </span>
        <div className="points-pin" aria-hidden="true"><span>•</span><span>•</span><span>•</span><span>•</span></div>
        <span className="petit">{expiree ? 'Renvoyez la demande pour réessayer.' : `Valable encore ${horloge(reste)}`}</span>
      </div>
      <p className="petit centre">Votre code secret se saisit chez l'opérateur. Cette application ne le voit jamais.</p>

      <Bouton
        onClick={async () => {
          await post(`/paiements/${p.id}/renvoyer/`);
          await recharger();
        }}
      >
        Renvoyer la demande
      </Bouton>
      <Bouton
        variante="secondaire"
        onClick={async () => {
          await post(`/paiements/${p.id}/annuler/`);
          navigate(`/factures/${p.facture_id}`, { replace: true });
        }}
      >
        Annuler le paiement
      </Bouton>

      {import.meta.env.VITE_MODE_DEMO && (
        <div className="demo">
          <strong>Mode démonstration</strong>
          <span>Pas de vrai opérateur ici : ce bouton fait comme si vous aviez validé votre code PIN.</span>
          <Bouton
            variante="secondaire"
            onClick={async () => {
              await post(`/dev/paiements/${p.id}/valider-pin/`);
              await recharger();
            }}
          >
            Simuler la validation du PIN
          </Bouton>
        </div>
      )}
    </>
  );
}

function EnvoiPreuve({ p, recharger, direct = false }) {
  const [capture, setCapture] = useState(null);
  const entree = useRef();
  const apercu = useMemo(() => (capture ? URL.createObjectURL(capture) : null), [capture]);
  useEffect(() => () => apercu && URL.revokeObjectURL(apercu), [apercu]);

  async function envoyer() {
    if (!capture) throw new Error("Ajoutez la capture d'écran du message de confirmation.");
    // une capture d'écran est longue et fine : on garde plus de pixels que pour un compteur
    const image = await reduire(capture, { cote: 2000, qualite: 0.8 });
    const formulaire = new FormData();
    formulaire.append('image', image, 'preuve.jpg');
    await envoyerFormulaire(`/paiements/${p.id}/preuve/`, formulaire);
    await recharger();
  }

  return (
    <>
      {!direct && (
        <div className="carte-verte carte" role="status">
          <strong>{p.operateur_libelle} a bien reçu votre paiement</strong>
          <span style={{ fontSize: 13 }}>Référence {p.prestataire_reference || p.reference}</span>
        </div>
      )}
      {p.motif_refus && (
        <div className="carte-alerte" role="alert">
          Votre propriétaire n'a pas accepté la capture précédente : {p.motif_refus}
        </div>
      )}
      <Carte>
        <h2>Envoyez la capture d'écran</h2>
        <p className="discret">
          Prenez une capture du message de confirmation reçu de l'opérateur (SMS ou application), puis ajoutez-la ici.
        </p>
        <div className="zone-photo">
          {apercu ? <img src={apercu} alt="Capture du message de confirmation" /> : <span className="vignette"><IcImage /></span>}
          <div className="plein colonne" style={{ gap: 2, flex: 1 }}>
            <strong style={{ fontSize: 14 }}>{capture ? 'Capture ajoutée' : 'Aucune capture'}</strong>
            <span className="petit">Le montant et la référence doivent être lisibles.</span>
          </div>
        </div>
        <input
          ref={entree}
          type="file"
          accept="image/*"
          className="fichier-cache"
          tabIndex={-1}
          onChange={(e) => {
            if (e.target.files?.[0]) setCapture(e.target.files[0]);
            e.target.value = '';
          }}
        />
        <Bouton variante="secondaire" onClick={() => entree.current.click()}>
          {capture ? 'Choisir une autre capture' : 'Choisir la capture'}
        </Bouton>
      </Carte>
      <Bouton onClick={envoyer} desactive={!capture}>Envoyer la capture</Bouton>
    </>
  );
}

function TransfertDirect({ p, recharger }) {
  const navigate = useNavigate();
  const afficher = useToast();

  async function copierNumero() {
    try {
      await navigator.clipboard.writeText(p.numero_destinataire);
      afficher('Numéro copié');
    } catch {
      afficher(`Numéro à composer : ${p.numero_destinataire_affiche}`);
    }
  }

  return (
    <>
      <Carte className="carte-verte">
        <span style={{ fontSize: 13, fontWeight: 700 }}>
          Envoyez {fcfa(p.montant)} FCFA via {p.operateur_libelle}
        </span>
        <div>
          <div className="etiquette" style={{ color: 'rgba(255,255,255,0.85)' }}>Numéro du propriétaire</div>
          <div className="montant moyen" style={{ letterSpacing: '0.02em' }}>
            {p.numero_destinataire_affiche}
          </div>
        </div>
        <span style={{ fontSize: 13 }}>
          Effectuez le transfert depuis votre téléphone vers ce numéro, puis ajoutez la capture du SMS de confirmation.
        </span>
        <Bouton variante="ambre" onClick={copierNumero}>
          Copier le numéro
        </Bouton>
      </Carte>

      <EnvoiPreuve p={p} recharger={recharger} direct />

      <Bouton
        variante="secondaire"
        onClick={async () => {
          await post(`/paiements/${p.id}/annuler/`);
          navigate(`/factures/${p.facture_id}`, { replace: true });
        }}
      >
        Changer d'opérateur / Annuler
      </Bouton>
    </>
  );
}

function Fin({ rond, titre, texte, children }) {
  return (
    <div className="confirmation">
      <div className={`rond-coche${rond ? ` ${rond}` : ''}`}><IcCoche taille={30} /></div>
      <h2 style={{ fontSize: 20 }}>{titre}</h2>
      {texte && <p className="discret">{texte}</p>}
      {children}
    </div>
  );
}

function Suivi({ p, recharger }) {
  const e = etape(p);
  const positions = p.mode === 'direct' ? POSITION_DIRECT : POSITION_OPERATEUR;
  return (
    <>
      {e in positions && e !== 'confirme' && <Etapes actuelle={positions[e]} mode={p.mode} />}

      {e === 'direct' && <TransfertDirect p={p} recharger={recharger} />}
      {e === 'pin' && <DemandePin p={p} recharger={recharger} />}
      {e === 'preuve' && <EnvoiPreuve p={p} recharger={recharger} />}

      {e === 'verification' && (
        <>
          <Fin rond="ambre" titre="Capture envoyée" texte="Votre propriétaire vérifie votre paiement. Vous serez prévenu dès que c'est fait." />
          {p.preuve_url && <ImageProtegee chemin={p.preuve_url} alt="Votre capture d'écran" />}
        </>
      )}

      {e === 'confirme' && (
        <Fin titre="Paiement confirmé" texte={`Votre loyer de ${moisAnnee(p.mois)} est payé. Merci !`}>
          <Bouton to={`/quittance/${p.id}`}>Voir la quittance</Bouton>
        </Fin>
      )}

      {(e === 'echoue' || e === 'annule') && (
        <Fin
          rond="rouge"
          titre={e === 'echoue' ? "Le paiement n'a pas abouti" : 'Paiement annulé'}
          texte={e === 'echoue' ? "L'opérateur n'a pas validé la demande. Aucun montant n'a été prélevé." : 'Vous pouvez recommencer quand vous voulez.'}
        >
          <Bouton to={`/payer/${p.facture_id}`}>Réessayer</Bouton>
        </Fin>
      )}

      {e === 'ecart' && (
        <Fin rond="rouge" titre="Montant différent" texte="L'opérateur annonce un autre montant que celui de la facture. Votre propriétaire a été prévenu : écrivez-lui pour régler cela.">
          <Bouton to="/aide?sujet=paiement">Écrire à mon propriétaire</Bouton>
        </Fin>
      )}

      <Carte className="compacte">
        <LigneInfo libelle="Facture" valeur={p.facture_numero} />
        <LigneInfo libelle="Montant" valeur={`${fcfa(p.montant)} FCFA`} />
        <LigneInfo libelle="Opérateur" valeur={p.operateur_libelle} />
        <LigneInfo libelle="Votre numéro" valeur={afficherTel(p.numero_mobile)} />
        <LigneInfo libelle="Référence" valeur={p.reference} />
      </Carte>
    </>
  );
}

export default function PaiementSuivi() {
  const { id } = useParams();
  const etat = useDonnees(`/paiements/${id}/`, { intervalle: 3000 });
  return (
    <Ecran titre="Mon paiement" retour={etat.donnees ? `/factures/${etat.donnees.facture_id}` : '/factures'} aide>
      <Etat etat={etat}>{(p) => <Suivi p={p} recharger={etat.recharger} />}</Etat>
    </Ecran>
  );
}
