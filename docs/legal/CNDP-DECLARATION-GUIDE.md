# CNDP declaration guide (Law 09-08) — answers ready to copy

> **15 Dec 2026: the CNDP replied.** Use **`CNDP-FILE.md`** to file (forms F214 + F118, SAFF as the controller). This guide stays as background; where they differ, `CNDP-FILE.md` wins.

*Prepared 28 Nov 2026 from what SAFF actually does in its code. Not legal advice. The CNDP's forms change: use the current form on www.cndp.ma and map these answers to its fields. When unsure, ask the CNDP directly (it is their job, and free).*

## 0. Before you start

- You need: the **auto-entrepreneur registration** (name, ICE / registration number, address), a **contact email** (`contact@joinsaff.app`), and the **production hosting region** (choose an EU region in Supabase, e.g. Frankfurt or Paris, and write it below).
- The declaration is **free**. Keep a copy of everything you submit and the receipt number; it goes into `COMPANY.cndp` in `src/features/legal/content.ts`.

## ⚠️ 1. Question to settle first with the CNDP: who is the "responsable du traitement"?

Two possible set-ups:
- **A. SAFF is the data controller** for the queue service (recommended to propose): SAFF decides how the data is processed, for every shop. **One declaration, by SAFF.** The barbershops are users of the service.
- **B. Each barbershop is the controller and SAFF its processor (sous-traitant):** then, in principle, **every shop would have to declare**, which is heavy for small barbers.

Ask the CNDP which one fits. If they confirm **A**, the privacy policy must be adjusted: today it says the shop is responsible (`src/features/legal/content.ts`, section "Who is responsible"). Tell Claude the answer and the texts will be updated.

## 2. The answers

**Responsable du traitement (controller)**
`[Your full name], auto-entrepreneur, [ICE / registration no.], [address], contact@joinsaff.app` — trade name **SAFF / صفّ**, website `https://joinsaff.app`.

**Dénomination du traitement (name of the processing)**
Gestion de files d'attente numériques pour salons de coiffure (SAFF) / Digital queue management for barbershops.

**Finalités (purposes)**
1. Gérer la place du client dans la file d'attente d'un salon et lui afficher son ticket.
2. Avec son consentement explicite, lui envoyer des messages WhatsApp liés uniquement à ce ticket (lien du ticket, approche de son tour, fermeture de la file).
3. Prévenir les abus et sécuriser le service (limitation des tentatives, contrôle anti-robots).
4. Fournir au salon des statistiques agrégées sans données nominatives (nombre de clients, temps d'attente).
5. Gérer les comptes des coiffeurs (connexion, rôles) et l'administration du service.
*No marketing, no profiling, no sale of data, no AI training.*

**Base légale**
Consentement explicite du client (case non cochée par défaut, version du texte et heure enregistrées) ; exécution du service demandé par le client et par le salon.

**Catégories de personnes concernées**
- Clients des salons qui rejoignent une file (adultes ; un parent rejoint pour un enfant de moins de 16 ans).
- Coiffeurs et propriétaires de salons (utilisateurs professionnels).
- Membres de l'équipe SAFF (administrateurs).

**Données traitées**
| Who | Data |
|---|---|
| Customers | Prénom ; numéro de mobile (format international) ; langue ; consentement (version du texte + horodatage) ; numéro de ticket et horodatages (inscription, appel, service, fin) ; statut des messages WhatsApp (envoyé, remis, lu) |
| Barbers | Adresse e-mail ; nom (facultatif) ; téléphone (facultatif) ; salons et rôle ; horaires de connexion ; acceptation des conditions (version + date) ; journal des actions (ex. affichage d'un numéro client) |
| SAFF admins | E-mail ; second facteur d'authentification (application) ; journal d'administration |
| Technical | Empreinte cryptographique (HMAC, irréversible) de l'adresse IP et du numéro pour limiter les abus ; contrôle anti-robots Cloudflare Turnstile |
*No sensitive data (health, religion, etc.), no ID card numbers, no location, no payment data.*

**Source des données**
Directement auprès de la personne (formulaire du client, comptes créés par l'équipe SAFF pour les coiffeurs).

**Destinataires**
- Les coiffeurs du salon concerné : prénom et numéro de ticket. **Le numéro de téléphone est masqué** ; il ne peut être affiché que pour appeler le client au sujet de son ticket, et chaque affichage est journalisé.
- L'équipe SAFF : support et sécurité uniquement.
- Sous-traitants techniques (voir transferts).
*Never sold or shared for advertising.*

**Durée de conservation**
- Prénom et numéro du client : **supprimés automatiquement 30 jours** après la fin du ticket (statistiques conservées sans données nominatives).
- Empreintes anti-abus : supprimées après 1 jour.
- Comptes coiffeurs : tant que le salon utilise SAFF ; supprimés sur demande ensuite.
- Journal d'administration : conservé pour la sécurité, sans numéro de téléphone.
- Sauvegardes chiffrées (restauration après incident uniquement) : **7 jours**. Un prénom ou un numéro peut donc exister au plus ~37 jours au total ; après une demande de suppression, il disparaît des sauvegardes sous 7 jours.
- Journaux techniques des hébergeurs (adresses IP, requêtes) : quelques jours, selon le prestataire.

**Droits des personnes et modalités d'exercice**
Information (politique de confidentialité sur `https://joinsaff.app/privacy`, lien sur la page d'inscription) ; accès, rectification, opposition et suppression par e-mail à `contact@joinsaff.app`, réponse sous 30 jours ; outil interne de suppression sur demande (efface prénom et numéro dans tous les salons) ; le client peut aussi quitter la file à tout moment.

**Mesures de sécurité**
- Chiffrement en transit (HTTPS/TLS partout) et au repos (chiffrement des disques de l'hébergeur).
- Contrôle d'accès strict en base de données (chaque salon ne voit que ses données ; refus par défaut).
- Numéro de téléphone jamais affiché publiquement, masqué aux coiffeurs, affichage journalisé et limité.
- Liens de ticket privés signés cryptographiquement (HMAC), révocables.
- Administrateurs : double authentification obligatoire ; journal d'administration non modifiable.
- Limitation des tentatives et contrôle anti-robots ; mots de passe d'au moins 10 caractères.
- Mot de passe actuel exigé pour changer de mot de passe ; mots de passe temporaires à changer à la première connexion ; comptes désactivables immédiatement.
- Anonymisation automatique quotidienne ; sauvegardes quotidiennes **chiffrées** (clé privée conservée hors ligne), gardées 7 jours ; surveillance du service.
- Journaux applicatifs sans données personnelles (seul le type d'erreur est enregistré) ; adresses IP et numéros utilisés pour les limites anti-abus seulement sous forme hachée (HMAC), supprimés après 1 jour.
- Protection contre les abus : limites par adresse IP, par numéro et salon, par salon ; taille des requêtes limitée ; contrôle anti-robots (Cloudflare Turnstile).
- Revue de sécurité complète du code (1er décembre 2026, outil Claude Security : 12 points de faible gravité, corrigés ou réduits et documentés) ; plus de 470 tests automatisés exécutés sur chaque modification du code.
- Procédure écrite en cas de violation de données (`docs/legal/INCIDENT-RESPONSE.md`).

**Sous-traitants et transferts hors du Maroc**
| Provider | Role | Location |
|---|---|---|
| Supabase Inc. | Base de données, authentification, fonctions serveur | Union européenne (`[region]`) ; société américaine |
| Cloudflare Inc. | Hébergement du site, contrôle anti-robots | Réseau mondial ; société américaine |
| Meta Platforms Ireland Ltd (WhatsApp Business Platform) | Envoi des messages WhatsApp acceptés | Irlande / UE, États-Unis |
| GitHub Inc. | Code source ; stockage des sauvegardes **chiffrées** (illisibles sans la clé privée de SAFF) | États-Unis ; société américaine |
Declare these transfers. Transfers to countries without equivalent protection may need a **specific CNDP authorisation**: ask which applies. Accept the providers' data processing agreements (Supabase and Cloudflare dashboards; Meta's WhatsApp Business terms) and keep copies.

**Interconnexions**
Aucune avec d'autres fichiers ou administrations.

## 3. After filing

1. Write the receipt / declaration number in `COMPANY.cndp` (tell Claude; the legal pages update).
2. If the CNDP chose set-up A, update the privacy policy's "Who is responsible" section.
3. Re-declare if the processing changes a lot (new purpose, new provider, health data for clinics).
