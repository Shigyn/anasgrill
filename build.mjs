// ===================================================================
//  Anas Grill — generateur du site de commande (LocWeb, 2026-10-14)
//     node build.mjs          -> apercu (noindex, paiement simule)
//     PROD=1 node build.mjs   -> mise en ligne
//  Parcours voulu par Nicolas :
//    1. « Choisis ton restaurant » (carte des snacks, le plus proche propose)
//    2. la carte du restaurant choisi
//    3. panier -> informations -> paiement (simule tant que le client n'a
//       pas repondu aux questions Stripe)
//    4. « Commande payee » : rendez-vous a telle heure / le livreur appelle.
//  Une page par snack (/lyon-8/, /venissieux/...) : chacune est indexable
//  pour sa ville. Le menu est le meme partout.
// ===================================================================
import fs from 'node:fs';
import path from 'node:path';
import { SNACKS, CARTE } from './_source/donnees.mjs';

const ICI = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Z]:)/, '$1');
const PROD = process.env.PROD === '1';
// Domaine achete par Nicolas le 27/10 : l'apercu y est aussi (toujours en noindex).
const URL_SITE = 'https://www.anasgrill.fr/';
const VIGNETTES = JSON.parse(fs.readFileSync(path.join(ICI, '_source', 'vignettes.json'), 'utf8'));
const V = '103';
// Delais (minutes) et capacite : a regler avec le client (cahier, question 6).
// Cle PUBLIQUE Stripe (pk_test_... puis pk_live_...) : sans elle, le paiement
// reste simule. Elle n'a rien de secret : elle est faite pour etre dans la page.
// La cle publique Stripe : STRIPE_PK, sinon (apercu) la cle TEST du projet. Sans elle,
// le site repasse en « simule » et plus aucune commande n'arrive en cuisine
// (arrive le 20/10 : deux builds lances sans STRIPE_PK).
const PK_TEST = path.join(ICI, '..', 'projet-8-snacks', 'STRIPE-PK-TEST.txt');
const STRIPE_PK = (process.env.STRIPE_PK || (!PROD && fs.existsSync(PK_TEST) ? fs.readFileSync(PK_TEST, 'utf8') : '')).trim();
const REGLAGES = { preparation: 15, minutesParKm: 3, departLivreur: 5, pas: 5, capaciteParQuartDHeure: 8, payerSurPlace: true, livraison: false, minimumLivraison: 20, debutCommandes: 8, pasCreneau: 15, avanceParCreneau: 3, arretAvantFermeture: 15, apercuToujoursOuvert: !PROD, paiement: STRIPE_PK ? 'stripe' : 'simule', stripePk: STRIPE_PK };

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const abs = (ch) => URL_SITE + ch;
const prix = (p) => (p == null ? 'Prix à confirmer' : (Number.isInteger(p) ? `${p}` : p.toFixed(2).replace('.', ',')) + '&nbsp;€');

/* Le logo, redessine en SVG d'apres leur logo (rond noir, flamme, ANAS
   blanc, GRILL orange) : leur fichier HD remplacera ce dessin. */
// Le logo officiel (envoye par Hakim le 16/10), detoure en rond : assets/logo.webp.
const LOGO_R = (r) => `<img class="logo" src="${r}assets/logo.webp?v=${V}" alt="Anas Grill" width="512" height="512">`;

const I = {
  pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>',
  cible: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 2h2v3.1A7 7 0 0 1 18.9 11H22v2h-3.1A7 7 0 0 1 13 18.9V22h-2v-3.1A7 7 0 0 1 5.1 13H2v-2h3.1A7 7 0 0 1 11 5.1zm1 5a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/></svg>',
  tel: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/></svg>',
  fleche: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.2 5.3 19.9 12l-6.7 6.7-1.4-1.4 4.3-4.3H4v-2h12.1l-4.3-4.3z"/></svg>',
  etoile: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 3 6.6 7.2.7-5.4 4.8 1.6 7.1L12 17.5l-6.4 3.7 1.6-7.1L1.8 9.3 9 8.6z"/></svg>',
  sac: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7V6a5 5 0 0 1 10 0v1h3l-1 14H5L4 7zm2 0h6V6a3 3 0 0 0-6 0z"/></svg>',
};

/* ---------------- gabarit ---------------- */
function page(chemin, { titre, description, corps, schemas = [], classe = '', scripts = [], tetes = '' }) {
  const r = '../'.repeat(chemin.split('/').filter(Boolean).length);
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<script>document.documentElement.classList.add('js')</script>
<title>${esc(titre)}</title>
<meta name="description" content="${esc(description)}">
${PROD ? '' : '<meta name="robots" content="noindex,nofollow">\n'}<link rel="canonical" href="${abs(chemin)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="fr_FR">
<meta property="og:site_name" content="Anas Grill">
<meta property="og:title" content="${esc(titre)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${URL_SITE}photos/f-classique.webp">
<meta name="theme-color" content="#0b0b0c">
<link rel="icon" type="image/png" href="${r}assets/logo-192.png"><link rel="apple-touch-icon" href="${r}assets/logo-192.png">
<link rel="manifest" href="manifest.webmanifest"><meta name="apple-mobile-web-app-title" content="Anas Grill">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@600;700&display=swap" rel="stylesheet">
${tetes}<link rel="stylesheet" href="${r}assets/style.css?v=${V}">
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': [ORGA, ...schemas, ...(chemin ? [{ '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Anas Grill', item: URL_SITE }, { '@type': 'ListItem', position: 2, name: titre.split(' — ')[0], item: URL_SITE + chemin }] }] : [])] })}</script>
</head>
<body class="${classe}">
<a class="evitement" href="#contenu">Aller au contenu</a>
${corps(r)}
<footer class="pied">
  <div class="cadre pied-in">
    <a class="pied-logo" href="${r || './'}">${LOGO_R(r)}</a>
    <p>Les formules à 10 € toute l’année, dans nos ${SNACKS.length} restaurants de Lyon et d’Isère.</p>
    <nav class="pied-snacks" aria-label="Nos restaurants">${SNACKS.map((s) => `<a href="${r}${s.id}/">${esc(s.nom)}</a>`).join('')}</nav>
    <p class="pied-bas">© ${new Date().getFullYear()} Anas Grill · <a href="${r}mentions-legales/">Mentions légales</a> · <a href="${r}cgv/">Conditions de vente</a> · <a href="${r}confidentialite/">Confidentialité</a> · <a href="#" data-cookies>Cookies</a>${PROD ? ' · Site réalisé par <a class="lien-locweb" href="https://locweb.fr" target="_blank" rel="noopener">LocWeb</a>' : ''}</p>
  </div>
</footer>
<script>
  window.LOCWEB_CONFIG = {
    supabaseUrl: 'https://ibqawtgnucakzdldnitj.supabase.co',
    supabaseAnonKey: 'sb_publishable_rpLrUo4Cqnfl8zSohDqO0A_Q5Vkj2Hk',
    clientId: '',
    ga4Id: ''
  };
  window.ANAS = ${JSON.stringify({ racine: r, reglages: REGLAGES })};
  // Page gardee en cache par le telephone (ancienne carte, ancien mode de
  // paiement) : si une version plus recente est en ligne, on recharge une fois.
  fetch('${r}version.json?t=' + Date.now(), { cache: 'no-store' }).then(function (x) { return x.json(); }).then(function (j) {
    if (j.v !== '${V}' && sessionStorage.getItem('ag-recharge') !== j.v) { sessionStorage.setItem('ag-recharge', j.v); location.reload(); }
  }).catch(function () {});
</script>
<script src="${r}assets/cookies.js?v=${V}" defer></script>
<script src="${r}assets/appli.js?v=${V}" defer></script>
${scripts.map((s) => `<script src="${r}assets/${s}?v=${V}" defer></script>`).join('\n')}
</body>
</html>
`;
}

const ORGA = { '@type': 'Organization', '@id': URL_SITE + '#anas-grill', name: 'Anas Grill', url: URL_SITE, description: 'Fast-food aux formules à 10 € toute l’année : sandwichs, tacos, burgers, à Lyon et en Isère.' };
const restaurantSchema = (s) => ({
  '@type': 'FastFoodRestaurant', '@id': abs(s.id + '/') + '#restaurant', name: 'Anas Grill ' + s.nom, parentOrganization: { '@id': URL_SITE + '#anas-grill' },
  url: abs(s.id + '/'), telephone: s.tel, priceRange: '1–10 €', servesCuisine: ['Fast-food', 'Burgers', 'Tacos', 'Sandwichs'],
  address: { '@type': 'PostalAddress', streetAddress: s.adresse.split(',')[0], postalCode: (s.adresse.match(/\b\d{5}\b/) || [''])[0], addressLocality: s.ville.replace(/ \d+e$/, ''), addressCountry: 'FR' },
  geo: { '@type': 'GeoCoordinates', latitude: s.lat, longitude: s.lng }, hasMenu: abs(s.id + '/#carte'),
  image: URL_SITE + 'photos/f-classique.webp',
  // SEO 18/11 : les memes horaires que ceux affiches sur l'accueil (donnees.mjs).
  openingHoursSpecification: s.semaine.map((x, j) => x && { '@type': 'OpeningHoursSpecification', dayOfWeek: 'https://schema.org/' + JOURS_EN[j], opens: hhmm(x[0]), closes: hhmm(x[1]) }).filter(Boolean),
  potentialAction: { '@type': 'OrderAction', target: abs(s.id + '/') },
});
const JOURS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function hhmm(h) { return String(Math.floor(h) % 24).padStart(2, '0') + ':' + String(Math.round((h % 1) * 60)).padStart(2, '0'); }
const CP = (s) => (s.adresse.match(/\b\d{5}\b/) || [''])[0];

/* ---------------- La carte (Nicolas, 2026-10-14) ----------------
   « Tu as qu'a la designer, c'est mieux qu'une API », puis « faut qu'elle
   fasse reel ». Donc : les vrais traces OpenStreetMap (Rhone, Saone,
   canaux, lacs, autoroutes, grands axes), recuperes une fois par
   _source/carte_osm.py et dessines a nos couleurs, a l'echelle reelle.
   Aucune requete a l'affichage. Donnees (c) contributeurs OpenStreetMap. */
const FOND = JSON.parse(fs.readFileSync(path.join(ICI, '_source', 'carte-fond.json'), 'utf8'));
const CA = FOND.cadre;
const proj = (lat, lng) => [Math.round((lng - CA.O) / (CA.E - CA.O) * CA.W * 10) / 10, Math.round((CA.N - lat) / (CA.N - CA.S) * CA.H * 10) / 10];
// Communes sans snack, en repere discret (les snacks portent deja leur nom).
const REPERES = [['Lyon', 45.7605, 4.832, 'grande'], ['Caluire', 45.797, 4.846], ['Bron', 45.735, 4.914], ['Décines', 45.766, 4.96], ['Meyzieu', 45.768, 5.004], ['Saint-Priest', 45.692, 4.944], ['L’Isle-d’Abeau', 45.621, 5.226], ['Saint-Fons', 45.703, 4.852]];
// Ou poser le nom de chaque snack pour qu'ils ne se chevauchent pas.
const ETIQUETTE = { 'lyon-8': 'droite', charpennes: 'haut', 'la-duchere': 'haut', 'rillieux-la-pape': 'haut', 'vaulx-en-velin': 'droite', venissieux: 'bas', 'bourgoin-jallieu': 'haut' };
function carteSvg(r) {
  const km = CA.W / ((CA.E - CA.O) * Math.cos(((CA.S + CA.N) / 2) * Math.PI / 180) * 111.32);
  const reperes = REPERES.map(([n, la, ln, cls]) => { const [x, y] = proj(la, ln); return `<text x="${x}" y="${y}" class="ville${cls ? ' ville-' + cls : ''}" text-anchor="middle">${esc(n)}</text>`; }).join('');
  const points = SNACKS.map((s) => {
    const [x, y] = proj(s.lat, s.lng), pos = ETIQUETTE[s.id] || 'haut';
    const t = pos === 'droite' ? `<text x="20" y="-8" class="marqueur-nom">${esc(s.nom)}</text>` : pos === 'bas' ? `<text y="22" text-anchor="middle" class="marqueur-nom">${esc(s.nom)}</text>` : `<text y="-32" text-anchor="middle" class="marqueur-nom">${esc(s.nom)}</text>`;
    return `<a href="${r}${s.id}/" class="marqueur" data-snack="${s.id}" aria-label="Anas Grill ${esc(s.nom)}"><g transform="translate(${x} ${y})"><g class="taille"><circle r="24" class="halo"/><path class="feu" d="M0-24c3.6 8 13.5 11 13.5 22.5a13.5 13.5 0 0 1-27 0c0-8 7-11 7-17 3 2.6 4 6.7 4 10C1.4-12 1.8-17.5 0-24z"/>${t}</g></g></a>`;
  }).join('');
  const D = FOND.d;
  return `<svg class="carte-svg" viewBox="0 0 ${CA.W} ${CA.H}" role="img" aria-label="Carte des restaurants Anas Grill" data-cadre='${JSON.stringify(CA)}'>
  <defs><radialGradient id="lueur" cx="28%" cy="38%" r="55%"><stop offset="0" stop-color="#ff7a00" stop-opacity=".16"/><stop offset="1" stop-color="#ff7a00" stop-opacity="0"/></radialGradient></defs>
  <rect width="${CA.W}" height="${CA.H}" class="terre"/><rect width="${CA.W}" height="${CA.H}" fill="url(#lueur)"/>
  <path d="${D.axe}" class="axe"/><path d="${D.autoroute}" class="autoroute"/>
  <path d="${D.eau}" class="eau"/><path d="${D.canal}" class="canal"/><path d="${D.fleuve}" class="fleuve"/>
  <g class="villes">${reperes}</g>
  <g class="vous" data-vous hidden><circle r="16" class="vous-halo"/><circle r="8" class="vous-point"/></g>
  <g class="marqueurs">${points}</g>
  <g transform="translate(${CA.W - 40 - 5 * km} ${CA.H - 34})" class="echelle"><path d="M0 0H${(5 * km).toFixed(1)}"/><path d="M0-5V5M${(5 * km).toFixed(1)}-5V5"/><text x="${(2.5 * km).toFixed(1)}" y="-10" text-anchor="middle">5 km</text></g>
</svg>`;
}
/* ---------------- 1. Choisis ton restaurant ---------------- */
// Un plat reserve a certains snacks (« seulement ») n'apparait que sur leurs pages
// (la Bavette : Lyon 8 et Vaulx-en-Velin) ; le serveur le refuse ailleurs.
const dispo = (snack) => (i) => !i.seulement || i.seulement.includes(snack.id);
const PAGES = [];
PAGES.push(['', {
  titre: 'Anas Grill — Commande en ligne · Lyon et Isère',
  description: `Commande en ligne Anas Grill : sandwichs, tacos, burgers, formules à 10 €. ${SNACKS.length} snacks à Lyon, Villeurbanne, Vénissieux, Vaulx, Rillieux, Oullins, Saint-Fons, Bourgoin.`,
  classe: 'page-choix',
  scripts: ['choix.js', 'retour.js'],
  // Arrivee (retour de Nicolas, 2026-10-14) : la carte reduite au minimum,
  // les restaurants en cartes, rien d'autre. Chaque mini-carte est une
  // image SVG statique (photos/carte-<id>.svg) : chargee a la demande,
  // mise en cache, aucun calcul dans la page.
  corps: (r) => `
<div class="braises" aria-hidden="true">${'<i></i>'.repeat(10)}</div>
<main id="contenu" class="arrivee">
  <section class="cadre arrivee-tete">
    <div class="arrivee-texte">
      <a class="marque marque-grande" href="./">${LOGO_R(r)}</a>
      <h1>Choisis <span>ton restaurant</span></h1>
      <p>À emporter, payé en ligne, prêt à l’heure.</p>
      <div class="choix-actions">
        <button class="bouton bouton-feu" type="button" data-localiser>${I.cible} Le plus proche de moi</button>
        <form class="adresse-form" data-adresse-form autocomplete="off">
          <label class="sr" for="adresse-recherche">Ton adresse</label>
          <input id="adresse-recherche" name="adresse" placeholder="Ou tape ton adresse…" data-adresse-champ>
          <ul class="suggestions" data-suggestions hidden></ul>
        </form>
      </div>
      <p class="choix-note" data-choix-note aria-live="polite"></p>
    </div>
    <figure class="ensemble" aria-label="Les ${SNACKS.length} restaurants sur la carte">
      <img src="${r}photos/carte-ensemble.svg" alt="" width="${CA.W}" height="${CA.H}">
      ${SNACKS.map((s) => { const [x, y] = proj(s.lat, s.lng); return `<a class="point${x / CA.W > .72 ? ' point-gauche' : ''}" data-snack="${s.id}" href="${r}${s.id}/" style="left:${(x / CA.W * 100).toFixed(2)}%;top:${(y / CA.H * 100).toFixed(2)}%" aria-label="Anas Grill ${esc(s.nom)}"><span>${esc(s.nom)}</span></a>`; }).join('')}
      <span class="point-vous" data-vous hidden></span>
      <figcaption>© les contributeurs OpenStreetMap</figcaption>
    </figure>
  </section>
  <section class="cadre">
    <ul class="restos" data-snacks>
      ${SNACKS.map((s, k) => `
      <li class="snack resto" data-snack="${s.id}" style="--i:${k}">
        <a href="${r}${s.id}/">
          <span class="resto-carte"><img src="${r}photos/carte-${s.id}.svg" alt="" width="2500" height="1560" loading="lazy" decoding="async"><span class="resto-pin" aria-hidden="true"></span></span>
          <span class="resto-corps">
            <small>Anas Grill</small>
            <b>${esc(s.nom)}</b>
            <span class="resto-adresse">${esc(s.adresse)}</span>
            ${s.horaires ? `<span class="resto-horaires">Ouvert ${esc(s.horaires)}</span>` : ''}
            <span class="resto-bas">${s.note ? `<span class="snack-note">${I.etoile}${s.note}<em>(${s.avis})</em></span>` : '<span class="snack-note snack-nouveau">Nouveau</span>'}<span class="snack-distance" data-distance></span><span class="resto-go">Commander ${I.fleche}</span></span>
          </span>
        </a>
      </li>`).join('')}
    </ul>
  </section>
</main>
<script type="application/json" id="snacks-json">${JSON.stringify({ cadre: CA, snacks: SNACKS.map(({ id, nom, adresse, lat, lng }) => ({ id, nom, adresse, lat, lng })) })}</script>`,
}]);

/* ---------------- 2. La carte d'un snack ---------------- */
const vignette = (i) => {
  const v = VIGNETTES[i.photo];
  if (!v) return '';
  // Petite version pour la liste (photos/min/), la grande reste pour la fiche.
  return v.min
    ? `<img src="../photos/min/${i.photo}.webp" srcset="../photos/min/${i.photo}.webp 480w, ../photos/${i.photo}.webp ${v.l}w" sizes="(max-width: 760px) 116px, 300px" alt="${esc(i.n)}" width="${v.l}" height="${v.h}" loading="lazy" decoding="async">`
    : `<img src="../photos/${i.photo}.webp" alt="${esc(i.n)}" width="${v.l}" height="${v.h}" loading="lazy" decoding="async">`;
};
const ligne = (i) => `
        <li class="plat${i.p == null ? ' plat-indispo' : ''}">
          <button type="button" class="plat-bouton" data-plat="${i.id}" aria-label="${esc(i.n)}${i.p == null ? ', voir les ingrédients (prix à confirmer)' : ', personnaliser et ajouter'}">
            <span class="plat-photo">${vignette(i)}</span>
            <span class="plat-texte"><b>${esc(i.n)}${i.bulle ? ` <span class="bulle" title="${esc(i.bulle)}" data-bulle="${esc(i.bulle)}">?</span>` : ''}</b>${i.d ? `<small>${esc(i.d)}</small>` : ''}</span>
            <span class="plat-bas"><span class="prix">${i.des ? '<small>dès</small> ' : ''}${prix(i.p)}</span>${i.p == null ? '' : `<span class="plat-plus">${I.plus}</span>`}</span>
          </button>
        </li>`;

for (const s of SNACKS) {
  PAGES.push([s.id + '/', {
    titre: `Anas Grill ${s.nom} — Commande en ligne, formules à 10 €`,
    description: `Anas Grill ${s.nom} (${CP(s)}) : formules à 10 €, sandwichs, tacos, burgers. Commande en ligne à emporter, prête à l’heure.`,
    classe: 'page-snack',
    schemas: [restaurantSchema(s)],
    scripts: ['commande.js', 'retour.js'],
    corps: (r) => `
<header class="entete entete-snack-page" data-entete>
  <div class="cadre entete-in">
    <a class="marque marque-petite" href="${r}" aria-label="Retour au choix du restaurant">${LOGO_R(r)}</a>
    <div class="entete-snack">
      <h1 class="entete-nom"><span class="entete-marque">Anas Grill</span> ${esc(s.nom)}</h1>
      <p class="entete-adresse">${esc(s.adresse)}</p>
    </div>
    <a class="entete-tel" href="tel:${s.tel.replace(/\s/g, '')}" aria-label="Appeler Anas Grill ${esc(s.nom)}">${I.tel}<span>${esc(s.tel)}</span></a>
    <button class="entete-appli" type="button" data-installer hidden aria-label="Installer l’appli Anas Grill sur l’écran d’accueil"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 7v7M9 11l3 3 3-3"/></svg><span>L’appli</span></button>
    <a class="entete-changer" href="${r}">Changer</a>
  </div>
  <nav class="onglets" aria-label="Catégories" data-onglets>
    <div class="onglets-in">${CARTE.filter((c) => c.items.some(dispo(s))).map((c) => `<a href="#${c.id}">${esc(c.nom)}</a>`).join('')}</div>
  </nav>
</header>
<main id="contenu" class="snack-page" data-snack-id="${s.id}">
  <div class="cadre carte" id="carte">
    ${CARTE.filter((c) => c.items.some(dispo(s))).map((c) => `
    <section class="categorie" id="${c.id}">
      <h2>${esc(c.nom)}</h2>
      ${c.intro ? `<p class="categorie-intro">${esc(c.intro)}</p>` : ''}
      <ul class="plats">${c.items.filter(dispo(s)).map(ligne).join('')}
      </ul>
    </section>`).join('')}
    <section class="categorie snack-infos" id="infos">
      <h2>Ton snack à ${esc(s.ville.replace(/ \d+e$/, ''))}</h2>
      <p class="categorie-intro">Anas Grill ${esc(s.nom)}, ${esc(s.adresse)}. Ouvert ${esc(s.horaires)}. Commande en ligne à emporter : choisis tes plats, paie en ligne ou sur place, et récupère ta commande prête à l’heure. Une question ? <a href="tel:${s.tel.replace(/\s/g, '')}">${esc(s.tel)}</a></p>
    </section>
  </div>
</main>

<button class="barre-panier" type="button" data-ouvrir-panier hidden><span class="barre-n" data-panier-n>0</span><span>Voir mon panier</span><b data-panier-total>0 €</b></button>
<div class="voile" data-voile hidden></div>
<section class="feuille" data-feuille aria-modal="true" role="dialog" aria-labelledby="feuille-titre" hidden></section>
<section class="tiroir" data-tiroir role="dialog" aria-modal="true" aria-label="Ma commande" hidden>
  <div class="tiroir-tete"><button type="button" class="tiroir-retour" data-retour aria-label="Retour" hidden>${I.fleche}</button><h2 data-tiroir-titre>Mon panier</h2><button type="button" class="tiroir-fermer" data-fermer aria-label="Fermer">×</button></div>
  <div class="etapes-barre" data-etapes><span>Panier</span><span>Infos</span><span>Paiement</span></div>
  <div class="tiroir-corps" data-tiroir-corps></div>
  <div class="tiroir-pied" data-tiroir-pied></div>
</section>
<section class="confirmation" data-confirmation hidden></section>
<p class="toast" data-toast role="status" aria-live="polite"></p>
<script type="application/json" id="anas-donnees">${JSON.stringify({ snack: s, snacks: SNACKS, carte: CARTE })}</script>`,
  }]);
}

// Suivi de commande en direct (Riad, 08/11) : /suivi/?c=<id>, jamais indexe.
PAGES.push(['suivi/', {
  titre: 'Ma commande — Anas Grill',
  description: 'Le suivi en direct de ta commande Anas Grill : en préparation, prête, remise.',
  classe: 'page-suivi',
  tetes: PROD ? '<meta name="robots" content="noindex,nofollow">' : '',
  scripts: ['suivi.js'],
  corps: (r) => `
<header class="entete suivi-entete"><div class="cadre entete-in"><a class="marque marque-petite" href="${r}" aria-label="Anas Grill, accueil">${LOGO_R(r)}</a></div></header>
<main id="contenu" class="suivi" data-suivi aria-live="polite"></main>
<script type="application/json" id="anas-snacks">${JSON.stringify(SNACKS.map((s) => ({ id: s.id, tel: s.tel })))}</script>`,
}]);
PAGES.push(['confidentialite/', { titre: 'Confidentialité et cookies — Anas Grill', description: 'Ce que le site Anas Grill fait de tes données et de ses cookies.', classe: 'page-texte', corps: () => `
<main id="contenu" class="cadre etroit texte"><h1>Confidentialité et cookies</h1>
<p>La société qui exploite le restaurant Anas Grill où tu commandes est responsable de tes données. Son nom figure sur ton relevé bancaire et sur ton reçu de paiement. Pour toute question : le restaurant, ou ANASGRILL SAS, 61 boulevard Laurent Gérin, 69200 Vénissieux.</p>
<h2>Ce qu’on te demande, et pourquoi</h2>
<p>Pour préparer et te remettre ta commande : ton <b>prénom</b>, et ton <b>téléphone</b> (la cuisine t’appelle si besoin). Le paiement est traité par <b>Stripe</b> : ta carte bancaire n’est jamais vue ni gardée par le restaurant.</p>
<h2>Qui les voit</h2>
<p>Le restaurant que tu as choisi, Stripe pour le paiement, et LocWeb, qui fait fonctionner le site pour le restaurant. Rien n’est vendu ni donné à d’autres.</p>
<h2>Combien de temps</h2>
<p>Le temps de la commande, puis 3 ans au plus. Les pièces comptables (montant, date) sont gardées 10 ans, comme la loi l’impose.</p>
<h2>L’adresse que tu tapes</h2>
<p>Pour trouver le restaurant le plus proche, quand tu tapes ton adresse, le site interroge la Base Adresse Nationale (service public, api-adresse.data.gouv.fr). La carte du site est une image fixe : elle ne charge rien.</p>
<h2>Cookies</h2>
<p><b>Mesure d’audience</b> (Google Analytics) : seulement si tu as cliqué « Accepter », pour savoir combien de personnes viennent et ce qui sert. Rien de publicitaire. Tu peux changer d’avis à tout moment avec le lien <a href="#" data-cookies>Cookies</a> en bas de page.</p>
<p><b>Ton panier et ton adresse</b> sont gardés dans ton navigateur pour que tu ne les perdes pas en changeant de page. Ce n’est pas de la mesure : ça ne demande pas ton accord, et ça ne quitte pas ton téléphone.</p>
<h2>Tes droits</h2>
<p>Tu peux demander à voir, corriger ou effacer tes données en appelant le restaurant de ta commande. Si la réponse ne te convient pas, tu peux saisir la CNIL (cnil.fr).</p>
</main>` }]);
PAGES.push(['mentions-legales/', { titre: 'Mentions légales — Anas Grill', description: 'Mentions légales du site Anas Grill.', classe: 'page-texte', corps: () => `
<main id="contenu" class="cadre etroit texte"><h1>Mentions légales</h1><h2>Éditeur</h2><p>ANASGRILL SAS, RCS Lyon 108 900 630, 61 boulevard Laurent Gérin, 69200 Vénissieux. Directeur de la publication : Tarek Rabia, président.</p><p>Chaque restaurant Anas Grill est exploité par sa propre société, qui vend les commandes passées pour ce restaurant. Son nom figure sur le relevé bancaire et sur le reçu de paiement.</p><h2>Hébergement</h2><p>Site : GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis. Commandes : Supabase, serveurs situés dans l’Union européenne. Paiements : Stripe Payments Europe, Ltd., Dublin, Irlande.</p><h2>Crédits</h2><p>Visuels : Anas Grill. Réalisation : LocWeb.</p></main>` }]);
PAGES.push(['cgv/', { titre: 'Conditions générales de vente — Anas Grill', description: 'Conditions de vente des commandes en ligne Anas Grill.', classe: 'page-texte', corps: () => `
<main id="contenu" class="cadre etroit texte"><h1>Conditions générales de vente</h1>
<h2>Vendeur</h2><p>Chaque commande est vendue par la société qui exploite le restaurant Anas Grill choisi. Son nom figure sur le relevé bancaire et sur le reçu de paiement.</p>
<h2>Paiement</h2><p>En ligne, par carte bancaire, Apple Pay ou Google Pay, sur un module sécurisé opéré par Stripe : la commande n’est transmise à la cuisine qu’une fois le paiement accepté. Ou au comptoir, au moment du retrait, quand le restaurant le propose : la commande part alors en cuisine dès sa validation.</p>
<h2>Retrait</h2><p>Les commandes sont à retirer au restaurant choisi, à l’heure annoncée sur l’écran de confirmation.</p>
<h2>Rétractation</h2><p>Conformément à l’article L221-28 du Code de la consommation, le droit de rétractation ne s’applique pas aux denrées alimentaires susceptibles de se détériorer rapidement.</p>
<h2>Allergènes</h2><p>La liste des allergènes est disponible dans chaque restaurant et par téléphone.</p></main>` }]);

for (const [ch, o] of PAGES) {
  fs.mkdirSync(path.join(ICI, ch), { recursive: true });
  fs.writeFileSync(path.join(ICI, ch, 'index.html'), page(ch, o));
  const r0 = ch ? '../'.repeat(ch.split('/').filter(Boolean).length) : '';
  fs.writeFileSync(path.join(ICI, ch, 'manifest.webmanifest'), JSON.stringify({
    name: SNACKS.some((x) => ch.replace(/\/$/, '') === x.id) ? 'Anas Grill ' + SNACKS.find((x) => ch.replace(/\/$/, '') === x.id).nom : 'Anas Grill', short_name: 'Anas Grill', start_url: './', scope: './',
    display: 'standalone', background_color: '#0b0b0c', theme_color: '#0b0b0c', lang: 'fr',
    icons: [{ src: r0 + 'assets/logo-192.png', sizes: '192x192', type: 'image/png' }, { src: r0 + 'assets/logo-512.png', sizes: '512x512', type: 'image/png' }],
  }));
}
// Les espaces Cuisine (tablette de chaque snack) et Gerant : pages a part,
// sans bandeau cookies (outil de travail, aucune mesure), jamais indexees.
// Les sauces de la carte : le gerant choisit celles de son offre du moment.
// Les viandes proposees sur la carte, pour l'offre du moment (Riad, 13/11).
const VIANDES_CARTE = [...new Set(CARTE.flatMap((c) => c.items).flatMap((i) => i.groupes || []).filter((g) => g.id === 'viande').flatMap((g) => g.options.map((o) => o.n)))];
const SAUCES_CARTE = [...new Set(CARTE.flatMap((c) => c.items).flatMap((i) => i.groupes || []).filter((g) => g.type === 'sauces').flatMap((g) => g.options.map((o) => o.n)))];
// La page gerant a sa propre version (GV) : on la change seule, sans faire
// recharger les tablettes de cuisine en plein service.
const GV = V + '-2';
const espace = (titre, js, avecTempsReel, avant = '') => `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${titre} — Anas Grill</title>
<meta name="theme-color" content="#0b0b0c"><link rel="icon" type="image/png" href="../assets/logo-192.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="../assets/style.css?v=${V}"><link rel="stylesheet" href="../assets/espace.css?v=${js === 'gerant.js' ? GV : V}">
</head><body>
<template data-logo>${LOGO_R('../')}</template>
<div id="app"></div>
<script>window.LOCWEB_CONFIG = { supabaseUrl: 'https://ibqawtgnucakzdldnitj.supabase.co', supabaseAnonKey: 'sb_publishable_rpLrUo4Cqnfl8zSohDqO0A_Q5Vkj2Hk' }; window.AG_V = '${V}'; window.AG_SAUCES = ${JSON.stringify(SAUCES_CARTE)}; window.AG_VIANDES = ${JSON.stringify(VIANDES_CARTE)};</script>
${avecTempsReel ? '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"></script>' : ''}
${avant}
<script src="../assets/${js}?v=${js === 'gerant.js' ? GV : V}" defer></script>
</body></html>
`;
// Le gerant dessine les QR des liens d'inscription Stripe (qrcode-generator).
// L'inscription : page ouverte par le patron de chaque snack (lien du gerant).
const QR = '<script src="https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js"></script>';
for (const [dossier, titre, js, tr, avant] of [['cuisine', 'Cuisine', 'cuisine.js', true], ['gerant', 'Gérant', 'gerant.js', false, QR], ['inscription', 'Paiement en ligne', 'inscription.js', false]]) {
  fs.mkdirSync(path.join(ICI, dossier), { recursive: true });
  fs.writeFileSync(path.join(ICI, dossier, 'index.html'), espace(titre, js, tr, avant));
  // La version de la page : la tablette la compare pour se mettre a jour HORS service.
  fs.writeFileSync(path.join(ICI, dossier, 'version.json'), JSON.stringify({ v: V }));
}

fs.writeFileSync(path.join(ICI, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.filter(([c]) => !/mentions|cgv|suivi/.test(c)).map(([c]) => `  <url><loc>${abs(c)}</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod></url>`).join('\n')}\n</urlset>\n`);
fs.writeFileSync(path.join(ICI, 'version.json'), JSON.stringify({ v: V }));
fs.writeFileSync(path.join(ICI, 'robots.txt'), PROD ? `User-agent: *\nAllow: /\n\nSitemap: ${URL_SITE}sitemap.xml\n` : `# Apercu : pas d'indexation.\nUser-agent: *\nDisallow: /\n`);
fs.writeFileSync(path.join(ICI, '.nojekyll'), '');
console.log(`${PAGES.length} pages, ${SNACKS.length} snacks, ${CARTE.reduce((n, c) => n + c.items.length, 0)} plats — ${PROD ? 'PRODUCTION' : 'apercu'}`);

// La carte cote serveur (fonctions ag-* de supabase-functions) : le serveur
// recalcule chaque prix a partir de CE fichier, jamais a partir de ce que le
// navigateur envoie. Regenere a chaque build : site et serveur partent
// toujours de la meme carte. Les photos et descriptions n'y servent pas.
const CARTE_SERVEUR = {
  reglages: REGLAGES,
  snacks: SNACKS.map(({ id, nom, adresse, lat, lng, ouverture, fermeture, semaine }) => ({ id, nom, adresse, lat, lng, ouverture, fermeture, semaine })),
  plats: Object.fromEntries(CARTE.flatMap((c) => c.items).map((i) => [i.id, {
    n: i.n, p: i.p, ...(i.seulement ? { seulement: i.seulement } : {}),
    groupes: (i.groupes || []).filter((g) => g.type !== 'info').map((g) => ({
      id: g.id, type: g.type || null, titre: g.titre, court: g.court || null, min: g.min, max: g.max,
      options: g.options.map((o) => ({ n: o.n, p: o.p })),
      ...(g.inclusSi ? { inclusSi: g.inclusSi } : {}), ...(g.offertes != null ? { offertes: g.offertes, prixSup: g.prixSup } : {}),
      ...(g.prefixe ? { prefixe: g.prefixe } : {}), ...(g.plus ? { plus: g.plus } : {}),
      ...(g.siChoix ? { siChoix: g.siChoix } : {}),
    })),
  }])),
};
const DEST_SERVEUR = path.join(ICI, '..', 'supabase-functions', 'supabase', 'functions', '_partage', 'ag-carte.ts');
fs.writeFileSync(DEST_SERVEUR, `// GENERE par anas-grill/build.mjs — ne pas modifier a la main.\nexport const CARTE: any = ${JSON.stringify(CARTE_SERVEUR)};\n`);
