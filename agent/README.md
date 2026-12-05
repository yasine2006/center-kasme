# Agent WhatsApp local (sans Meta Business)

Ce dossier contient un petit script Python qui envoie les rappels de paiement
depuis **le WhatsApp du centre**, sans compte Meta Business, sans verification
et sans documents.

## Comment ca marche

```
Ordinateur du centre                          Site (Vercel)
┌──────────────────────────┐        ┌────────────────────────────┐
│ whatsapp_agent.py        │  GET   │ /api/whatsapp-agent/pending │
│  (neonize + session WA)  │ ─────> │  reserve les factures dues  │
│                          │        │                            │
│  envoie les messages     │  POST  │ /api/whatsapp-agent/report  │
│  avec le WhatsApp lie    │ ─────> │  historique + notification  │
└──────────────────────────┘        └────────────────────────────┘
```

- Le script **tire** les rappels depuis le site : aucune adresse publique, aucun
  tunnel, aucun port a ouvrir.
- Une facture n'est envoyee **qu'une seule fois** : le site la reserve avant
  l'envoi (`WHATSAPP_REMINDER_CLAIM`) puis enregistre le resultat.
- Si le PC ou le site tombe en panne, la reservation expire et le rappel sera
  retente au prochain passage.
- Le meme rappel que le canal officiel est utilise : nom de l'eleve, periode et
  reste a payer, en francais.

> **Important** : ce n'est pas l'API officielle WhatsApp. C'est un appareil
> connecte (comme WhatsApp Web). C'est autorise par WhatsApp pour un usage
> normal, mais l'envoi automatique en masse reste contraire aux conditions
> d'utilisation et peut faire bannir le numero. Utilisez de preference un numero
> dedie au centre et respectez les pauses entre les messages.

## Prerequis

- Un PC Windows allume et connecte a Internet aux heures d'envoi.
- Python 3.10 ou plus recent (`python --version`).
- Le telephone du centre avec WhatsApp, pour scanner un QR code **une fois**.
- Le telephone doit rester connecte a Internet (les messages partent du PC,
  mais WhatsApp peut demander la verification de l'appareil).

## Installation

```powershell
cd agent
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
notepad .env
```

Dans `.env`, renseignez `WHATSAPP_AGENT_SECRET` (voir ci-dessous) et laissez
`APP_URL` sur l'adresse de production.

### Cote Vercel

Dans **Settings > Environment Variables** :

| Variable | Valeur |
| --- | --- |
| `WHATSAPP_AGENT_SECRET` | une chaine aleatoire de 32+ caracteres |
| `WHATSAPP_MODE` | `off` (evite que le cron tente aussi l'envoi officiel) |
| `WHATSAPP_AGENT_MAX_PER_RUN` | optionnel, `50` par defaut (max 500) |
| `WHATSAPP_CATCHUP_DAYS` | optionnel, `1` par defaut |

Generez la cle avec :

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Copiez la **meme** valeur dans `.env` (`WHATSAPP_AGENT_SECRET`) et sur Vercel,
puis **redeployez** le projet.

## Liaison du telephone (une seule fois)

```powershell
python whatsapp_agent.py --link
```

- Le script affiche et enregistre le QR code dans `agent/wa_qr.png`.
- Sur le telephone : **WhatsApp > Appareils connectes > Connecter un appareil**.
- Scannez le QR. Quand "Appareil lie" s'affiche, c'est termine.
- La session est stockee dans `wa_session.sqlite3` : ne la supprimez pas, ne la
  commitez pas.

## Verification sans envoyer

```powershell
python whatsapp_agent.py --dry-run
```

Affiche les destinataires masques et le texte exact de chaque rappel. Rien n'est
envoye et aucune facture n'est reservee.

## Envoi reel

```powershell
python whatsapp_agent.py
```

Le script :

1. transmet les resultats restes en attente (`wa_outbox.jsonl`) ;
2. demande au site les factures dont l'echeance est atteinte ;
3. se connecte a WhatsApp avec la session liee ;
4. envoie les messages avec une pause aleatoire (15-30 s par defaut) ;
5. enregistre chaque resultat sur le site.

### Test avec votre propre numero

Dans l'interface, remplacez temporairement le telephone d'un eleve par le votre
(format `06...` ou `+2126...`), attendez qu'une facture soit due, lancez
`--dry-run` puis l'envoi. Remettez ensuite le vrai numero.

## Planification automatique (tous les jours)

1. Ouvrez **Planificateur de taches** Windows > **Creer une tache de base**.
2. Nom : `Rappels WhatsApp Elite Centre`.
3. Declencheur : **Tous les jours** a **09:00**.
4. Action : **Demarrer un programme**.
   - Programme : `C:\...\center-kasme\agent\run-agent.bat`
   - Demarrer dans : `C:\...\center-kasme\agent`
5. Cochez **Executer meme si l'utilisateur n'est pas connecte** (mot de passe
   Windows demande) et decochez l'arret si l'ordinateur passe sur batterie.
6. Testez avec **Executer** : le journal est dans `agent\logs\agent.log`.

Vous pouvez ajouter un second declencheur (ex. 15:00) si le centre a beaucoup
d'eleves : chaque passage envoie au plus `WHATSAPP_AGENT_MAX_PER_RUN` messages
et le suivant prend la suite.

## Depannage

| Message | Cause / solution |
| --- | --- |
| `WHATSAPP_AGENT_SECRET est vide` | Copiez `.env.example` vers `.env` et remplissez la cle. |
| `401` | La cle du fichier `.env` ne correspond pas a celle de Vercel (ou redeploiement manquant). |
| `409 ... WHATSAPP_MODE=live` | Passez `WHATSAPP_MODE=off` sur Vercel pour utiliser l'agent local. |
| QR code non scanne | Relancez `--link`, ouvrez `agent/wa_qr.png`, scannez rapidement. |
| `WhatsApp n'est pas connecte` | Le telephone a deconnecte l'appareil : relancez `--link`. |
| `Aucun rappel a envoyer` | Aucune facture n'arrive a echeance aujourd'hui (ou deja envoyee). |
| Beaucoup de rappels en attente | Le plafond par passage est atteint : augmentez `WHATSAPP_AGENT_MAX_PER_RUN` ou ajoutez un passage. |
| Numero deconnecte / banni | Utilisez un autre numero et relancez `--link`. |

## Desactiver l'agent

1. Supprimez la tache dans le Planificateur de taches.
2. Supprimez `WHATSAPP_AGENT_SECRET` sur Vercel (les endpoints repondront 503).
3. Optionnel : supprimez `agent/wa_session.sqlite3` et le dossier `agent/.venv`.

## Fichiers a ne jamais committer

Ajoutez ces lignes au `.gitignore` racine si necessaire :

```
agent/.env
agent/.venv/
agent/wa_session.sqlite3
agent/wa_session.sqlite3-*
agent/wa_qr.png
agent/wa_outbox.jsonl
agent/logs/
```
