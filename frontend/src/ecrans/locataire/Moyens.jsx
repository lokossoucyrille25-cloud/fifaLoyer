import { useState } from 'react';
import { Ecran } from '../../composants/Ecran.jsx';
import { Bouton, Champ } from '../../composants/ui.jsx';
import { useAuth, useToast } from '../../contexte.jsx';
import { afficherTel, normaliserTel } from '../../lib/format.js';
import { ecrireMoyen, lireMoyen } from '../../lib/moyen.js';
import { OPERATEURS } from '../../lib/statuts.js';

export default function Moyens() {
  const { utilisateur } = useAuth();
  const afficher = useToast();
  const moyen = lireMoyen();
  const [operateur, setOperateur] = useState(moyen.operateur || 'mtn');
  const [numero, setNumero] = useState(moyen.numero || afficherTel(utilisateur.telephone));
  const [erreur, setErreur] = useState('');

  function enregistrer() {
    const chiffres = normaliserTel(numero);
    if (chiffres.length !== 10) {
      setErreur('Saisissez un numéro de 10 chiffres (ex : 01 97 00 00 00).');
      return;
    }
    setErreur('');
    ecrireMoyen({ operateur, numero: afficherTel(chiffres) });
    afficher('Moyen de paiement enregistré');
  }

  return (
    <Ecran titre="Moyen de paiement" retour="/profil" pied={<Bouton onClick={enregistrer}>Enregistrer</Bouton>}>
      <p className="discret">
        Votre loyer se paie uniquement par Mobile Money. Ce réglage préremplit l'écran de paiement : vous pourrez
        toujours le changer au moment de payer.
      </p>
      <div className="colonne" role="radiogroup" aria-label="Opérateur habituel">
        {OPERATEURS.map((o) => (
          <label key={o.id} className={`choix${operateur === o.id ? ' actif' : ''}`}>
            <span className="plein">{o.nom}</span>
            <input type="radio" name="operateur" checked={operateur === o.id} onChange={() => setOperateur(o.id)} />
          </label>
        ))}
      </div>
      <Champ
        libelle="Numéro Mobile Money"
        type="tel"
        inputMode="tel"
        value={numero}
        onChange={(e) => setNumero(e.target.value)}
        erreur={erreur}
        aide="Gardé uniquement sur ce téléphone."
      />
    </Ecran>
  );
}
