// ===================================================================
//  Anas Grill — la borne de commande (LocWeb, 2026-12-03)
//     node build-borne.mjs
//  N'ecrit QUE les dossiers /borne/ et /caisse/ : le site, la cuisine et le gerant (build.mjs)
//  ne bougent pas. Meme carte que le site (_source/donnees.mjs).
//  Une seule page pour tous les snacks : la borne s'active avec le code cuisine.
//     /caisse/           l'ecran de caisse : « Paye » envoie la commande en cuisine (?demo aussi)
//     /borne/            la vraie borne
//     /borne/?demo       demonstration, rien n'est envoye (?demo=lyon-8 pour un snack)
// ===================================================================
import fs from 'node:fs';
import path from 'node:path';
import { SNACKS, CARTE } from './_source/donnees.mjs';

const ICI = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Z]:)/, '$1');
const V = '3';
const carte = CARTE.map((c) => ({ id: c.id, nom: c.nom, intro: c.intro, items: c.items }));
const donnees = JSON.stringify({ snacks: SNACKS.map(({ id, nom }) => ({ id, nom })), carte }).replace(/</g, '\\u003c');

const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<meta name="robots" content="noindex,nofollow"><title>Borne — Anas Grill</title>
<meta name="theme-color" content="#0b0b0c"><link rel="icon" type="image/png" href="../assets/logo-192.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Barlow:wght@500;600;700&family=Barlow+Condensed:wght@600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="../assets/borne.css?v=${V}">
</head><body>
<div id="app"></div>
<div id="calque" hidden></div>
<script type="application/json" id="donnees">${donnees}</script>
<script>window.BORNE = { v: '${V}', fn: 'https://ibqawtgnucakzdldnitj.supabase.co/functions/v1/ag-borne' };</script>
<script src="../assets/borne.js?v=${V}" defer></script>
</body></html>
`;
fs.mkdirSync(path.join(ICI, 'borne'), { recursive: true });
fs.writeFileSync(path.join(ICI, 'borne', 'index.html'), html);
fs.writeFileSync(path.join(ICI, 'borne', 'version.json'), JSON.stringify({ v: V }));
const caisse = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow"><title>Caisse des bornes — Anas Grill</title>
<meta name="theme-color" content="#0b0b0c"><link rel="icon" type="image/png" href="../assets/logo-192.png"><link rel="apple-touch-icon" href="../assets/logo-192.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Barlow:wght@500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="../assets/caisse.css?v=${V}">
</head><body>
<div id="app"></div>
<div id="volet" hidden></div>
<p id="toast" role="status"></p>
<script>window.CAISSE = { fn: 'https://ibqawtgnucakzdldnitj.supabase.co/functions/v1/ag-borne', url: 'https://ibqawtgnucakzdldnitj.supabase.co', cle: 'sb_publishable_rpLrUo4Cqnfl8zSohDqO0A_Q5Vkj2Hk' };</script>
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"></script>
<script src="../assets/caisse.js?v=${V}" defer></script>
</body></html>
`;
fs.mkdirSync(path.join(ICI, 'caisse'), { recursive: true });
fs.writeFileSync(path.join(ICI, 'caisse', 'index.html'), caisse);
console.log('borne v' + V + ' : ' + carte.reduce((n, c) => n + c.items.length, 0) + ' plats');
