# Déploiement client — Neon + GitHub + Vercel

Guide pas à pas pour mettre ce projet en production.
À la fin, la base contient **1 école + 1 compte administrateur**, et rien d'autre : 0 élève, 0 enseignant, 0 groupe, 0 facture.

> Le projet existant `school-management` (Centre Excellence) n'est **jamais** touché : ce dossier est une copie autonome, avec sa propre base et son propre dépôt Git.

---

## 0. Résumé du parcours

1. Créer une base **Neon** (production).
2. Appliquer les migrations + créer l'école et l'admin (bootstrap).
3. Créer un dépôt **GitHub** et pousser le code.
4. Importer le dépôt dans **Vercel**, configurer les variables d'environnement.
5. Vérifier le déploiement (`/api/health`, connexion admin).
6. Configurer les tâches planifiées (cron externe).
7. Sauvegarder la base.

---

## 1. Base de données Neon

1. Aller sur [https://neon.tech](https://neon.tech) et créer un compte.
2. **New Project** :
   - Nom : `gestion-scolaire` (ou le nom du client)
   - Region : la plus proche des utilisateurs (ex. `AWS eu-west-2` / `eu-central-1`)
   - Postgres : version 16 ou 17
3. Dans **Dashboard → Connection Details**, récupérer **deux** chaînes :

| Type | Aspect de l'URL | Usage |
|---|---|---|
| **Direct** | `...@ep-xxx.region.aws.neon.tech/neondb` (sans `-pooler`) | migrations, bootstrap |
| **Pooled** | `...@ep-xxx-pooler.region.aws.neon.tech/neondb` (avec `-pooler`) | runtime Vercel |

Les deux doivent finir par `?sslmode=require`.

> Important : les migrations Prisma passent par la connexion **directe**. L'application sur Vercel utilise la connexion **pooled**.

---

## 2. Migrations + école + admin

Depuis le dossier du projet, en PowerShell.

### 2.1 URL directe pour les migrations

```powershell
$env:DATABASE_URL="postgresql://USER:PASSWORD@ep-xxx.region.aws.neon.tech/neondb?sslmode=require"
npm run db:deploy
```

Cela crée toutes les tables (16 modèles, 7 enums) et l'extension `unaccent`. **Aucune donnée** n'est insérée.

### 2.2 Créer l'école et l'administrateur

Renseigner les variables du bootstrap (elles ne sont **pas** nécessaires sur Vercel) :

```powershell
$env:SCHOOL_NAME="Nom du centre"
$env:SCHOOL_EMAIL="contact@exemple.ma"
$env:SCHOOL_PHONE="0522 00 00 00"
$env:SCHOOL_ADDRESS="Adresse, Ville"
$env:ADMIN_NAME="Administrateur"
$env:ADMIN_EMAIL="admin@exemple.ma"
$env:ADMIN_PASSWORD="MotDePasseFort123!"
npm run db:bootstrap
```

Le script est **idempotent** : s'il existe déjà une école, il ne fait rien.

Résultat attendu :

```text
OK — school #1 (Nom du centre) + admin #1 (admin@exemple.ma)
Database is blank: 0 student, 0 teacher, 0 group, 0 invoice.
```

### 2.3 Vérifier que la base est vide

```powershell
npm run db:blank-check
```

Attendu : `=== OK: database is blank (only School + ADMIN allowed) ===`

Si le script signale des données, **ne pas déployer** : c'est probablement la mauvaise base (vérifier l'URL Neon).

> Conserver `ADMIN_EMAIL` / `ADMIN_PASSWORD` en lieu sûr : c'est le seul compte d'accès initial.

---

## 3. Dépôt GitHub

### 3.1 Initialiser le dépôt (première fois)

```powershell
git init
git add .
git commit -m "Initial commit - gestion scolaire (base vide)"
```

> Le fichier `.env` est ignoré par `.gitignore`. Ne jamais le committer.

### 3.2 Créer le dépôt distant

1. Sur [https://github.com/new](https://github.com/new), créer un dépôt **privé**, sans README ni `.gitignore`.
2. Pousser :

```powershell
git remote add origin https://github.com/<compte>/<repo>.git
git branch -M main
git push -u origin main
```

---

## 4. Vercel

1. [https://vercel.com/new](https://vercel.com/new) → **Import Git Repository** → choisir le dépôt.
2. Réglages :
   - **Framework Preset** : Next.js (détecté automatiquement)
   - **Root Directory** : `.` (racine)
   - **Build Command** : `npm run build` (par défaut)
   - **Install Command** : `npm install` (par défaut)
   - **Node.js Version** : `22.x`
3. **Environment Variables** (Production **et** Preview) :

| Variable | Valeur | Obligatoire |
|---|---|---|
| `DATABASE_URL` | URL Neon **pooled** (`-pooler`) | oui |
| `AUTH_SECRET` | secret aléatoire (32 octets base64) | oui |
| `CRON_SECRET` | autre secret aléatoire | oui |
| `STUDENT_EMAIL_DOMAIN` | domaine des emails élèves (ex. `center.ma`) | non |

`STUDENT_EMAIL_DOMAIN` force le domaine des comptes élèves créés automatiquement. Sans cette variable, l'application prend le domaine de l'email du centre, sinon celui du compte admin (les boîtes grand public type Gmail/Yahoo sont ignorées), et `eleve.local` en dernier recours. La modifier ne touche pas les comptes déjà créés : l'élève peut changer son email depuis son espace personnel, et l'admin depuis la fiche élève.

Générer un secret :

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

4. **Deploy**.

> `DATABASE_URL` sur Vercel doit être l'URL **pooled**. Utiliser l'URL directe pour `npm run db:deploy` / `db:bootstrap` en local.

---

## 5. Vérifications après déploiement

| Test | Résultat attendu |
|---|---|
| `GET https://<domaine>/api/health` | `{"status":"ok","db":"up",...}` |
| `GET https://<domaine>/login` | page de connexion |
| Connexion avec `ADMIN_EMAIL` / `ADMIN_PASSWORD` | accès à l'espace admin |
| Listes élèves / enseignants / groupes | vides |
| Création d'une matière / d'un groupe | fonctionne |

Si `/api/health` renvoie une erreur `db: down` :

- vérifier que `DATABASE_URL` est bien l'URL **pooled** ;
- vérifier `?sslmode=require` ;
- vérifier que les migrations ont été appliquées sur **cette** base Neon.

---

## 6. Tâches planifiées (cron)

Deux endpoints existent :

| Endpoint | Quand | Rôle |
|---|---|---|
| `/api/cron/monthly-invoices` | tous les jours à 01:00 | génère les factures des cycles qui démarrent |
| `/api/cron/payment-reminders` | tous les jours à 09:00 | relances de paiement (in-app + WhatsApp à l'échéance) |

Ils exigent :

```text
Authorization: Bearer <CRON_SECRET>
```

### 6.1 Vercel Cron (déjà configuré)

Le fichier `vercel.json` déclare les deux jobs :

```json
{
  "crons": [
    { "path": "/api/cron/monthly-invoices", "schedule": "0 0 * * *" },
    { "path": "/api/cron/payment-reminders", "schedule": "0 8 * * *" }
  ]
}
```

Les horaires sont en **UTC** : `00:00 UTC` = `01:00` au Maroc (UTC+1), `08:00 UTC` = `09:00`.

Vercel envoie automatiquement `Authorization: Bearer <CRON_SECRET>` si la variable `CRON_SECRET` est définie sur le projet. Les routes acceptent **GET** (Vercel Cron) et **POST** (test / cron externe).

> Plan Hobby : maximum 2 cron jobs et une exécution par jour. Les planifications ci-dessus sont compatibles.

### 6.2 Alternative — cron externe

Si tu préfères un cron externe, appelle les routes en **POST** avec le header `Authorization: Bearer <CRON_SECRET>`.

**cron-job.org** : deux jobs, méthode POST, header `Authorization: Bearer <CRON_SECRET>`, fuseau `Africa/Casablanca`, planification `0 1 * * *` et `0 9 * * *`.

**crontab** :

```cron
0 1 * * * curl -fsS -X POST -H "Authorization: Bearer <CRON_SECRET>" https://<domaine>/api/cron/monthly-invoices
0 9 * * * curl -fsS -X POST -H "Authorization: Bearer <CRON_SECRET>" https://<domaine>/api/cron/payment-reminders
```

### 6.3 Test manuel

```powershell
curl.exe -i -X POST -H "Authorization: Bearer <CRON_SECRET>" https://<domaine>/api/cron/monthly-invoices
```

Attendu : `200` avec un résumé JSON (`{"ok":true,"generated":0,...}` tant qu'il n'y a pas d'élève). `401` = mauvais secret.

### 6.4 Rappels WhatsApp automatiques

Le cron `/api/cron/payment-reminders` envoie aussi, **sans intervention de l'admin**, un message WhatsApp au parent le jour de l'échéance mensuelle de chaque facture impayée.

- **Une seule fois par facture** (donc une fois par mois). Le système enregistre l'envoi dans le journal d'audit (`WHATSAPP_REMINDER`).
- Si le cron n'a pas tourné le jour J, un rattrapage de 1 jour est appliqué (`WHATSAPP_CATCHUP_DAYS`).
- Le numéro utilisé est `Student.parentPhone` (formats `06…`, `+212…`, `00212…` acceptés).
- Le message n'est créé qu'en mode `live` et si l'envoi réussit. En `dry-run`, rien n'est envoyé et aucune notification interne n'est créée.
- **Mode par défaut : `dry-run`** — le système fonctionne, mais se contente d'écrire le message dans les logs. Aucune clé Meta n'est nécessaire pour tester.

#### Étape 1 — Compte Meta et numéro WhatsApp Business

1. Créer/compléter un **Meta Business Manager** (`business.facebook.com`).
2. Ajouter un **numéro de téléphone dédié** au centre (il ne doit pas être déjà utilisé par l'application WhatsApp classique sur ce numéro).
3. Dans `developers.facebook.com`, créer une app de type **Business**, ajouter le produit **WhatsApp**, puis associer le compte WhatsApp Business et le numéro.
4. Récupérer le **Phone number ID** (pas le numéro lui-même) et créer un **token permanent** (utilisateur système avec la permission `whatsapp_business_messaging`).

#### Étape 2 — Template à faire approuver par Meta

Le message doit être un **template UTILITY** (transactionnel), en français, avec exactement ce corps :

```text
Bonjour, la facture de {{1}} pour la période {{2}} est arrivée à échéance. Reste à payer : {{3}} DH. Merci de régulariser.
```

- Catégorie : **Utility** (jamais Marketing).
- Langue : **Français (fr)**.
- Variables : `{{1}}` = NOM Prénom de l'élève, `{{2}}` = période, `{{3}}` = montant restant.
- Exemples à fournir lors de la création : `Idrissi Youssef`, `01/12/2026 au 31/12/2026`, `218`.
- Nom du template : `rappel_echeance` (ou adapter `WHATSAPP_TEMPLATE_NAME`).
- L'approbation prend de quelques minutes à 24 h.

#### Étape 3 — Variables Vercel

```text
WHATSAPP_MODE=live
WHATSAPP_PHONE_NUMBER_ID=<phone number id>
WHATSAPP_ACCESS_TOKEN=<token permanent>
WHATSAPP_TEMPLATE_NAME=rappel_echeance
WHATSAPP_TEMPLATE_LANG=fr
WHATSAPP_CATCHUP_DAYS=1
```

Redéployer après modification.

#### Étape 4 — Tester

1. D'abord en `WHATSAPP_MODE=dry-run`, déclencher le cron manuellement puis vérifier dans **Vercel → Logs** la ligne `whatsapp.reminders dry-run reminder` avec le texte attendu.
2. Passer en `live`, remettre une facture impayée à échéance du jour, déclencher le cron :

```powershell
curl.exe -i -X POST -H "Authorization: Bearer <CRON_SECRET>" https://<domaine>/api/cron/payment-reminders
```

Attendu dans la réponse :

```json
{"ok":true,"sent":0,"whatsapp":{"candidates":1,"sent":1,"dryRun":0,"failed":0,"skipped":0},...}
```

3. Vérifier la réception sur le téléphone du parent.

> **Coût et conditions Meta** : les messages template sont facturés **par message livré** (pas d'envoi gratuit pour les rappels Utility). Les réponses dans une fenêtre de 24 h et les 1 000 premiers messages de service par mois sont gratuits. Le Maroc a son propre tarif depuis le 1er octobre 2026. Il faut aussi : un moyen de paiement Meta, la vérification de l'entreprise pour les volumes, et le **consentement du parent** à recevoir des messages WhatsApp (à recueillir à l'inscription). Le mode `dry-run` permet de tout valider sans aucun coût.

### 6.5 Alternative sans Meta — agent WhatsApp local

Si le centre ne peut pas créer de compte Meta Business (pas de documents, pas de moyen de paiement), utiliser l'**agent local** fourni dans `agent/` : un script Python qui lie le WhatsApp du centre comme appareil connecté (QR code) et envoie les mêmes rappels depuis un PC du centre. Aucun compte Meta, aucune vérification, aucun document.

Principe (modèle « pull », aucun tunnel ni port ouvert) :

1. `GET /api/whatsapp-agent/pending` réserve les factures dues et les renvoie ;
2. le script envoie chaque message avec le WhatsApp lié ;
3. `POST /api/whatsapp-agent/report` enregistre le résultat et crée la notification interne.

Une facture n'est envoyée qu'une fois : réservation (`WHATSAPP_REMINDER_CLAIM`), puis journal `WHATSAPP_REMINDER`. Si le PC s'arrête, la réservation expire au bout de 6 h et le rappel est retenté.

Mise en place :

1. Sur Vercel, ajouter `WHATSAPP_AGENT_SECRET` (32+ caractères aléatoires) et **passer `WHATSAPP_MODE=off`** pour éviter un double envoi avec le canal officiel. Redéployer.
2. Sur le PC du centre : installer Python 3.10+, puis suivre `agent/README.md` (`pip install -r agent/requirements.txt`, copier `agent/.env.example` vers `agent/.env`, renseigner la même clé).
3. Lier le téléphone une fois : `python agent/whatsapp_agent.py --link` puis scanner le QR (WhatsApp > Appareils connectés).
4. Vérifier sans envoyer : `python agent/whatsapp_agent.py --dry-run`.
5. Planifier `agent/run-agent.bat` tous les jours à 09:00 via le Planificateur de tâches Windows (journal : `agent/logs/agent.log`).

Réglages utiles :

```text
WHATSAPP_AGENT_SECRET=<32+ caractères, identique dans agent/.env>
WHATSAPP_MODE=off
WHATSAPP_AGENT_MAX_PER_RUN=50   # messages max par passage (défaut 50, max 500)
WHATSAPP_CATCHUP_DAYS=1         # augmenter (ex. 7) si les passages sont espacés
```

> **Limites à connaître** : ce n'est pas l'API officielle (conditions d'utilisation WhatsApp, risque de bannissement du numéro), le PC doit être allumé et connecté, le téléphone doit rester lié, et un gros volume en une fois est déconseillé. Préférer un numéro dédié au centre. Pour revenir au canal officiel plus tard : `WHATSAPP_MODE=live` et retirer `WHATSAPP_AGENT_SECRET`.

---

## 7. Sauvegarde et exploitation

- **Neon** : activer la restauration à un instant donné (PITR) si disponible sur le plan.
- **Dump manuel** (sauvegarde complète, à conserver hors du serveur) :

```powershell
pg_dump "postgresql://USER:PASSWORD@ep-xxx.region.aws.neon.tech/neondb?sslmode=require" --format=custom --file=backup.dump
```

- **Restauration** : restaurer de préférence dans une base vide (Neon → nouvelle branche/base), puis vérifier les compteurs avant de basculer :

```powershell
pg_restore --dbname="postgresql://USER:PASSWORD@ep-xxx.region.aws.neon.tech/neondb_restore?sslmode=require" --no-owner backup.dump
```

- **Test de restauration** : une sauvegarde n'est fiable que si elle a déjà été restaurée. Faire un essai au moins une fois après la mise en service, et vérifier le nombre d'élèves / factures / utilisateurs.
- **Limitation de débit** : la protection anti-brute-force du login est stockée en mémoire, par instance serverless. Elle ralentit les attaques mais ne constitue pas un quota global ; pour un quota strict, ajouter un rate limit au niveau Vercel (WAF) ou un stockage partagé.
- **Rotation des secrets** : changer `AUTH_SECRET` déconnecte tous les utilisateurs (normal). Changer `CRON_SECRET` impose de mettre à jour le cron.
- **Mises à jour** : `npm run db:deploy` sur l'URL **directe** avant de redéployer sur Vercel.

---

## 8. Checklist finale

- [ ] Base Neon créée, URLs directe + pooled notées
- [ ] `npm run db:deploy` exécuté sur l'URL directe
- [ ] `npm run db:bootstrap` exécuté (1 école + 1 admin)
- [ ] `npm run db:blank-check` → OK
- [ ] Dépôt GitHub privé créé, code poussé (sans `.env`)
- [ ] Projet Vercel importé, Node 22.x
- [ ] `DATABASE_URL` = pooled, `AUTH_SECRET` et `CRON_SECRET` définis
- [ ] `/api/health` → `db: up`
- [ ] Connexion admin OK, listes vides
- [ ] Cron externe en POST avec `Authorization: Bearer`
- [ ] Sauvegarde / PITR activée
