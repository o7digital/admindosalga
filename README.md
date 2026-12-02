# Admin Dosalga

Admin de produits pour suivre les achats CJ, les couts, le shipping et la marge.

## Demarrer

```bash
npm install
npm run dev
```

## Accès administrateur

Clerk gère la création du compte sur `/sign-up`, la connexion sur `/sign-in`,
la vérification de l’email, la récupération du mot de passe et le profil sur `/account`.
Le lien « Créer un compte » est disponible sur la page de connexion. Aucun mot de passe
temporaire ni provisionnement PostgreSQL n’est nécessaire.

Une adresse autorisée n’est pas automatiquement un compte Clerk : lors de la première
visite, créer le compte et vérifier l’email. Un compte sans mot de passe utilise le code
email proposé par Clerk. Un compte réservé mais non vérifié ne donne pas accès à l’admin.

Configuration :

1. Dans l’application Clerk dédiée à Admin Dosalga, activer l’inscription par email
   avec vérification de l’adresse. Pour limiter aussi les inscriptions dans Clerk,
   utiliser sa liste d’autorisation pour `dosalga.fac@gmail.com` et
   `olivier.steineur@gmail.com`.
2. Copier `.env.example` vers `.env.local` et renseigner
   `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` et `CLERK_SECRET_KEY`, issues de la même instance.

3. Ajouter ces deux variables dans Vercel pour Preview (branche `dev`). Pour la
   production, configurer les clés de l’instance Clerk de production et ses domaines
   selon le guide de déploiement Clerk, puis redéployer : la clé publique est intégrée
   au bundle lors du build.

Les requêtes de connexion Clerk et le retour Google passent par `/__clerk` sur
le domaine Dosalga. Le middleware transmet uniquement vers l’instance configurée,
avec sa clé côté serveur, et conserve les redirections et cookies de connexion.
Les routes d’administration gardent leur contrôle de session et d’email autorisé.

Le middleware vérifie la session Clerk ; le tableau de bord et chaque API contrôlent
également la session et le compte côté serveur. Seule une adresse principale vérifiée
correspondant à l’un des deux administrateurs ci-dessus ouvre l’accès au catalogue.
Les autres comptes voient `/access-denied`. Les écritures exigent une origine identique
et les réponses authentifiées ne sont jamais mises en cache dans le CDN.
Sans clés Clerk, les formulaires affichent une indisponibilité et les API refusent
l’accès (503). Les anciens cookies et endpoints de connexion PostgreSQL sont retirés ;
les anciennes tables restent en base pour conserver l’historique des migrations.

Si une API refuse la session (401), le navigateur demande une fois un jeton Clerk
à jour et retente uniquement cette requête refusée, avec le même contenu. Une erreur
réseau ou une réponse 5xx ne relance jamais une écriture. Si le renouvellement échoue,
les appels API sont suspendus et une invitation en espagnol propose une connexion dans
un autre onglet. Le catalogue et les formulaires restent montés pour conserver les
saisies. Au retour dans l’onglet, un contrôle en lecture seule de `/api/auth/session`
doit réussir avant de reprendre les appels et le rafraîchissement du catalogue.

`DATABASE_URL` et `DATABASE_URL_NON_POOLING` restent nécessaires au catalogue et aux
scripts de base de données. Vérifications : `npm test`, `npm run build`, puis
`AUTH_TEST_BASE_URL=http://localhost:3000 npm run test:auth` contre l’application lancée.
Le test HTTP contrôle aussi le refus des anciens cookies et des tentatives de contournement
du middleware. Ajouter `AUTH_TEST_CLERK_CONFIGURED=1` si les clés sont configurées.
Les variables facultatives `AUTH_TEST_SESSION_COOKIE` et `AUTH_TEST_DENIED_SESSION_COOKIE`
permettent de vérifier des sessions Clerk réelles, respectivement autorisée et refusée.

Références : [Pages Router et sessions Clerk](https://clerk.com/docs/reference/nextjs/pages-router/get-auth),
[déploiement Clerk en production](https://clerk.com/docs/guides/development/deployment/production).

## Connexions

L'admin importe les catalogues depuis les deux backends WooCommerce:

- `https://wp-dosalga-mx.o7digitalgroup.com`
- `https://wp-dosalga-us.o7digitalgroup.com`

Pour activer la synchronisation CJdropshipping en direct, configurer la variable serveur
`CJ_API_KEY`. L'admin échange cette clé contre un jeton CJ côté serveur; aucun secret CJ
n'est envoyé au navigateur. `CJ_ACCESS_TOKEN` peut aussi être utilisé temporairement.

La synchronisation de coût CJ fonctionne par lots de quatre produits. Elle met à jour le
coût CJ et conserve séparément le stock CJ, sans écraser le stock de vente WooCommerce.
L'import d'un produit individuel peut également récupérer les routes et coûts de livraison.

### Synchronisation automatique CJ / WooCommerce — MX et US

Un cron Vercel appelle `GET /api/catalog/sync` toutes les dix minutes, même quand
l’admin est fermé. `CRON_SECRET` doit être configuré en production ; les appels
sans ce secret sont refusés. Le bouton « Synchroniser maintenant » utilise une
session administrateur et la protection d’origine habituelle via `POST`.

Les trois sources sont indépendantes : WooCommerce MX, WooCommerce US et
**CJ My Products** (`/product/myProduct/query`, catalogue du compte uniquement).
Chaque source parcourt toutes ses pages. Un curseur PostgreSQL reprend au prochain
passage si le budget de temps est atteint ; un échec de page n’est jamais marqué
comme un import complet. Un verrou avec expiration empêche les exécutions parallèles.
Le tableau affiche la dernière vérification et les erreurs par source. La migration
`012_catalog_sync.sql` prépare cet état persistant.

Les nouveautés WooCommerce, y compris les brouillons, arrivent dans le marché
correspondant en attente de contrôle. Les ajouts CJ sans fiche WooCommerce arrivent
dans les deux files MX et US, avec prix de vente nul, devises séparées et transport
non confirmé. Le coût catalogue CJ est indicatif : il ne remplace pas le coût vérifié
des variantes. Pour publier un produit ajouté seulement dans My Products, il faut
d’abord le lister dans WooCommerce pour ce marché depuis CJ. La synchronisation le
rattache ensuite par SKU au brouillon existant, sans dupliquer la fiche.

Les modifications sont conservées dans `store_listings.metadata.catalogSources`,
avec une empreinte stable, leurs valeurs et les champs modifiés. « Dernières données
source » permet de les examiner. Elles ne remplacent pas les décisions de prix,
la devise, le transport, les blocages ni les archives. Le premier passage établit
une référence pour les anciennes fiches. Les suivants signalent les changements ;
le retour d’un prix que l’admin vient lui-même de publier n’est pas une nouvelle
anomalie. Une validation manuelle par publication du prix acquitte uniquement les
données source effectivement vues, sans effacer une modification arrivée entre-temps.

`POST /api/wp/intake` récupère aussi les nouveautés des snapshots Railway MX et US
à l’ouverture et toutes les 30 secondes tant que le dashboard est visible. Ce chemin
rapide et les imports manuels préservent les données et décisions de synchronisation.
L’import utilise les catalogues des boutiques, jamais la sélection publique déjà filtrée.
Aucun email n’est lu et aucun produit n’est automatiquement mis en vente.

**Prérequis CJ :** réactiver l’API du compte dans My CJ → Authorize → API Stores.
Un refus « API access has been disabled » est affiché comme bloqué, tandis que les
imports WooCommerce MX et US continuent. `CJ_API_KEY` permet de renouveler les jetons ;
`CJ_ACCESS_TOKEN` reste utilisable si valide. La pagination CJ est vérifiée d’après la
réponse, afin de refuser une API qui renverrait indéfiniment la première page.

Vérifications : `npm test`, `npm run build`, puis `npm run test:auth` contre
l’application lancée. `CATALOG_TEST_DATABASE_URL=… npm run test:catalog-sync` exerce
les vraies requêtes PostgreSQL dans un schéma temporaire isolé et supprimé à la fin :
rattachement des produits US, absence de doublons, protection des prix/blocages/archives,
préservation des imports manuels et modification arrivant pendant une validation.

Le statut local « Active » seul ne publie pas un produit. Le storefront MX exige une
`wooPricePublication.state = woo_verified` correspondant exactement au `savedAt` de la
dernière proposition, une fiche active et non bloquée et un produit non archivé.

## Prix WooCommerce (US / MX)

Chaque fiche affiche les coûts CJ, le transport, le prix de vente et le prix Railway en
grand, puis toutes les variantes connues directement dans la liste. « Editar un precio
por variante » charge toutes les variantes WooCommerce et permet un prix distinct par
taille/SKU, avec coût CJ, transport, coût total et marge sur la même ligne. Le rapprochement
CJ utilise uniquement un SKU exact et unique ; les lignes sans correspondance restent
visibles avec leurs coûts à confirmer. Le prix général reste disponible pour appliquer
le même prix à toutes les variantes. La devise, la livraison incluse et les délais min/max
se règlent sur la fiche.

Les prix individuels sont conservés dans la proposition et la confirmation WooCommerce
(`variantPrices`). La publication vérifie la liste complète des identifiants/SKU avant
toute écriture distante et relit chaque prix. Le prix Railway du parent correspond au
minimum des prix de variantes ; la fiche montre la fourchette de vente et la marge
utilise chaque coût et son prix associé lorsque les SKU sont tous rapprochés.

« Validados recientemente » trie les fiches par dernière confirmation persistée. Une
nouvelle saisie ou un brouillon sur un produit précédemment validé ne le fait pas
disparaître de cette liste ; son état courant reste indiqué. Les filtres combinent type,
marque, sous-titre, catégorie et variation avec une recherche multi-mots sans accents.
La suggestion vise 35 % de marge : coût produit et livraison incluse, convertis avec le
taux de la fiche, divisés par (1 − 35 % − frais plateforme − taxes configurées), arrondis
au centime supérieur. Sans coût CJ, ou sans coût de livraison lorsqu'elle est incluse,
la suggestion reste indisponible ; la saisie manuelle reste possible. Le taux de change
et les délais existants sont des estimations à vérifier, pas des données temps réel.

Les propositions sont enregistrées dans PostgreSQL (`store_listings.metadata.cjPriceProposal`)
via `PUT /api/cj/price-proposal`, par fiche et par marché. Les imports WooCommerce et
synchronisations CJ les préservent. Elles figurent également dans l'export CSV.
Les brouillons CJ et les anciens imports MX vers US sans identifiant WooCommerce
du marché cible restent enregistrables, mais ne proposent pas de publication ni de
blocage de vente. La fiche doit être listée dans la boutique cible depuis CJ, puis
rattachée par la synchronisation. Le prix déjà saisi est conservé. Une tentative API
directe retourne un conflit 409 explicite avant tout appel WooCommerce ou écriture
de prix Railway ; un identifiant MX d'origine ne sert jamais à publier aux US.
Ces brouillons apparaissent dans « Produits sans prix » et ne sont
pas signalés comme du stock épuisé. Les compteurs distinguent
le catalogue, les fiches WooCommerce et les brouillons à lister ; la marge moyenne et
le transport inclus excluent les brouillons sans fiche, les prix absents et les ventes bloquées.
Le bouton enregistre un brouillon. « Review & update WooCommerce » met ensuite à jour le
produit simple ou toutes ses variations dans la boutique correspondante, puis relit chaque
prix pour le vérifier. Cette opération ne modifie jamais CJ.

Les variantes WooCommerce (tailles, couleurs, styles) sont rattachées à leur produit
principal dans le tableau, sans supprimer les anciennes lignes enregistrées. Les anciens
brouillons par variante restent consultables dans l’éditeur de prix du parent ; ils ne
remplacent pas son prix. Le regroupement utilise les identifiants WooCommerce ou le lien
exact du parent, jamais le nom ou un préfixe SKU. Les imports ignorent désormais les
variantes comme fiches indépendantes. Une ancienne fiche de variante encore ouverte
publie uniquement via `/products/<parent_id>/variations/<id>`, après vérification du
parent. La publication du parent traite toutes les pages de variantes par lots de 100
et refuse une confirmation partielle ou un prix non relu.

La [documentation CJ Shop](https://developers.cjdropshipping.com/en/api/api2/api/shop.html)
documente `saveProduct` et `saveVariantBatch` pour enregistrer les produits/prix de boutique
dans CJ. La publication écrit ensuite dans WooCommerce via son API REST et vérifie chaque
produit ou variation.
Configurer côté Vercel les quatre variables secrètes `WOOCOMMERCE_MX_CONSUMER_KEY`,
`WOOCOMMERCE_MX_CONSUMER_SECRET`, `WOOCOMMERCE_US_CONSUMER_KEY` et
`WOOCOMMERCE_US_CONSUMER_SECRET`. Sans ces accès, le bouton bloque avant l'écriture CJ
pour éviter un prix différent entre CJ et WooCommerce.
Le backend US fait déjà l'objet d'une correction de devise à l'import : cette incohérence
devra être résolue avant toute écriture de prix. Aucun endpoint CJ non documenté n'est utilisé.

Vérification des calculs et validations : `node --test tests/cjPricing.test.mjs`.

## Registre de prix Railway

La devise est décidée et conservée par produit, jamais par catalogue ou par taille de
montant. `product_price_registry` contient le prix d'origine, sa devise (`USD` ou `MXN`),
le taux, le prix final et sa devise. `product_price_history` conserve chaque changement.
Une fiche USD est convertie une seule fois vers le MXN ; une fiche déjà importée en MXN
reste inchangée. La montre `wp-dosalga-mexico-12711`, publiée à 700 MXN, reste donc à
700 MXN.

Railway est mis à jour avant tout appel distant vers CJ ou WooCommerce. Le storefront lit
le prix final directement dans ce registre, ce qui évite d'attendre le cache WordPress.
WooCommerce reçoit ensuite le prix final et des métadonnées distinctes :
`dosalga_price_origin_currency` pour la devise importée et
`dosalga_price_value_currency` pour la devise du montant réellement stocké dans WP.
Le module MU prêt à installer
`wordpress/mu-plugins/dosalga-price-currency-column.php` ajoute la colonne
« Currency importée » à la liste des produits WooCommerce.

Vérification : `node --test tests/wooPricing.test.mjs tests/priceRegistry.test.mjs`.

Railway PostgreSQL est la source centrale lorsque `DATABASE_URL` est configurée. La connexion
Vercel doit obligatoirement accepter TLS. Le PgBouncer du template ne doit être utilisé sur
son URL publique qu'après activation de TLS; sinon `DATABASE_URL` pointe temporairement vers
PostgreSQL direct avec un petit pool. `DATABASE_URL_NON_POOLING` sert aux migrations.
`data/products.json` reste uniquement un
fallback de développement lorsque la base n'est pas configurée. Le stockage local du
navigateur est un cache et ne remplace plus les données PostgreSQL.

Initialiser et vérifier la base:

```bash
npm run db:migrate
npm run db:verify
```

L'endpoint `GET /api/health` confirme la connexion, le nombre de boutiques actives et le
nombre de fiches produits. Les imports WooCommerce et les synchronisations CJ sont écrits
dans PostgreSQL. Les deux WordPress restent les seules boutiques; Railway ne crée aucun
WordPress supplémentaire.

Les règles de prix par boutique et catégorie sont enregistrées dans `pricing_rules` sur
Railway. Le bouton « Price rules » de l'admin permet de choisir la devise source, la devise
affichée, le taux et le mode de lecture (`Native Woo price`, `Storefront display price` ou
`Convert source price`). La règle MX / `caps` est initialisée en `native` + MXN : elle lit
le montant WooCommerce natif et n'applique jamais la conversion USD/MXN du storefront.

Champs principaux:
- `cjCost`: cout produit chez CJ
- `cjCostCurrency`: devise du cout CJ
- `salePrice`: prix de vente
- `saleCurrency`: devise de vente
- `shippingIncluded`: si le shipping est deja inclus dans le cout CJ
- `shippingCost`: cout shipping si non inclus
- `platformFeeRate`: frais plateforme en pourcentage
- `taxRate`: taxe estimee en pourcentage

## Alertes prix et Olivia One

Le catalogue affiche les données enregistrées avant de lancer l'import des nouveautés.
Les rafraîchissements simultanés partagent une seule opération ; une seconde lecture
n'est nécessaire que si l'import a ajouté des produits. Le service DOF est chargé
séparément : les fiches utilisent d'abord leur taux enregistré, puis le dernier taux
officiel disponible pour les calculs affichés, sans modifier les prix enregistrés.

Le tableau classe les résultats avant pagination, avec 50 lignes par page.
« Produits avec prix » exclut les ventes bloquées, les fiches sans prix et les brouillons
à lister. « À vérifier » contient les ventes avec prix qui attendent une validation ;
« Produits sans prix » et « Bloqués » ont chacun leur liste. « Validés », en vert,
contient uniquement les publications WooCommerce confirmées pour le prix et la devise
actuellement affichés. Une validation réussie retire immédiatement la fiche des listes
à vérifier et sans prix, et actualise leurs compteurs ; elle ne nécessite pas de reclassement
manuel. Les anomalies de marge restent lisibles dans la fiche, sans annuler la couleur
verte de cette validation. Des données source non encore acquittées ou un nouveau prix
non confirmé remettent la fiche à vérifier.
Pendant une intervention, l'ordre des autres lignes est conservé. Une fiche validée
ou bloquée quitte aussitôt la file qui ne lui correspond plus. « Actualiser le classement »
réapplique les autres filtres et priorités ; changer de filtre libère aussi l'ordre conservé.
Les filtres, compteurs et l'export CSV portent sur tous les résultats.
Une réponse de catalogue démarrée avant une modification locale ne peut plus effacer
le prix ou le brouillon qui vient d'être enregistré.
Le champ de prix reprend le brouillon enregistré ou le prix de vente existant, même
si les coûts CJ sont absents. Le prix calculé est appliqué uniquement sur demande.
Les prix sont comparés
après conversion dans une même devise (USD, taux configuré sur la fiche). Une ligne
rouge non validée signale un prix sous le coût CJ ou une perte après transport/frais.
Les coûts de variante connus restent utilisés même avant l'obtention du devis de
transport, afin d'éviter une comparaison avec l'ancien coût du parent.
Un prix au moins cinq fois supérieur au coût CJ et au transport inclus est un avertissement
jaune, pas une erreur prouvée. La publication vérifiée reste indiquée près du prix de
vente ; elle exige aussi que le montant et la devise affichés correspondent à la confirmation.
Les devises ne sont jamais modifiées par les alertes. Le transport figure près du
coût CJ ; zéro importé est affiché comme non confirmé. Le prix MXN affiche son
équivalent USD et les conditions de livraison enregistrées.

Olivia One lit PostgreSQL quand configuré, et uniquement le JSON de développement
sinon. Le rapport retourne toutes les fiches avec anomalies, leurs SKU, montants,
motifs et actions, classés comme le tableau. Hugging Face reçoit les totaux et les
30 fiches prioritaires pour rédiger la synthèse ; le rapport détaillé reste exhaustif.
La clé existante reste côté serveur. Une erreur, un délai dépassé (25 s) ou une réponse
invalide est signalé explicitement avec un rapport de règles disponible en secours.
Tests : `node --test tests/*.test.mjs`.

## Ancien envoi conjoint vers CJ

L'ancien endpoint conjoint reste disponible pour compatibilité, mais il n'est plus utilisé par
l'interface de gestion des prix. Le dashboard publie désormais directement dans WooCommerce.
L'ancien flux vérifie le hostname de la boutique autorisée,
la devise, le produit et toutes ses variantes via l'API CJ. La confirmation indique
explicitement que le prix saisi sera envoyé à toutes les variantes listées.
`POST /api/cj/publish-price` utilise exclusivement le brouillon enregistré côté serveur.
Un verrou PostgreSQL bloque les envois concurrents et les répétitions du même brouillon.
Les résultats partiels et les réponses incertaines ne sont jamais affichés comme publiés.
Les états et identifiants de requête sont conservés dans `cjPricePublication`.

L'endpoint CJ `saveProduct` puis `saveVariantBatch` enregistre le prix du produit et de
toutes ses variantes dans CJ. La livraison incluse et les délais restent des notes de
l'admin. L'API REST WooCommerce met ensuite à jour le prix du produit simple ou de toutes
les variations. L'état `woo_verified` n'est enregistré qu'après confirmation de chaque prix.
Le statut public WooCommerce est vérifié avant toute écriture : un produit brouillon,
masqué ou non achetable y est refusé. Un ancien statut « off shelf » dans CJ ne bloque
pas la mise à jour, car `saveProduct` sert précisément à réenregistrer la fiche active.

Le bouton **Détail FX Shipping COST par sous-produit** dans le catalogue récupère les variantes CJ
(pointure, couleur, taille ou autre SKU), puis demande séquentiellement un devis
par variante pour une unité, depuis la Chine vers la destination du produit.
Les devis sont enregistrés dans Railway (`store_listings.metadata.variantFreight`)
et restent conservés lors des imports WooCommerce et des modifications de fiche.
La colonne **FX Shipping COST · USD**, placée après la boutique, affiche la
fourchette des coûts de transport des sous-produits confirmés. Son détail affiche
le coût CJ et le coût de transport USD propre à chaque SKU et méthode sélectionnée.
Le taux de change est affiché dans l'encart DOF du catalogue ; il reste utilisé
pour les conversions et calculs de marge. Les nouveaux devis distinguent le transport CJ (`logisticPrice`)
du total postal (`totalPostageFee`) : les frais éventuels figurent séparément et
restent inclus dans les totaux, les marges et les suggestions de prix. Les anciens
devis sont identifiés comme totaux postaux historiques à actualiser pour séparer
les frais. La destination est affichée dans le catalogue et dans le détail ; une
comparaison avec CJ nécessite le même pays, SKU et mode de livraison.
La méthode de livraison peut être choisie par SKU parmi les routes retournées par CJ.
Le choix par défaut réapplique une méthode à toutes les variantes et efface les
choix individuels. Un choix individuel est conservé lors d'une actualisation ;
une variante sans devis pour cette méthode reste non confirmée. La fourchette
et la marge minimale utilisent uniquement les variantes confirmées et sont
signalées comme provisoires si la couverture est incomplète. Dans ce cas, la
suggestion automatique de prix est indisponible. Les marges utilisent le prix de
vente produit affiché : elles nécessitent une vérification si WooCommerce vend
ses variantes à des prix différents. Aucun prix boutique n'est publié par ce bouton.

Le taux de référence USD/MXN affiché dans le catalogue provient directement de
l'historique DOLAR (indicateur 158) du Diario Oficial de la Federación. L'admin
vérifie le taux à l'ouverture, au retour sur l'onglet et chaque heure tant qu'il
reste visible. Le cache serveur expire après 15 minutes et au changement de
jour à Mexico. La date affichée est celle de la dernière publication disponible,
y compris les week-ends et jours fériés. Les taux enregistrés sur les produits
restent distincts. Une panne du DOF est signalée ; aucun taux d'une autre source
n'est présenté comme officiel. Les devises et prix des produits ne sont pas
modifiés automatiquement par l'actualisation de cet affichage.

### Préparation du catalogue US depuis les produits verts MX

Après `npm run db:migrate`, `npm run catalog:import-us` produit un aperçu sans
écriture. `npm run catalog:import-us -- --apply --backup=<fichier-prive.json>`
importe les références dont la dernière proposition de prix a été vérifiée dans
WooCommerce. Le fichier de sauvegarde est obligatoire et créé avec des droits
restreints ; il doit rester hors Git.

Les SKU US existants sont conservés. Les nouvelles fiches US réutilisent l'identité
produit/CJ, mais restent à vérifier, sans identifiant WooCommerce US, sans prix USD
ni livraison validée. Les descriptions, photos, variantes et décisions MX restent
consultables dans `storefront_catalog_imports`, séparément des décisions US.
Un produit bloqué au MX conserve ce signalement dans son import.

Le catalogue public US utilise uniquement les instantanés publiés avec
`store_id = 'US'`. Les imports en attente n'entrent pas dans ces instantanés.
Relancer la commande ne crée pas de doublons et n'écrase pas la préparation US.
