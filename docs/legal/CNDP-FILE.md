# SAFF — CNDP notification file (ready to copy)

*Prepared 15 Dec 2026 from the CNDP's reply (email after a phone call), the official texts it cites (Délibération n° 32-2015, Délibération n° 236-2015, CNDP model notices) and what SAFF actually does in its code. Not legal advice: have the lawyer read this file, the consent text and the privacy policy together before filing. Replaces section 2 of `CNDP-DECLARATION-GUIDE.md` where they differ.*

## 0. What the CNDP asked for

| Filing | Form | Why |
|---|---|---|
| **Déclaration normale** conforme à la Délibération n° 32-2015 (*gestion des clients*) | **F214** (`CNDP-Declaration-Normale-Conformement-Decision_F214_…`, attached to their email) | SAFF does **not** collect the CIN, so the simple declaration applies (not the F112 prior authorisation). |
| **Demande de transfert de données à l'étranger** (Délibération n° 236-2015) | **F118** (`CNDP-Transfert-Etranger-F118.pdf`) + **Engagement sur la continuité juridique** (attached to their email) | SAFF's providers are in the EU (adequate) and in the **United States, which is not on the CNDP's list** of adequate countries. |

**Where:** online at **https://cndp-forms.ma** (create an account, file both). Alternatives: notification@cndp.ma, https://bodigital.gov.ma, or a paper file at the CNDP, Avenue Al Arz, Secteur 4, M1 Hay Riad, Rabat.

**Order:** file before real customers use SAFF. Delibération 32-2015 art. 9: any transfer abroad must be notified **beforehand**.

## 1. Checklist of documents

| # | Document | Status | Where it comes from |
|---|---|---|---|
| 1 | Form **F214**, filled with section 2 below | To fill | CNDP attachment |
| 2 | Form **F118**, filled with section 3 below | To fill | CNDP attachment |
| 3 | **Engagement sur la continuité juridique**, signed | To sign | CNDP attachment |
| 4 | **Copie de la mention d'information** (section 4) | Ready: it is the text on the join form and `/privacy` | Screenshot of the join form ("What we keep") + PDF of `/privacy` in French |
| 5 | **Contrats de sous-traitance** with confidentiality clauses (section 5) | To download | Each provider's Data Processing Agreement (DPA) |
| 6 | **Document attestant du pouvoir de signature** (RC / auto-entrepreneur certificate / PV) | ⚠️ **Blocked until the business is registered** | Registration office |
| 7 | Production hosting region confirmed (EU) | To check | Supabase dashboard → Project settings → Region (Frankfurt = Germany, or Paris = France) |

## 2. Form F214: answers (déclaration normale, Délibération 32-2015)

**Responsable du traitement**
`[Nom complet], auto-entrepreneur, ICE [n°], [adresse], contact@joinsaff.app` — nom commercial **SAFF / صفّ**, site `https://joinsaff.app`.
SAFF est le responsable du traitement pour le service de file d'attente, dans tous les salons qui l'utilisent (one declaration for all shops, as the CNDP's reply implies).

**Dénomination du traitement**
Gestion des clients — file d'attente numérique pour salons de coiffure (SAFF).

**Finalités** (mapped to Délibération 32-2015, art. 2)
1. *Gestion des commandes et des prestations* : gérer la place du client dans la file d'attente du salon qu'il choisit, lui afficher son ticket et le prévenir de son tour (WhatsApp, avec son consentement, ou notification du navigateur s'il l'active).
2. *Établissement de statistiques commerciales* : statistiques agrégées, sans données nominatives, pour le salon (clients servis, temps d'attente).
3. *Gestion des contrats et des comptes clients* : comptes des coiffeurs et propriétaires de salons (clients professionnels de SAFF), abonnements et paiements des salons.
4. Sécurité du service : prévention des abus (limitation des tentatives, contrôle anti-robots).
**Aucune** prospection, publicité, profilage, vente de données ou entraînement d'IA.

> ⚠️ Point to confirm with the CNDP: Délibération 32-2015 lists commercial purposes (orders, invoices, accounting, statistics, prospection, loyalty). A queue ticket is a service request, so purpose 1 fits *gestion des commandes*; the notifications are part of delivering that service. If the CNDP sees it differently, it may ask for a declaration outside the standard model. Ask when filing.

**Base légale**
Consentement explicite du client (case non cochée par défaut ; version du texte et heure enregistrées) ; exécution du service demandé par le client et du contrat avec le salon.

**Catégories de personnes concernées**
- Clients des salons qui rejoignent une file.
- Coiffeurs et propriétaires de salons (représentants des clients professionnels).
- Membres de l'équipe SAFF (administrateurs).

**Données collectées** (all within Délibération 32-2015, art. 3)
| Personnes | Données | Catégorie (art. 3) |
|---|---|---|
| Clients | Prénom ; numéro de mobile ; langue ; consentement (version du texte + horodatage) ; numéro de ticket, coiffeur choisi et horodatages (inscription, appel, service, fin) ; statut des messages WhatsApp (envoyé, remis, lu) ; **si le client active les alertes** : adresse technique de notification et clé générées par son navigateur (sans nom ni numéro) | a) identité ; b) transaction ; c) suivi de la relation |
| Coiffeurs / propriétaires | E-mail ; nom (facultatif) ; salons et rôle ; horaires de connexion ; acceptation des conditions ; journal des actions ; pour le propriétaire : abonnement, paiements enregistrés (montant, mode) | a) identité ; b) transaction ; d) règlements |
| Administrateurs SAFF | E-mail ; second facteur ; journal d'administration | a) identité |
| Technique | Empreinte irréversible (HMAC) de l'adresse IP et du numéro, pour limiter les abus | — |
**Pas de CIN**, pas de données sensibles, pas de localisation, pas de données bancaires (paiements des salons en espèces ou virement, notés à la main).

**Source** : directement auprès de la personne (formulaire du client ; comptes créés par l'équipe SAFF pour les salons).

**Destinataires** (art. 6)
- Le salon choisi par le client : prénom et numéro de ticket. **Le numéro de téléphone est masqué** ; il ne peut être affiché que pour appeler le client au sujet de son ticket, chaque affichage est journalisé et limité.
- L'équipe SAFF : support et sécurité uniquement.
- Prestataires techniques liés par contrat (section 3 et 5).
- Autorités judiciaires, sur réquisition légale.
Jamais vendu ni partagé à des fins publicitaires.

**Durée de conservation** (art. 4)
- Prénom et numéro du client : **supprimés automatiquement 30 jours** après la fin du ticket (statistiques conservées sans données nominatives).
- Adresse de notification du navigateur : supprimée dès la fin du ticket (au plus 1 heure après).
- Empreintes anti-abus : 1 jour.
- Comptes coiffeurs : tant que le salon utilise SAFF ; supprimés sur demande ensuite.
- Paiements des salons : durée légale de conservation comptable.
- Sauvegardes chiffrées : 7 jours.

**Droits des personnes** (art. 5)
Information sur le formulaire (mention d'information, section 4) et sur `https://joinsaff.app/privacy` ; accès, rectification et opposition par e-mail à `contact@joinsaff.app`, réponse sous 30 jours ; outil interne de suppression (efface prénom et numéro dans tous les salons) ; le client peut quitter la file à tout moment.

**Sécurité** (art. 7): copy the "Mesures de sécurité" list from `CNDP-DECLARATION-GUIDE.md` §2, and add:
- Notifications du navigateur chiffrées de bout en bout (RFC 8291) : les services de notification ne peuvent pas lire le message ; envoi limité aux services officiels des navigateurs.
- Plus de 750 tests automatisés exécutés à chaque modification du code.

**Interconnexions** : aucune avec d'autres fichiers ou administrations.

## 3. Form F118: transfer abroad

The CNDP's list of countries with adequate protection (Délibération 236-2015) includes **Germany, France, Ireland** and the other EU countries, but **not the United States**. For the United States, article 44 of Law 09-08 applies; SAFF relies on **contractual clauses** with each provider (their DPA, which includes standard contractual clauses) and, for notifications, on the customer's **express consent**.

| Destinataire | Pays | Pays adéquat (236-2015) ? | Données | Finalité | Garantie / base |
|---|---|---|---|---|---|
| Supabase Inc. | Hébergement **Union européenne** (`[Allemagne / France]`) ; société américaine | Oui pour le lieu d'hébergement ; non pour la société mère | Toutes les données du service (section 2) | Base de données, authentification, fonctions serveur | Hébergement UE + DPA Supabase (clauses contractuelles types) |
| Cloudflare Inc. | États-Unis (réseau mondial) | Non | Adresse IP et données techniques des visites ; contrôle anti-robots | Hébergement du site, protection anti-robots | DPA Cloudflare (clauses contractuelles types) — art. 44 |
| Meta Platforms Ireland Ltd (WhatsApp Business Platform) | Irlande ; traitement possible aux États-Unis | Oui (Irlande) ; non (États-Unis) | Numéro du client, nom du salon, numéro de ticket, lien du ticket | Envoi des messages WhatsApp acceptés | Conditions WhatsApp Business et DPA Meta (clauses contractuelles types) + consentement exprès du client |
| GitHub Inc. | États-Unis | Non | **Sauvegardes chiffrées** (illisibles sans la clé privée de SAFF, conservée hors ligne) | Restauration après incident | DPA GitHub (clauses contractuelles types) — art. 44 ; données chiffrées |
| Services de notification des navigateurs : Google (FCM), Apple, Mozilla, Microsoft | États-Unis | Non | Adresse technique de notification ; message **chiffré de bout en bout** | Prévenir le client de son tour s'il a activé les alertes | Consentement exprès (bouton « M'alerter » + autorisation du navigateur) — art. 44 |

Sign and attach the **Engagement sur la continuité juridique** from the CNDP's email.

## 4. Mention d'information (CNDP model "Formulaire")

Shown on the join form (the "What we keep, and for how long" layer, `join.consent`, version `draft-2026-12`) and repeated in the privacy policy. French version, as filed:

> Par ce formulaire, SAFF (exploité par [Nom]) collecte votre prénom et votre numéro de téléphone pour gérer votre place dans la file de [salon] et vous prévenir de votre tour par WhatsApp ou par une notification. J'accepte ce traitement. Aucune publicité. Le salon voit votre prénom ; votre numéro reste masqué. Vos données sont traitées par les prestataires techniques de SAFF au Maroc et à l'étranger (Union européenne, Irlande, États-Unis : Supabase, Cloudflare, Meta/WhatsApp, GitHub, services de notification des navigateurs), conformément à la demande de transfert déposée auprès de la CNDP. Elles sont supprimées 30 jours après votre ticket. CNDP : [numéro de récépissé]. Pour vos droits d'accès, de rectification et d'opposition (loi 09-08) : contact@joinsaff.app.

It contains everything Délibération 32-2015 art. 5 requires: controller, the processing, the data, the recipients (including abroad), the purpose, the rights contact, and the CNDP receipt number. Arabic and English versions are in `src/i18n/locales/{ar,en}.ts`.

## 5. Contrats de sous-traitance

You do not write contracts with these providers: accept each one's Data Processing Agreement (DPA) and download a PDF copy for the file. Look for "DPA", "Data Processing Addendum" or "Data Protection Agreement" in the provider's dashboard or legal pages (menus change; ask Claude if you cannot find one):
- **Supabase** (signed in the dashboard).
- **Cloudflare** (accepted in the account settings).
- **Meta**: WhatsApp Business terms and Meta's data processing terms, accepted with the WhatsApp Business account.
- **GitHub**: the GitHub Data Protection Agreement.
The browser notification services have no contract with SAFF: they deliver a message the customer's own browser asked for; the basis is the customer's consent (section 3).

If SAFF later hires a person or company with access to data (support, developer), use the CNDP's model security clause ("Sous-traitance" model notice) in their contract.

## 6. After filing

1. Tell Claude the **receipt numbers** (declaration and transfer): they go into `COMPANY.cndp` (`src/features/legal/company.ts`), which updates the join form notice and `/privacy` in three languages.
2. Keep a copy of everything filed and every CNDP answer.
3. File again if the processing changes a lot (a new purpose, a new provider abroad, collecting the CIN).
