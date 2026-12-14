# Le carnet des Bredele — version web

Une appli pour choisir ses recettes de Noël, suivre la pâte, la cuisson et l'assemblage, compter les biscuits et remplir les boîtes à offrir, avec les fiches à imprimer pour les adultes et pour les enfants.

Chaque famille a **son propre carnet**. Le premier qui se connecte crée le carnet, puis invite sa famille avec un lien. Personne d'autre ne voit ses choix, ses notes ni ses photos.

- **Hébergement de la page :** Vercel (gratuit). C'est un site statique, sans étape de build.
- **Comptes, données et photos :** Supabase (gratuit pour cet usage).

---

## 1. Créer le projet Supabase (10 minutes)

1. Sur [supabase.com](https://supabase.com), créez un projet. Prenez une région en Europe (Paris ou Francfort).
2. Allez dans **SQL Editor**, puis **New query**. Collez tout le contenu de `supabase/schema.sql` et cliquez sur **Run**.
   Ce script crée les tables, les règles d'accès, le dossier privé des photos et le temps réel. Vous pouvez le relancer sans risque.
3. Allez dans **Project Settings**, puis **API** (ou **API Keys**), et copiez deux valeurs :
   - l'**URL du projet** (`https://xxxx.supabase.co`) ;
   - la **clé anon / publishable**. **Pas** la clé `service_role` ou `secret` : celle-là ne doit jamais aller dans la page.
4. Ouvrez `config.js` et collez-y ces deux valeurs.

## 2. Mettre en ligne sur Vercel (5 minutes)

Choisissez l'une des deux méthodes :

- **Avec GitHub :** mettez ce dossier dans un dépôt, puis dans Vercel faites **Add New**, **Project** et importez le dépôt.
  - Framework Preset : **Other**
  - Build Command : *vide*
  - Output Directory : `.` (la racine)
- **Sans GitHub :** avec la ligne de commande Vercel, placez-vous dans ce dossier et lancez `npx vercel deploy --prod`.

Notez l'adresse obtenue, par exemple `https://carnet-bredele.vercel.app`.

## 3. Brancher la connexion par e-mail

Dans Supabase, allez dans **Authentication**, puis **URL Configuration** :

- **Site URL :** l'adresse Vercel (`https://carnet-bredele.vercel.app`).
- **Redirect URLs :** ajoutez la même adresse, suivie de `/**` (par exemple `https://carnet-bredele.vercel.app/**`).

La connexion se fait par **lien magique** : on tape son e-mail, on clique sur le lien reçu, et c'est tout, sans mot de passe.

> ⚠️ **Limite d'envoi d'e-mails :** l'envoi d'e-mails intégré à Supabase n'envoie que quelques e-mails par heure, et il est fait pour tester. Avant d'ouvrir l'appli à plusieurs collègues, branchez un vrai service d'envoi.
> Dans Supabase, allez dans **Authentication**, puis **Emails** (ou **SMTP Settings**), et renseignez par exemple Brevo, Resend ou le SMTP de votre messagerie.
> Vous pouvez aussi traduire le modèle d'e-mail **Magic Link** en français au même endroit.

## 4. Utilisation

1. La première personne se connecte, donne son prénom et **crée le carnet** de sa famille.
2. Elle clique sur **Inviter** (en haut de la page), copie le lien et l'envoie à ses proches. Le lien marche 30 jours.
3. Chaque collègue qui veut son propre carnet ouvre simplement l'adresse du site et crée le sien.

Les cases cochées par la famille apparaissent en direct, sans recharger la page.

## Contenu du dossier

| Fichier | Rôle |
|---|---|
| `index.html` | L'appli : recettes, suivi, boîtes, album, fiches |
| `carnet-supabase.js` | Connexion, carnets de famille, invitations, enregistrement et photos sur Supabase |
| `config.js` | **À remplir** : adresse et clé publique du projet Supabase |
| `vendor/supabase.js` | Bibliothèque Supabase (version 2.119.2), embarquée pour ne dépendre d'aucun autre site |
| `supabase/schema.sql` | Le script à lancer une fois dans Supabase |
| `adulte/*.pdf` | Fiches recettes à imprimer (A4) |
| `fiches/*.pdf`, `enfant-img/*.jpg` | Fiches illustrées pour les enfants |
| `vercel.json` | Réglages de cache pour Vercel |

## Sécurité, en bref

- Toutes les tables ont des règles d'accès (RLS) : on ne lit et on n'écrit que dans les carnets dont on est membre.
- Les photos sont dans un dossier **privé**. La page les affiche avec des liens temporaires, valables 12 heures.
- Les invitations ne sont pas lisibles : on ne peut que les utiliser, avec leur code.
- La clé mise dans `config.js` est publique par nature. Ce sont les règles ci-dessus qui protègent les données.

## Sources des recettes

Chaque fiche indique sa source (bredele.fr, *Calendrier de l'Avent gourmand* de Ma vie en vert, Les secrets de Muriel, Papilles & Pupilles, L'Atelier de Roxane, Grelinette et Cassolettes…) et renvoie vers l'original avec le bouton « Recette d'origine ». Les étapes ont été réécrites et les dessins sont originaux.
