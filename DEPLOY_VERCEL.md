# Déployer fifaLoyer PWA sur Vercel

Tout le projet (Frontend React PWA + Backend API Django + Cron quotidien) est configuré pour être déployé en **un seul projet Vercel** depuis le dossier `loyer-app/loyer-app/`.

## Architecture sur Vercel (Multi-Services)

| Service / Composant | Technologie | Configuration (`vercel.json`) |
|---|---|---|
| `frontend` (`frontend/`) | React + Vite PWA (`dist`) | Service Vite exposé sous `/app` et `/app/*` (avec redirection `/` → `/app/` et fallback `/index.html`, sans catch-all `/*`) |
| `backend` (`backend/`) | Django + DRF (`loyer_api.wsgi:application`) | Service Django exposé publiquement uniquement sur `/api` et `/api/*` (avec binding interne `FRONTEND_URL` → `frontend`) |
| Base de données | PostgreSQL serverless (Neon) | `DATABASE_URL` + `DATABASE_URL_UNPOOLED` |
| Photos & médias | Vercel Blob Storage | `BLOB_READ_WRITE_TOKEN` (fallback local hors Vercel) |
| Factures & rappels auto | Vercel Cron Jobs | `GET /api/cron/taches/` tous les jours à `07:00 UTC` |

En local, vous pouvez tester tous les services ensemble sur un seul port (`http://localhost:3000`) avec `vercel dev`.

---

## Étape 1 — Générer vos clés secrètes

Dans un terminal, depuis `backend/` :

```bash
python manage.py secrets_vercel
```

Gardez les valeurs affichées (`DJANGO_SECRET_KEY`, `CRON_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`).

---

## Étape 2 — Connecter Neon (PostgreSQL) et Vercel Blob

Sur Vercel, le système de fichiers est éphémère : SQLite et `backend/media/` ne doivent pas être utilisés en production.

### Option 1 : Via Neon CLI (recommandée si vous voulez aussi utiliser Neon en local)

1. Connectez-vous une fois à Neon depuis ce dossier :
   ```bash
   neon login
   ```
2. Liez ou créez votre projet Neon (cela écrit automatiquement `DATABASE_URL` et `DATABASE_URL_UNPOOLED` dans `.env` / `.env.local`) :
   ```bash
   neon init
   ```
   Django charge automatiquement `.env.local` et `.env` :
   - Les requêtes HTTP utilisent la chaîne **poolée** (`DATABASE_URL`, avec `-pooler`).
   - Les commandes `manage.py migrate`, `makemigrations`, `dumpdata` et `loaddata` utilisent automatiquement la chaîne **directe** (`DATABASE_URL_UNPOOLED`).

### Option 2 : Via le tableau de bord Vercel Storage

1. Sur [vercel.com](https://vercel.com), importez le dépôt (avec **Root Directory** à la racine contenant `vercel.json`, `frontend/` et `backend/`).
2. Dans l'onglet **Storage** de votre projet Vercel :
   - Créez une base **Neon Postgres** et connectez-la au projet → Vercel injecte automatiquement `DATABASE_URL` et `DATABASE_URL_UNPOOLED` (ou `POSTGRES_URL`).
   - Créez un **Blob Store** et connectez-le au projet → Vercel injecte automatiquement `BLOB_READ_WRITE_TOKEN` pour conserver les photos (relevés, captures de paiement, états des lieux, incidents).

---

## Étape 3 — Configurer les variables d'environnement

Dans **Project Settings → Environment Variables**, ajoutez (voir aussi `.env.vercel.example`) :

| Variable | Exemple / Action |
|---|---|
| `DJANGO_SECRET_KEY` | Valeur générée à l'étape 1 |
| `DJANGO_DEBUG` | `0` |
| `CRON_SECRET` | Valeur générée à l'étape 1 |
| `VAPID_PUBLIC_KEY` | Valeur générée à l'étape 1 |
| `VAPID_PRIVATE_KEY` | Valeur générée à l'étape 1 |
| `VAPID_CLAIMS_SUB` | `mailto:votre-email@exemple.com` |
| `PRESTATAIRE_PAIEMENT` | `direct` (ou votre agrégateur) |
| `PRESTATAIRE_SECRET` | Chaîne secrète aléatoire |
| `DATABASE_URL` | Chaîne poolée Neon (`-pooler`) |
| `DATABASE_URL_UNPOOLED` | Chaîne directe Neon (sans `-pooler`) |
| `BLOB_READ_WRITE_TOKEN` | Injectée par Vercel Blob |

> L'app PWA tourne ensuite automatiquement en HTTPS, condition requise pour l'installation sur Android/iOS et les notifications Web Push.

---

## Étape 4 — Déployer

### Option A : Via GitHub (recommandé)
1. Poussez le code sur GitHub/GitLab/Bitbucket.
2. Importez le dépôt dans Vercel et cliquez sur **Deploy**.

### Option B : Via Vercel CLI
Depuis le dossier contenant `vercel.json` :

```bash
vercel login
vercel --prod
```

---

## Étape 5 — Initialiser Neon (tables et données éventuelles)

Si vous utilisez `.env` / `.env.local` rempli par `neon link` (ou avec `DATABASE_URL` / `DATABASE_URL_UNPOOLED` exportées), lancez les migrations depuis `backend/` :

```bash
cd backend
.\.venv\Scripts\python.exe manage.py migrate

# (Optionnel) Créer un super-utilisateur Django Admin (/admin/) :
.\.venv\Scripts\python.exe manage.py createsuperuser
```

### Migrer vos données locales SQLite existantes vers PostgreSQL / Neon (optionnel)

```bash
cd backend
# Avec DATABASE_URL (Neon) ou POSTGRES_* (PostgreSQL local) configurées dans .env :
.\.venv\Scripts\python.exe manage.py importer_sqlite
```

Vous pouvez aussi créer votre premier compte **Propriétaire** directement depuis la page `/app/inscription` de l'application déployée.

---

## Étape 6 — Vérifier le déploiement

1. Ouvrez `https://votre-projet.vercel.app/api/sante/` → doit renvoyer :
   `{"ok": true, "bdd": "postgresql", "stockage": "vercel_blob", "push_configure": true, "frontend": {"binde": ..., "prefixe": "/app"}}`
   *(ou `?verifier_frontend=1` pour tester le binding interne `FRONTEND_URL` → `frontend`)*.
2. Ouvrez `https://votre-projet.vercel.app/app` sur mobile ou desktop :
   - Le navigateur propose l'installation PWA.
   - Les routes (`/app/connexion`, `/app/inscription`, `/app/factures`, `/app/proprio`) répondent sans erreur 404 (l'admin Django `/admin/` et la racine `/` ne sont pas exposés publiquement).
   - Dans **Profil → Notifications**, activez les notifications Web Push.
