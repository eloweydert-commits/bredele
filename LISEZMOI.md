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

## 3. Régler la connexion (e-mail + mot de passe)

Chacun crée son compte avec son prénom, son e-mail et un mot de passe de 8 caractères minimum. Un lien « Mot de passe oublié ? » permet d'en choisir un nouveau.

Dans Supabase :

1. **Authentication → URL Configuration**
   - **Site URL :** l'adresse Vercel (`https://carnet-bredele.vercel.app`).
   - **Redirect URLs :** ajoutez la même adresse suivie de `/**` (par exemple `https://carnet-bredele.vercel.app/**`). Les liens « mot de passe oublié » en ont besoin.
2. **Authentication → Sign In / Providers → Email**
   - Laissez **Email** activé.
   - **Confirm email**, deux possibilités :
     - *Activé* (par défaut) : chaque nouveau compte reçoit un e-mail à confirmer avant de pouvoir se connecter. C'est plus sûr, mais il faut des e-mails qui arrivent (voir l'encadré ci-dessous).
     - *Désactivé* : le compte marche tout de suite, sans e-mail. C'est le plus simple entre collègues. Seul « mot de passe oublié » enverra encore un e-mail.
   - Minimum password length : 8.

> ⚠️ **Envoi d'e-mails :** l'envoi intégré à Supabase n'envoie que quelques e-mails par heure, et il est fait pour tester. Si vous gardez « Confirm email », ou pour que « mot de passe oublié » marche bien, branchez un vrai service d'envoi dans **Authentication → Emails** (ou **SMTP Settings**), par exemple Brevo, Resend ou le SMTP de votre messagerie. Vous pouvez aussi y traduire en français les modèles « Confirm signup » et « Reset password ».

## 4. Utilisation

1. La première personne crée son compte (prénom, e-mail, mot de passe), puis **crée le carnet** de sa famille.
2. Elle clique sur **Inviter** (en haut de la page), copie le lien et l'envoie à ses proches. Le lien marche 30 jours.
3. La personne invitée ouvre le lien, crée son compte ou se connecte, et arrive directement dans le carnet.
4. Chaque collègue qui veut son propre carnet ouvre simplement l'adresse du site, crée son compte et crée son carnet.

Les cases cochées par la famille apparaissent en direct, sans recharger la page.

## Contenu du dossier

| Fichier | Rôle |
|---|---|
| `index.html` | L'appli : recettes, suivi, boîtes, album, fiches |
| `carnet-supabase.js` | Connexion (e-mail + mot de passe), carnets de famille, invitations, enregistrement et photos sur Supabase |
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
