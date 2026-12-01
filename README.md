# fifaLoyer — gestion de loyer (PWA)

Application de gestion de loyer pour un propriétaire et ses locataires, au Bénin.
Le locataire relève ses compteurs (photo à l'appui), reçoit sa facture, paie par Mobile Money
(MTN MoMo, Moov Money, Celtiis Cash) et récupère sa quittance. Le propriétaire fixe les tarifs de
chaque locataire, valide les relevés, vérifie les paiements et relance ceux qui ont du retard.

L'application fonctionne sans réseau : les relevés se saisissent hors connexion et partent tout seuls
quand le réseau revient.

- `backend/` : API Django + Django REST Framework
- `frontend/` : application React (PWA) avec Vite

## Lancer en local

### 1. Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py donnees_demo        # comptes et factures d'exemple
python manage.py runserver           # http://localhost:8000
```

Comptes de démonstration (mot de passe : `demo1234`)

| Rôle | Téléphone |
|---|---|
| Propriétaire | 01 96 00 11 22 |
| Locataire (loyer à payer) | 01 97 12 34 56 (Mariam) |
| Locataire (relevé d'eau à valider) | 01 97 00 00 02 (Serge) |
| Locataire (loyer payé) | 01 97 00 00 03 (Brice) |
| Locataire (paiement à vérifier) | 01 97 00 00 04 (Flore) |
| Locataire (loyer en retard) | 01 97 00 00 05 (Yves) |

`python manage.py donnees_demo --reset` remet ces données à zéro.

### 2. Frontend

```bash
cd frontend
npm install
npm run dev                          # http://localhost:5173
```

Vite redirige `/api` vers `http://localhost:8000`. Pour un autre serveur : `VITE_PROXY_API=http://hote:port npm run dev`.

En développement, `frontend/.env.development` active `VITE_MODE_DEMO=1`. Pendant un paiement, un encadré
« Mode démonstration » permet alors de simuler la validation du code PIN. Cette variable ne doit jamais
être activée en production.

### 3. Tests

```bash
cd backend && python manage.py test      # 110 tests
cd frontend && npm test                  # 39 tests
```

## Essayer sur un téléphone

Le service worker (donc le mode hors connexion) ne fonctionne qu'en **HTTPS**, ou sur `localhost`.
Ouvrir l'application par l'adresse IP du PC en HTTP affiche l'interface, mais sans cache hors ligne.
Pour tester sur un vrai téléphone : déployer en HTTPS, ou passer par un tunnel (cloudflared, ngrok).

Le build de production se prépare avec `npm run build`, et se teste avec `npm run preview`.

Les icônes de l'application (`frontend/public/icones/`) se régénèrent avec `python frontend/scripts/generer_icones.py`
(Pillow requis).

## Comment ça marche

### Factures et pénalités

- Chaque locataire a ses conditions : loyer, prix du kWh, prix du m³, autres charges, jour d'échéance,
  délai de grâce, pénalité par jour et plafond de pénalité (vide = pas de plafond).
- Une facture est générée par mois et par bail. Elle est publiée automatiquement dès que les relevés
  d'électricité et d'eau du mois sont validés. Le propriétaire peut aussi la publier à la main.
- La pénalité commence le jour qui suit le délai de grâce. Elle se calcule en direct tant que la facture
  n'est pas payée, puis elle est figée au montant réellement payé.
- Statuts affichés : À payer, En vérification, Payée, En retard (ce dernier est déduit de la date d'échéance).

### Relevés de compteur

- Photo obligatoire. Elle est réduite à 1280 px avant d'être mise en file, pour rester légère.
- Hors connexion, le relevé est enregistré dans IndexedDB avec le statut « en attente d'envoi », puis envoyé
  à la reconnexion. Chaque relevé a un identifiant (`client_uuid`) : un renvoi ne crée jamais de doublon.
- Un relevé qui arrive en retard ne remplace jamais un relevé déjà validé. Il passe « En conflit », le locataire
  est prévenu et peut écrire au propriétaire sur WhatsApp, et le propriétaire choisit de garder l'ancien ou de
  remplacer.

### Paiement

1. Le locataire appuie sur « Payer » : le montant complet de la facture, en une seule fois.
2. Une demande de confirmation par code PIN part sur son téléphone, chez l'opérateur. L'application ne voit
   jamais le PIN.
3. Le prestataire de paiement confirme à l'API par webhook (montant et référence).
4. Le locataire envoie une capture d'écran du message de confirmation. Elle n'est acceptée qu'après la
   confirmation du prestataire.
5. Le propriétaire confirme ou refuse la capture (il ne peut pas enregistrer de paiement en espèces). À la
   confirmation, la quittance PDF est disponible. Un refus remet le paiement à l'étape de la capture.

Avec `CONFIRMATION_AUTO=1`, l'étape 5 est sautée : la confirmation du prestataire suffit.

### Relances

Le bouton « Relancer » du propriétaire propose des messages (rappel amical, retard, dernier avis). Le message
est envoyé dans l'application du locataire, puis le propriétaire peut l'ouvrir dans WhatsApp, prérempli, depuis
son propre numéro (lien `wa.me`, gratuit).

Rappels automatiques : 3 jours avant l'échéance, le jour de l'échéance, au début des pénalités, et pour les
relevés à partir du 25. À lancer une fois par jour :

```bash
python manage.py rappels_auto
python manage.py generer_factures    # crée les factures du mois, à lancer en début de mois
```

## Configuration (variables d'environnement)

| Variable | Rôle | Défaut |
|---|---|---|
| `DJANGO_SECRET_KEY` | clé secrète | valeur de dev, **à changer** |
| `DJANGO_DEBUG` | `0` en production | `1` |
| `DJANGO_ALLOWED_HOSTS` | hôtes autorisés, séparés par des virgules | `localhost,127.0.0.1` |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT` | PostgreSQL (SQLite si `POSTGRES_DB` est absent) | |
| `PRESTATAIRE_PAIEMENT` | prestataire de paiement | `simule` |
| `PRESTATAIRE_SECRET` | secret de signature du webhook | valeur de dev, **à changer** |
| `CONFIRMATION_AUTO` | `1` pour se passer de la validation du propriétaire | `0` |
| `EMAIL_BACKEND`, `DEFAULT_FROM_EMAIL` | envoi des e-mails de rappel | console |

## Ce qui reste à faire avant une vraie mise en service

Soyons clairs sur ce qui n'est **pas** terminé.

1. **Prestataire de paiement réel.** Seul le prestataire « simulé » existe. Pour brancher un agrégateur
   (KkiaPay, FedaPay, etc.), il faut écrire une classe dans `backend/gestion/services/prestataires.py` avec
   deux méthodes, puis l'ajouter à `PRESTATAIRES` :
   - `demander_paiement(paiement)` : déclenche la demande de PIN chez l'opérateur et renvoie sa référence ;
   - `lire_webhook(corps, entetes)` : vérifie la signature et renvoie `reference`, `reussi`, `montant`,
     `reference_prestataire`.

   Le webhook est déjà exposé sur `POST /api/paiements/webhook/`. Le choix du prestataire, ses frais et sa
   documentation décident du reste ; je n'ai donc pas deviné leur API.
2. **Si la confirmation du prestataire n'arrive jamais**, le locataire reste bloqué avant l'étape de la capture.
   Il peut annuler et renvoyer la demande, ou écrire au propriétaire avec le bouton d'aide. Un traitement
   manuel côté propriétaire reste à décider.
3. **WhatsApp** : seuls les liens prérempli (`wa.me`) sont utilisés. Les rappels automatiques aux locataires
   passent par l'application et l'e-mail ; leur envoi par WhatsApp demanderait l'API WhatsApp Business (le
   réglage est affiché « bientôt »).
4. **Comptes** : il n'y a pas d'écran d'inscription. Les propriétaires, logements, locataires et baux se créent
   dans l'administration Django (`/admin/`, après `python manage.py createsuperuser`).
5. **Côté propriétaire**, il n'y a ni écran de notifications ni profil : trois onglets (Loyers, Locataires,
   Relevés) et la déconnexion en haut de l'écran Loyers.
6. **Pénalités** : elles suivent toujours les conditions actuelles du bail, y compris pour une facture publiée
   non payée. Le loyer, les charges et l'échéance sont figés à la publication de la facture, et les prix du
   kWh et du m³ à la validation de chaque relevé.
7. **Sécurité** : les jetons sont gardés dans `localStorage`. Les photos et captures ne sont servies qu'à
   travers des liens authentifiés. Avant la production : HTTPS, `DJANGO_DEBUG=0`, vraie clé secrète,
   `DJANGO_ALLOWED_HOSTS` et `CORS_ALLOWED_ORIGINS`, stockage des fichiers (`media/`) sur un disque persistant,
   servir le build `frontend/dist` par un serveur web.

## Organisation du code

```
backend/
  comptes/                 utilisateurs, connexion par téléphone, normalisation des numéros
  gestion/
    calcul.py              règles pures : échéance, retard, pénalité, consommation
    models.py              Bail, Releve, Facture, Paiement, Notification…
    services/              relevés, factures, paiements, relances, rappels, quittance PDF
    views.py, urls.py      API (/api/…)
    management/commands/   donnees_demo, generer_factures, rappels_auto
    tests/
frontend/src/
  lib/                     réseau et cache (api.js), file hors ligne (sync.js), IndexedDB, formats
  composants/              Ecran, composants d'interface, icônes
  ecrans/locataire/        accueil, charges, relevé, factures, paiement, quittance, profil, aide
  ecrans/proprio/          loyers, locataires et tarifs, relevés, preuve de paiement, relance
  Application.jsx          routes et accès par rôle
```
