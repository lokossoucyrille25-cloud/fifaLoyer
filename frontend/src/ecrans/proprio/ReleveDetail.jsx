import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcCoche } from '../../composants/icones.jsx';
import { Bouton, Carte, Etat, Feuille, ImageProtegee, LigneInfo, Pastille } from '../../composants/ui.jsx';
import { useDonnees } from '../../hooks.js';
import { post } from '../../lib/api.js';
import { depuis, fcfa, jourMoisAnnee, majuscule, moisAnnee, nombre } from '../../lib/format.js';

function Resultat({ titre, texte, rond }) {
  return (
    <>
      <div className="confirmation">
        <div className={`rond-coche${rond ? ` ${rond}` : ''}`}><IcCoche taille={30} /></div>
        <h2 style={{ fontSize: 20 }}>{titre}</h2>
        <p className="discret">{texte}</p>
      </div>
      <Bouton to="/proprio/releves">Retour aux relevés</Bouton>
    </>
  );
}

function Corps({ releve, recharger }) {
  const [resultat, setResultat] = useState(null);
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState(false);
  const nom = releve.type === 'elec' ? 'Électricité' : 'Eau';
  const conflit = releve.conflit;

  if (resultat) return <Resultat {...resultat} />;

  async function valider() {
    await post(`/releves/${releve.id}/valider/`);
    setResultat({ titre: 'Relevé validé', texte: 'Le montant est ajouté à la facture du locataire.' });
  }

  async function demanderNouveau() {
    await post(`/releves/${releve.id}/refuser/`, { motif: motif.trim() });
    setRefus(false);
    setResultat({ titre: 'Nouveau relevé demandé', texte: 'Votre locataire est prévenu et peut saisir un autre relevé.', rond: 'ambre' });
  }

  async function trancher(choix) {
    await post(`/releves/${releve.id}/resoudre/`, { choix });
    setResultat(
      choix === 'garder'
        ? { titre: 'Relevé validé conservé', texte: "Le relevé du locataire est écarté. Il en est prévenu.", rond: 'ambre' }
        : { titre: 'Relevé remplacé', texte: "Ce relevé remplace l'ancien : la facture est mise à jour." },
    );
  }

  return (
    <>
      <ImageProtegee chemin={releve.photo_url} alt={`Photo du compteur de ${releve.locataire.nom_complet}`} />

      <Carte>
        <div className="entre">
          <span className="etiquette">{nom} · {majuscule(moisAnnee(releve.mois))}</span>
          <Pastille statut={releve.statut} />
        </div>
        <div className="entre">
          <span className="discret">Index précédent : {nombre(releve.ancien_index)}</span>
        </div>
        <div style={{ fontSize: 28, fontWeight: 800 }}>
          {nombre(releve.nouvel_index)} <small style={{ fontSize: 14 }}>{releve.unite}</small>
        </div>
        <div className="valeur-forte">
          Consommation : {nombre(releve.consommation)} {releve.unite}
          {releve.montant_estime !== null && ` · ${fcfa(releve.montant_estime)} FCFA`}
        </div>
        <span className="petit">Tarif : {nombre(releve.prix_actuel)} FCFA par {releve.unite}</span>
      </Carte>

      <Carte className="compacte">
        <LigneInfo libelle="Locataire" valeur={releve.locataire.nom_complet} />
        <LigneInfo libelle="Logement" valeur={releve.logement.court} />
        <LigneInfo libelle="Saisi" valeur={depuis(releve.saisi_le)} />
        {releve.recu_le && releve.recu_le.slice(0, 10) !== releve.saisi_le.slice(0, 10) && (
          <LigneInfo libelle="Reçu" valeur={`${jourMoisAnnee(releve.recu_le)} (envoyé hors connexion)`} />
        )}
      </Carte>

      {releve.statut === 'en_attente' && (
        <>
          <p className="discret">Vérifiez que l'index saisi correspond bien à la photo du compteur.</p>
          <Bouton onClick={valider}>Valider le relevé</Bouton>
          <Bouton variante="secondaire" onClick={() => setRefus(true)}>Demander un nouveau relevé</Bouton>
        </>
      )}

      {releve.statut === 'en_conflit' && conflit && (
        <>
          <div className="carte-alerte" role="status">
            {conflit.raison === 'deja_valide'
              ? `Un relevé est déjà validé pour ce compteur ce mois-ci (index ${nombre(conflit.index_valide)} ${releve.unite}). Celui-ci n'a rien écrasé : à vous de décider.`
              : `L'index est inférieur au dernier index validé (${nombre(conflit.index_valide)} ${releve.unite}). Il ne peut pas remplacer un relevé existant.`}
          </div>
          <Bouton onClick={() => trancher('garder')}>Garder le relevé validé</Bouton>
          {conflit.raison === 'deja_valide' && (
            <Bouton variante="secondaire" onClick={() => trancher('remplacer')}>Remplacer par ce relevé</Bouton>
          )}
        </>
      )}

      {releve.note_proprio && <p className="petit">Votre message : {releve.note_proprio}</p>}

      {refus && (
        <Feuille titre="Demander un nouveau relevé" onFermer={() => setRefus(false)}>
          <label className="champ">
            <span>Motif (facultatif)</span>
            <textarea
              className="zone-texte"
              rows={3}
              placeholder="Ex : la photo est floue, l'index n'est pas lisible."
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
            />
          </label>
          <Bouton onClick={demanderNouveau}>Envoyer la demande</Bouton>
          <Bouton variante="secondaire" onClick={() => setRefus(false)}>Annuler</Bouton>
        </Feuille>
      )}
    </>
  );
}

export default function ReleveDetail() {
  const { id } = useParams();
  const etat = useDonnees(`/releves/${id}/`);
  return (
    <Ecran titre="Relevé de compteur" retour="/proprio/releves">
      <Etat etat={etat}>{(r) => <Corps releve={r} recharger={etat.recharger} />}</Etat>
    </Ecran>
  );
}
