/* ===================================================================
   Anas Grill — la borne de commande (LocWeb, 2026-12-03)
   Veille -> sur place ou a emporter -> carte -> plat, etape par etape ->
   un petit plus -> recapitulatif -> numero. On paie a la caisse, et c'est la
   que la commande part en cuisine (ecran /caisse/).
   Aucun clavier : tout se touche. Sans activite, retour a la veille.
   =================================================================== */
(function () {
  'use strict';
  const D = JSON.parse(document.getElementById('donnees').textContent);
  const app = document.getElementById('app'), calque = document.getElementById('calque');
  const euros = (n) => (Math.round(n * 100) / 100).toFixed(2).replace('.', ',') + ' €';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hm = (d) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':', ' h ');
  const params = new URLSearchParams(location.search);
  const DEMO = params.has('demo');
  const lire = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const ecrire = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const SANS_CRUDITES = 'Sans crudités';

  let session = DEMO ? { jeton: 'demo', snack: D.snacks.find((s) => s.id === params.get('demo')) || D.snacks.find((s) => s.id === 'vaulx-en-velin') } : lire('ag-borne');
  let reglage = lire('ag-borne-reglage') || { ticket: false };
  let ETAT = { ouvert: true, pause: false, ferme: null, epuises: [], offres: [], delai: 0 };
  let horsLigne = false;
  let cmd = neuve();
  function neuve() { return { ref: crypto.randomUUID(), service: null, lignes: [], petitPlus: false, cat: null }; }

  /* ---------------- le serveur ---------------- */
  function appel(corps, ms) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms || 15000);
    return fetch(window.BORNE.fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps), signal: stop.signal })
      .then((r) => r.json().catch(() => ({})).then((j) => {
        if (r.ok) return j;
        const e = new Error(j.refus || j.error || 'La borne n’arrive pas à joindre la cuisine.');
        e.refus = !!j.refus; e.acces = !!j.acces; throw e;
      })).finally(() => clearTimeout(t));
  }
  let dernierEtat = 0;
  function desactiver(message) { session = null; ecrire('ag-borne', null); activation(message); }
  function majEtat() {
    if (DEMO || !session) return Promise.resolve();
    dernierEtat = Date.now();
    return appel({ action: 'etat', jeton: session.jeton }, 8000).then((j) => { ETAT = j; horsLigne = false; })
      .catch((e) => { if (e.acces) desactiver(e.message); else horsLigne = true; });
  }
  const bloquee = () => horsLigne ? 'Borne momentanément indisponible' : ETAT.ferme || !ETAT.ouvert ? 'La borne est fermée' : ETAT.pause ? 'La cuisine fait une pause' : '';

  /* ---------------- la carte ---------------- */
  const PLATS = {};
  function categories() {
    const ici = (i) => !i.seulement || i.seulement.includes(session.snack.id);
    const offres = (ETAT.offres || []).map(platOffre).filter(Boolean);
    const l = D.carte.map((c) => ({ ...c, items: c.items.filter((i) => ici(i) && i.p != null) })).filter((c) => c.items.length);
    if (offres.length) l.unshift({ id: 'offre', nom: offres.length > 1 ? 'Offres du moment' : 'Offre du moment', intro: '', items: offres });
    Object.keys(PLATS).forEach((k) => delete PLATS[k]);
    l.forEach((c) => c.items.forEach((i) => { PLATS[i.id] = i; }));
    return l;
  }
  // Meme construction que platOffre() du site et du serveur (ag-regles.ts).
  function platOffre(o) {
    if (!o || !o.titre || !(o.prix > 0)) return null;
    const groupes = [], opt = (l) => l.map((n) => ({ n, p: 0 })), estCru = (n) => /^(salade|tomate|oignon)$/i.test(String(n).trim());
    if (o.viandes && o.viandes.length) groupes.push({ id: 'viande', titre: 'Viande au choix', min: 1, max: 1, options: opt(o.viandes) });
    const cru = (o.retirer || []).filter(estCru), autres = (o.retirer || []).filter((n) => !estCru(n));
    if (cru.length) groupes.push({ id: 'legumes', type: 'crudites', titre: 'Crudités', prefixe: 'avec ', min: 1, max: cru.length, options: opt([SANS_CRUDITES, ...cru]) });
    if (autres.length) groupes.push({ id: 'retirer', type: 'retirer', titre: 'Ingrédients', min: 0, max: autres.length, options: opt(autres) });
    const max = o.sauces_max === 1 ? 1 : 2;
    if (o.sauces && o.sauces.length) groupes.push({ id: 'sauces', type: 'sauces', titre: max === 1 ? 'Ta sauce' : 'Tes sauces', aide: max === 1 ? 'une, offerte, ou sans sauce' : 'jusqu’à 2, offertes, ou sans sauce', min: 1, max, options: opt(['Sans sauce', ...o.sauces.filter((n) => n !== 'Sans sauce')]) });
    return { id: o.id || 'offre', n: o.titre, d: o.texte || '', p: o.prix, image: o.image || '', groupes };
  }
  const photo = (i, grande) => i.image ? esc(i.image) : i.photo ? '../photos/' + (grande ? '' : 'min/') + i.photo + '.webp' : '';
  const img = (i, grande) => { const s = photo(i, grande); return s ? `<img src="${s}" alt="" draggable="false">` : ''; };
  const ico = (n) => {
    const k = /salade|l[ée]gume/i.test(n) ? 'salade' : /tomate/i.test(n) ? 'tomate' : /oignon/i.test(n) ? 'oignon' : /cornichon/i.test(n) ? 'cornichon' : /jalap/i.test(n) ? 'jalapeno' : /piment/i.test(n) ? 'piment'
      : /bacon/i.test(n) ? 'bacon' : /sauce/i.test(n) ? 'sauce' : /gruy/i.test(n) ? 'gruyere' : /kiri/i.test(n) ? 'kiri' : 'cheddar';
    return `<img src="../photos/ing-${k}.webp" alt="" draggable="false">`;
  };
  // Les sauces et les viandes d'une offre n'ont pas de photo : on reprend celles de la carte.
  const PHOTO_OPT = {};
  D.carte.forEach((c) => c.items.forEach((i) => (i.groupes || []).forEach((g) => {
    const k = g.type === 'sauces' ? 'sauces' : g.id === 'viande' ? 'viande' : null;
    if (k) g.options.forEach((o) => { if (o.photo) PHOTO_OPT[k + ':' + o.n] = o.photo; });
  })));

  /* ---------------- les choix et le prix (memes regles que le site) ---------------- */
  const visible = (g, ch) => !g.siChoix || ((ch[g.siChoix.groupe] || [])[0] || g.siChoix.sauf) !== g.siChoix.sauf;
  const inclus = (g, ch) => !!(g.inclusSi && (ch[g.inclusSi.groupe] || [])[0] === g.inclusSi.option);
  const minDe = (g, ch) => g.type === 'info' || !visible(g, ch) ? 0 : inclus(g, ch) ? 1 : g.min;
  function prixDe(i, ch) {
    let p = i.p;
    (i.groupes || []).forEach((g) => {
      if (g.type === 'info' || g.type === 'retirer' || inclus(g, ch) || !visible(g, ch)) return;
      const v = ch[g.id] || [];
      if (g.offertes != null) p += Math.max(0, v.length - g.offertes) * (g.prixSup || 0);
      v.forEach((n) => { const o = g.options.find((x) => x.n === n); if (o) p += o.p; });
    });
    return Math.round(p * 100) / 100;
  }
  const fmtSauces = (l) => [...new Set(l)].map((x) => { const n = l.filter((y) => y === x).length; return x + (n > 1 ? ' ×' + n : ''); }).join(' + ');
  function resume(i, ch) {
    const bouts = {}, ordre = [];
    (i.groupes || []).forEach((g) => {
      if (g.type === 'info' || !visible(g, ch)) return;
      const v = ch[g.id] || [];
      let t = '';
      if (g.type === 'retirer') t = v.map((n) => 'sans ' + n.toLowerCase()).join(', ');
      else if (g.type === 'crudites') t = v[0] === SANS_CRUDITES ? 'sans crudités' : v.length ? 'avec ' + v.join(', ').toLowerCase() : '';
      else if (g.type === 'sauces') t = (v[0] === 'Sans sauce' ? 'sans sauce' : v.length ? 'sauce ' + fmtSauces(v).toLowerCase() : '') + (g.plus && v.length ? ' + ' + g.plus : '');
      else if (g.prefixe) t = v.length ? g.prefixe + v.join(', ').toLowerCase() : '';
      else t = v.filter((n) => !/^Seul$|^Normal/.test(n)).join(', ');
      if (!t) return;
      const k = g.court || ''; if (!bouts[k]) { bouts[k] = []; ordre.push(k); } bouts[k].push(t);
    });
    return ordre.map((k) => (k ? k + ' : ' : '') + bouts[k].join(', ')).join(' · ');
  }
  const total = () => cmd.lignes.reduce((t, l) => t + l.prix * l.qte, 0);
  const nb = () => cmd.lignes.reduce((t, l) => t + l.qte, 0);

  /* ---------------- ecrans ---------------- */
  let ecran = '';
  function montrer(nom, html) {
    ecran = nom; document.body.dataset.ecran = nom;
    app.innerHTML = html; fermerCalque();
    const t = document.getElementById('toast'); if (t && nom === 'panier') t.classList.remove('on');
    app.firstElementChild.classList.add('entre');
    bouge();
  }
  const LOGO = '<img class="logo" src="../assets/logo.webp" alt="Anas Grill" draggable="false">';
  const FLECHE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.2 5.3 19.9 12l-6.7 6.7-1.4-1.4 4.3-4.3H4v-2h12.1l-4.3-4.3z"/></svg>';
  const CROIX = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z"/></svg>';
  const COCHE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 16.2-4.1-4.1L4 13.5l5.5 5.5L20.5 8 19 6.6z"/></svg>';
  const FAUTEUIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM10.7 8h2.4l.5 4.2H18v1.9h-6.3zM9.4 10.5l.3 2a4.6 4.6 0 1 0 5.8 5.9h2a6.5 6.5 0 1 1-8.1-7.9zM13 15h4.3l1.9 4.9 1.5-.5.6 1.7-3.1 1.1L16 16.8h-3z"/></svg>';
  const SUR_PLACE = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M12 24c0-9 9-15 20-15s20 6 20 15zM9 28h46v6H9zM12 38h40v4c0 5-4 8-8 8H20c-4 0-8-3-8-8z"/></svg>';
  const EMPORTER = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M14 20h36l4 36H10zm7 0v-3a11 11 0 0 1 22 0v3h-4.5v-3a6.5 6.5 0 0 0-13 0v3z"/></svg>';
  const leService = () => cmd.service === 'sur_place' ? 'Sur place' : 'À emporter';
  const boutonBas = () => `<button class="discret" data-bas>${FAUTEUIL}<span>${document.body.classList.contains('bas') ? 'Écran entier' : 'Abaisser'}</span></button>`;
  const tete = (titre) => `<header class="tete"><span class="tete-logo">${LOGO}</span><div><b>${esc(titre)}</b><small>${leService()}</small></div>${boutonBas()}<button class="discret" data-annuler>Annuler</button></header>`;

  /* --- Le pave a chiffres : activation et reglages --- */
  let pave = null;
  function ouvrirPave(zone, titre, sous, valider, erreur) {
    pave = { zone, titre, sous, valider, code: '', erreur: erreur || '' };
    dessinerPave();
  }
  function dessinerPave() {
    const z = document.querySelector(pave.zone); if (!z) return;
    const pts = Array.from({ length: 8 }, (_, n) => `<i class="${n < pave.code.length ? 'plein' : ''}"></i>`).join('');
    z.innerHTML = `<div class="pave"><h2>${esc(pave.titre)}</h2><p>${esc(pave.erreur || pave.sous)}</p><div class="pave-points${pave.erreur ? ' faux' : ''}">${pts}</div><div class="pave-touches">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 'C', 0, '←'].map((k) => `<button data-k="${k}">${k}</button>`).join('')}</div></div>`;
  }
  function touchePave(k) {
    pave.erreur = '';
    if (k === 'C') pave.code = ''; else if (k === '←') pave.code = pave.code.slice(0, -1); else if (pave.code.length < 8) pave.code += k;
    dessinerPave();
    if (pave.code.length < 8) return;
    const p = pave, code = p.code; p.code = '';
    p.valider(code).catch((e) => { p.erreur = e.message; if (pave === p) dessinerPave(); });
  }

  /* --- Activation : le code cuisine du snack, une seule fois --- */
  function activation(erreur) {
    montrer('activation', `<main class="activation">${LOGO}<div id="pave-activation"></div></main>`);
    ouvrirPave('#pave-activation', 'Activer la borne', 'Tape le code cuisine du restaurant', (code) =>
      appel({ action: 'activer', code }).then((j) => {
        session = { jeton: j.jeton, snack: j.snack }; ecrire('ag-borne', session); pave = null;
        return majEtat().then(() => { if (session) veille(); });
      }), erreur);
  }

  /* --- La veille --- */
  const AFFICHES = ['b-anas-grill', 'c-tacos', 'g-tenders', 's-dz', 'b-quadruple-cheese', 'sw-bavette'];
  let diapo = null;
  function veille() {
    cmd = neuve(); comp = null; document.body.classList.remove('bas');
    const m = bloquee();
    montrer('veille', `<main class="veille${m ? ' fermee' : ''}">
      <div class="veille-photos">${AFFICHES.map((f, n) => `<img class="${n ? '' : 'on'}" src="../photos/${f}.webp" alt="" draggable="false">`).join('')}</div>
      <div class="veille-haut"><span data-secret>${LOGO}</span></div>
      <div class="veille-bas">${m ? `<h1>${esc(m)}</h1><p>Commande au comptoir, on s’occupe de toi.</p>`
        : `<h1>Commande <span>ici</span></h1><div class="veille-bouton">Touche l’écran ${FLECHE}</div><p>Tu paies à la caisse</p>`}</div>
      ${DEMO ? '<b class="demo">Démonstration : rien n’est envoyé en cuisine</b>' : ''}</main>`);
    clearInterval(diapo);
    diapo = setInterval(() => {
      const l = [...app.querySelectorAll('.veille-photos img')]; if (!l.length) return clearInterval(diapo);
      const n = l.findIndex((x) => x.classList.contains('on'));
      l[n].classList.remove('on'); l[(n + 1) % l.length].classList.add('on');
    }, 5000);
  }
  function commencer() {
    if (bloquee()) { majEtat().then(() => { if (session && ecran === 'veille') { if (bloquee()) veille(); else service(); } }); return; }
    service(); majEtat().then(() => { if (session && bloquee() && ecran === 'service') veille(); });
  }

  /* --- Sur place ou a emporter --- */
  function service() {
    montrer('service', `<main class="service"><header>${LOGO}</header><h1>Où manges-tu&nbsp;?</h1>
      <div class="service-choix"><button data-service="sur_place">${SUR_PLACE}<b>Sur place</b></button><button data-service="emporter">${EMPORTER}<b>À emporter</b></button></div>
      <footer class="pied-simple"><button class="discret" data-annuler>Annuler</button>${boutonBas()}</footer></main>`);
  }

  /* --- La carte --- */
  function carte() {
    const cats = categories(), c = cats.find((x) => x.id === cmd.cat) || cats[0];
    cmd.cat = c.id;
    montrer('carte', `<main class="carte">${tete('Anas Grill')}
      <nav class="cats">${cats.map((x) => `<button data-cat="${x.id}" class="${x.id === c.id ? 'on' : ''}"><span>${img(x.items[0])}</span><b>${esc(x.nom)}</b></button>`).join('')}</nav>
      <section class="plats" data-plats>${grille(c)}</section>${barre()}</main>`);
    const on = app.querySelector('.cats .on'); if (on) on.scrollIntoView({ block: 'nearest' });
    suiteEnBas();
  }
  const tuilePlat = (i, avecInfo) => {
    const ep = ETAT.epuises.includes(i.id);
    return `<article class="plat${ep ? ' epuise' : ''}"><button class="plat-go" data-plat="${esc(i.id)}"${ep ? ' disabled' : ''}><span class="plat-photo">${img(i)}</span><b>${esc(i.n)}</b><em>${ep ? 'Épuisé' : (i.des ? '<small>dès</small> ' : '') + euros(i.p)}</em></button>${avecInfo ? `<button class="plat-i" data-info="${esc(i.id)}" aria-label="Infos et allergènes"><span>i</span></button>` : ''}</article>`;
  };
  const PLUS_BAS = '<p class="plus-bas off" aria-hidden="true">Glisse pour voir la suite ' + FLECHE + '</p>';
  function suiteEnBas() {
    const z = app.querySelector('.choix, .plats'), p = z && z.querySelector('.plus-bas');
    if (p) p.classList.toggle('off', z.scrollHeight - z.clientHeight - z.scrollTop < 30);
  }
  document.addEventListener('scroll', suiteEnBas, true);
  const grille = (c) => `<h2>${esc(c.nom)}</h2>${c.intro ? `<p class="intro">${esc(c.intro)}</p>` : ''}<div class="grille">${c.items.map((i) => tuilePlat(i, true)).join('')}</div>${PLUS_BAS}`;
  const barre = () => `<footer class="barre${nb() ? '' : ' vide'}" data-barre><span class="barre-n">${nb()}</span><div><small>Ma commande</small><b>${euros(total())}</b></div><button class="feu" data-panier${nb() ? '' : ' disabled'}>Voir ma commande ${FLECHE}</button></footer>`;
  function changerCat(id) {
    const c = categories().find((x) => x.id === id); if (!c) return;
    cmd.cat = id;
    app.querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('on', b.dataset.cat === id));
    const z = app.querySelector('[data-plats]'); z.innerHTML = grille(c); z.scrollTop = 0; suiteEnBas();
  }
  function info(i) {
    const a = i.allergenes, li = (l) => l.map((x) => `<li>${esc(x)}</li>`).join('');
    ouvrirCalque(`<div class="boite"><div class="boite-photo">${img(i, true)}</div><h2>${esc(i.n)}</h2>${i.d ? `<p>${esc(i.d)}</p>` : ''}
      ${a ? `<h3>Allergènes</h3><ul>${li(a.contient)}</ul>${a.peut.length ? `<p class="peut">Peut contenir :</p><ul>${li(a.peut)}</ul>` : ''}` : ''}<p class="peut">Une allergie ? Demande au comptoir avant de commander.</p>
      <button class="feu" data-fermer>Fermer</button></div>`);
  }
  function ouvrirCalque(h) { calque.innerHTML = h; calque.hidden = false; }
  function fermerCalque() { calque.hidden = true; calque.innerHTML = ''; compteur = null; }

  /* --- Un plat, etape par etape --- */
  let comp = null;
  function ouvrirPlat(id, n) {
    const i = PLATS[id]; if (!i) return;
    const l = n != null ? cmd.lignes[n] : null;
    if (!(i.groupes || []).length) { ajouter(i, {}); return; }
    comp = { i, ch: l ? JSON.parse(JSON.stringify(l.choix)) : {}, n: n != null ? n : null, p: 0, depuis: ecran };
    dessinerPlat();
  }
  // Les groupes ranges en etapes : l'essentiel un ecran a la fois, et on
  // regroupe ce qui se choisit d'un coup d'oeil.
  function etapes() {
    const { i, ch } = comp, out = [];
    const ajout = (cle, titre, g) => { const e = out.find((x) => x.cle === cle); if (e) e.g.push(g); else out.push({ cle, titre, g: [g] }); };
    (i.groupes || []).forEach((g) => {
      if (!visible(g, ch)) return;
      if (g.partie) return ajout('p:' + g.partie, g.partie, g);
      if (g.id === 'viande2') {
        const hote = out.find((e) => e.g.some((x) => x.id === (g.inclusSi ? g.inclusSi.groupe : 'viande')));
        if (hote) { hote.g.push(g); return; }
      }
      if (g.type === 'crudites' || g.type === 'retirer') return ajout('ing', 'Tes ingrédients', g);
      if (g.id === 'supplements' || g.id === 'gratinage') return ajout('sup', 'Un supplément ?', g);
      ajout(g.id, g.id === 'menu' ? 'Seul ou en menu ?' : g.titre, g);
    });
    // Un plat d'une formule sans rien a choisir ne fait pas une etape.
    return out.filter((e) => e.g.some((g) => g.type !== 'info'));
  }
  const valide = (e) => e.g.every((g) => (comp.ch[g.id] || []).length >= minDe(g, comp.ch));
  const passable = (e) => e.g.every((g) => !minDe(g, comp.ch) && !(comp.ch[g.id] || []).length);
  const MENU_TXT = { 'Seul': ['Seul', 'Juste le plat'], 'En menu (frites + boisson)': ['Menu', 'Frites + boisson'], 'En menu, frites cheddar': ['Menu cheddar', 'Frites cheddar + boisson'] };
  function dessinerPlat(garder) {
    const { i, ch } = comp, es = etapes(); comp.p = Math.max(0, Math.min(comp.p, es.length - 1));
    const e = es[comp.p], der = comp.p === es.length - 1, zone = app.querySelector('[data-choix]'), pos = garder && zone ? zone.scrollTop : 0;
    const libelle = der ? (comp.n != null ? 'Modifier' : 'Ajouter') + ' · ' + euros(prixDe(i, ch)) : e.cle === 'sup' && passable(e) ? 'Non merci' : 'Suivant';
    const html = `<main class="compo">
      <header class="compo-tete"><div class="compo-photo">${img(i, true)}</div><div class="compo-nom"><h1>${esc(i.n)}</h1><b>${euros(prixDe(i, ch))}</b></div><button class="rond" data-quitter aria-label="Fermer">${CROIX}</button></header>
      <div class="jauge">${es.map((x, n) => `<i class="${n < comp.p ? 'fait' : n === comp.p ? 'on' : ''}"></i>`).join('')}</div>
      <section class="choix" data-choix><h2>${esc(e.titre)}</h2>${e.g.map((g) => groupe(g, e)).join('')}${PLUS_BAS}</section>
      <footer class="compo-pied"><button class="discret" data-retour>${comp.p ? 'Retour' : 'Annuler'}</button><button class="feu" data-suite${valide(e) ? '' : ' disabled'}>${libelle} ${der ? '' : FLECHE}</button></footer></main>`;
    if (garder && ecran === 'compo') { app.innerHTML = html; app.querySelector('[data-choix]').scrollTop = pos; } else montrer('compo', html);
    suiteEnBas();
  }
  function groupe(g, e) {
    if (g.type === 'info') return `<p class="info">${esc(g.texte)}</p>`;
    const v = comp.ch[g.id] || [], seul = e.g.filter((x) => x.type !== 'info').length === 1, inc = inclus(g, comp.ch);
    let aide = g.type === 'retirer' ? 'Touche ce que tu ne veux pas' : g.type === 'crudites' ? 'Touche ce que tu veux' : g.aide || (g.max > 1 ? 'Jusqu’à ' + g.max : '');
    if (inc) aide = 'Comprise dans le maxi'; else if (!g.min && g.type !== 'retirer') aide = 'Facultatif' + (aide ? ' · ' + aide : '');
    if (g.type === 'sauces' && g.max > 1) aide += ' · touche deux fois pour la doubler';
    const titre = (seul && g.titre === e.titre) || g.id === 'menu' ? '' : inc ? '2e viande' : g.titre;
    const tuile = (o) => {
      const fois = v.filter((x) => x === o.n).length, on = fois > 0, m = g.id === 'menu' ? MENU_TXT[o.n] : null;
      const ph = o.photo || PHOTO_OPT[(g.type === 'sauces' ? 'sauces' : g.id) + ':' + o.n];
      const vis = m ? `<span class="tuile-menu">${img(comp.i)}${o.n === 'Seul' ? '' : '<img class="avec" src="../photos/boisson-dada-cola.webp" alt="" draggable="false">'}</span>` : ph ? `<img src="../photos/${ph}.webp" alt="" draggable="false">`
        : g.type === 'retirer' || (g.type === 'crudites' && o.n !== SANS_CRUDITES) ? ico(o.n) : /^Sans /.test(o.n) ? '<i class="sans"></i>' : '';
      const p = inc ? 'incluse' : o.p ? '+' + (Number.isInteger(o.p) ? o.p + ' €' : euros(o.p)) : '';
      return `<button class="tuile${vis ? '' : ' texte'}${on ? (g.type === 'retirer' ? ' retire' : ' on') : ''}${m ? ' large' : ''}" data-g="${esc(g.id)}" data-o="${esc(o.n)}" aria-pressed="${on}">${vis}<b>${esc(m ? m[0] : o.n)}</b>${m ? `<small>${esc(m[1])}</small>` : ''}${p ? `<em>${p}</em>` : ''}<u>${g.type === 'retirer' ? (on ? 'Sans' : '') : fois > 1 ? '×' + fois : on ? COCHE : ''}</u></button>`;
    };
    const peu = g.options.length <= 4 && !g.type && !g.options.some((o) => o.photo);
    return `<div class="groupe">${titre || aide ? `<p class="groupe-titre">${titre ? `<b>${esc(titre)}</b>` : ''}<span>${esc(aide)}</span></p>` : ''}<div class="tuiles${g.id === 'menu' ? ' menus' : peu ? ' peu' : seul && g.options.length <= 9 ? ' trois' : ''}">${g.options.map(tuile).join('')}</div></div>`;
  }
  let avance = null;
  function choisir(gid, nom) {
    const g = comp.i.groupes.find((x) => x.id === gid); if (!g) return;
    let v = (comp.ch[gid] || []).slice();
    const deja = v.filter((x) => x === nom).length, sans = () => v.filter((x) => x !== nom);
    if (g.type === 'retirer') v = deja ? sans() : v.concat(nom);
    else if (g.type === 'crudites') {
      if (nom === SANS_CRUDITES) v = deja ? [] : [nom];
      else { v = v.filter((x) => x !== SANS_CRUDITES); v = deja ? sans() : v.concat(nom); }
    } else if (g.type === 'sauces') {
      v = v.filter((x) => x !== 'Sans sauce');
      if (nom === 'Sans sauce') v = deja ? [] : [nom];
      else if (g.max === 1) v = deja ? [] : [nom];
      else if (deja < 2 && v.length < g.max) v = v.concat(nom);
      else if (deja) v = sans();
      else toast(g.max + ' sauces maximum : touche une sauce pour la retirer');
    } else if (g.max === 1) v = deja && !minDe(g, comp.ch) ? [] : [nom];
    else if (deja) v = sans();
    else if (v.length < g.max) v = v.concat(nom);
    else toast(g.max + ' maximum');
    comp.ch[gid] = v;
    // Un choix qui en fait disparaitre un autre (« Seul » : plus de boisson) l'efface.
    comp.i.groupes.forEach((x) => { if (x.type !== 'info' && !visible(x, comp.ch)) comp.ch[x.id] = []; });
    dessinerPlat(true);
    // Un seul choix a faire sur l'ecran : on passe au suivant tout seul.
    const es = etapes(), e = es[comp.p], vrais = e.g.filter((x) => x.type !== 'info');
    clearTimeout(avance);
    if (vrais.length === 1 && !g.type && g.max === 1 && minDe(g, comp.ch) === 1 && comp.p < es.length - 1) avance = setTimeout(suite, 320);
  }
  function suite() {
    clearTimeout(avance); if (!comp) return;
    const es = etapes(); if (!valide(es[comp.p])) return;
    if (comp.p < es.length - 1) { comp.p++; dessinerPlat(); return; }
    const { i, ch, n, depuis } = comp; comp = null;
    if (n != null) { cmd.lignes[n] = { ...cmd.lignes[n], choix: ch, prix: prixDe(i, ch), resume: resume(i, ch) }; panier(); } else ajouter(i, ch, depuis);
  }
  function quitter() {
    clearTimeout(avance); const d = comp ? comp.depuis : 'carte'; comp = null;
    if (d === 'panier') panier(); else if (d === 'plus') petitPlus(); else carte();
  }
  function ajouter(i, ch, depuis) {
    const cle = i.id + JSON.stringify(ch), l = cmd.lignes.find((x) => x.id + JSON.stringify(x.choix) === cle);
    if (l) l.qte = Math.min(20, l.qte + 1); else cmd.lignes.push({ id: i.id, n: i.n, choix: ch, qte: 1, prix: prixDe(i, ch), resume: resume(i, ch) });
    if ((depuis || ecran) === 'plus') petitPlus();
    else if (ecran === 'carte') app.querySelector('[data-barre]').outerHTML = barre();
    else carte();
    const b = app.querySelector('[data-barre]'); if (b) b.classList.add('saute');
    toast(i.n + ' ajouté');
  }

  /* --- Un petit plus ? (une seule fois, seulement ce qui manque) --- */
  const aBoisson = () => cmd.lignes.some((l) => l.id === 'canette' || l.id === 'eau' || (l.choix.boisson || []).length || /^enfant/.test(l.id));
  function propositions() {
    categories();
    return [...(aBoisson() ? [] : ['canette', 'eau']), 'tiramisu', 'gr-tenders', 'bouchees-camembert', 'gr-nuggets']
      .filter((id) => PLATS[id] && !cmd.lignes.some((l) => l.id === id) && !ETAT.epuises.includes(id)).slice(0, 4);
  }
  function petitPlus() {
    const l = propositions(); if (cmd.petitPlus == false) cmd.avantPlus = nb();
    cmd.petitPlus = true;
    if (!l.length) return panier();
    montrer('plus', `<main class="plus"><header>${LOGO}</header><h1>Un petit plus&nbsp;?</h1><div class="grille">${l.map((id) => tuilePlat(PLATS[id])).join('')}</div>
      <footer class="pied-simple"><button class="discret" data-carte>Retour à la carte</button><button class="feu" data-recap>${nb() > cmd.avantPlus ? 'Continuer' : 'Non merci'} ${FLECHE}</button></footer></main>`);
  }

  /* --- La commande --- */
  function panier() {
    if (!cmd.lignes.length) return carte();
    categories();
    const avant = ecran === 'panier' && app.querySelector('.lignes') ? app.querySelector('.lignes').scrollTop : 0;
    const anime = ecran !== 'panier';
    montrer('panier', `<main class="recap">${tete('Ma commande')}
      <ul class="lignes">${cmd.lignes.map((l, n) => {
        const i = PLATS[l.id] || l;
        return `<li><span class="ligne-photo">${img(i)}</span><div class="ligne-texte"><b>${esc(l.n)}</b>${l.resume ? `<small>${esc(l.resume)}</small>` : ''}${(i.groupes || []).length ? `<button data-modifier="${n}">Modifier</button>` : ''}</div>
          <div class="qte"><button data-moins="${n}" aria-label="${l.qte > 1 ? 'Moins' : 'Retirer'}">${l.qte > 1 ? '−' : CROIX}</button><b>${l.qte}</b><button data-plus="${n}" aria-label="Plus">+</button></div><em>${euros(l.prix * l.qte)}</em></li>`;
      }).join('')}</ul>
      <div class="recap-total"><span>Total</span><b>${euros(total())}</b></div>
      <footer class="pied-simple"><button class="discret" data-carte>Ajouter</button><button class="feu" data-valider>Valider, je paie à la caisse</button></footer></main>`);
    if (!anime) app.firstElementChild.classList.remove('entre');
    app.querySelector('.lignes').scrollTop = avant;
  }
  let envoi = false;
  function valider() {
    if (envoi) return; envoi = true;
    ouvrirCalque('<div class="boite"><span class="roue"></span><h2>On envoie ta commande…</h2></div>');
    const corps = { action: 'commander', jeton: session.jeton, ref: cmd.ref, service: cmd.service, total_cents: Math.round(total() * 100), lignes: cmd.lignes.map((l) => ({ id: l.id, qte: l.qte, choix: l.choix })) };
    const faire = () => DEMO ? new Promise((ok) => setTimeout(() => ok({ commande: { numero: 35, heure_prevue: new Date(Date.now() + 900000).toISOString(), total_cents: corps.total_cents } }), 900)) : appel(corps);
    // Coupure : un deuxieme essai avec la meme reference, jamais de doublon.
    faire().catch((e) => { if (e.refus || e.acces) throw e; return new Promise((ok) => setTimeout(ok, 1500)).then(faire); })
      .then((j) => { envoi = false; fin(j.commande); })
      .catch(async (e) => {
        if (e.acces) { envoi = false; return desactiver(e.message); }
        if (e.refus) {
          // Ce qui vient d'etre epuise sort de la commande, les prix sont relus.
          await majEtat(); categories();
          cmd.lignes = cmd.lignes.filter((l) => PLATS[l.id] && !ETAT.epuises.includes(l.id)).map((l) => ({ ...l, prix: prixDe(PLATS[l.id], l.choix) }));
        }
        envoi = false; if (!session) return;
        panier();
        ouvrirCalque(`<div class="boite"><h2>${e.refus ? 'Petit souci' : 'Pas de connexion'}</h2><p>${esc(e.refus ? e.message : 'La commande n’a pas pu partir. Réessaie, ou commande au comptoir.')}</p><button class="feu" data-fermer>D’accord</button></div>`);
      });
  }

  /* --- Le numero --- */
  let finT = null;
  function fin(c) {
    const lignes = cmd.lignes.slice(), serv = leService(), reste = 20;
    montrer('fin', `<main class="fin"><header>${LOGO}</header><p class="fin-ok">C’est noté&nbsp;!</p><p class="fin-label">Ton numéro</p><b class="fin-num">${c.numero}</b>
      <div class="fin-payer"><span>Donne ton numéro à la caisse et paie</span><b>${euros(c.total_cents / 100)}</b></div><p class="fin-heure">On prépare ta commande dès que tu as payé.</p>
      <footer class="pied-simple"><button class="feu" data-terminer>Terminer</button></footer><i class="fin-jauge" style="animation-duration:${reste}s"></i></main>`);
    if (reglage.ticket) ticket(c, lignes, serv);
    clearTimeout(finT); finT = setTimeout(() => { if (ecran === 'fin') veille(); }, reste * 1000);
  }
  // Le ticket du client : imprimante de la borne, imprimante par defaut de Windows
  // (le navigateur est lance avec --kiosk-printing : pas de fenetre).
  function ticket(c, lignes, serv) {
    const f = document.createElement('iframe'); f.className = 'imprime'; document.body.appendChild(f);
    const d = f.contentDocument; d.open();
    d.write(`<!doctype html><meta charset="utf-8"><style>@page{size:80mm auto;margin:0}body{width:72mm;margin:0 4mm;font:13px/1.35 sans-serif;color:#000;text-align:center}h1{font-size:54px;margin:4px 0}h2{font-size:18px;margin:8px 0}ul{list-style:none;margin:0;padding:0;text-align:left}li{margin:4px 0}small{display:block;padding-left:8px}hr{border:0;border-top:1px dashed #000}</style>
      <b>ANAS GRILL ${esc(session.snack.nom.toUpperCase())}</b><br>${esc(serv)}<h1>${c.numero}</h1><hr><ul>${lignes.map((l) => `<li><b>${l.qte} × ${esc(l.n)}</b>${l.resume ? `<small>${esc(l.resume)}</small>` : ''}</li>`).join('')}</ul><hr><h2>À PAYER À LA CAISSE : ${euros(c.total_cents / 100)}</h2>Ce ticket n’est pas une preuve de paiement.<br>&nbsp;`);
    d.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) {} setTimeout(() => f.remove(), 8000); }, 300);
  }

  /* ---------------- reglages caches : 4 s d'appui sur le logo de la veille ---------------- */
  let secretT = null, secretFait = false;
  function secret() {
    secretFait = true;
    const ouvrir = () => ouvrirCalque(`<div class="boite"><h2>Réglages de la borne</h2><p>${esc(session.snack.nom)} · version ${esc(window.BORNE.v)}</p>
      <button class="ligne-r" data-r="ticket">Ticket client : <b>${reglage.ticket ? 'oui' : 'non'}</b></button><button class="ligne-r" data-r="essai">Imprimer un ticket d’essai</button>
      <button class="ligne-r" data-r="recharger">Recharger la borne</button><button class="ligne-r" data-r="changer">Changer de restaurant</button><button class="feu" data-fermer>Fermer</button></div>`);
    if (DEMO) return ouvrir();
    ouvrirCalque('<div class="boite"><div id="pave-reglages"></div><button class="discret" data-fermer>Fermer</button></div>');
    ouvrirPave('#pave-reglages', 'Réglages', 'Code cuisine du restaurant', (code) => appel({ action: 'activer', code }).then((j) => {
      if (j.snack.id !== session.snack.id) throw new Error('Ce n’est pas le code de ce restaurant.');
      pave = null; ouvrir();
    }));
  }
  function reglages(r) {
    if (r === 'ticket') { reglage.ticket = !reglage.ticket; ecrire('ag-borne-reglage', reglage); calque.querySelector('[data-r=ticket] b').textContent = reglage.ticket ? 'oui' : 'non'; }
    if (r === 'essai') ticket({ numero: 0, total_cents: 1000, heure_prevue: new Date().toISOString() }, [{ qte: 1, n: 'Ticket d’essai', resume: 'si tu le lis, l’impression marche' }], 'Essai');
    if (r === 'recharger') location.reload();
    if (r === 'changer' && !DEMO) desactiver();
  }

  /* ---------------- inactivite et mises a jour ---------------- */
  let dernier = Date.now(), compteur = null;
  function bouge() { dernier = Date.now(); }
  setInterval(() => {
    // Reglages oublies ouverts : la veille reprend.
    if (ecran === 'veille' && !calque.hidden && Date.now() - dernier > 60000) { pave = null; fermerCalque(); }
    if (['veille', 'activation', 'fin', ''].includes(ecran) || envoi) return;
    if (compteur != null) {
      compteur--;
      const n = calque.querySelector('[data-compte]'); if (n) n.textContent = compteur;
      if (compteur <= 0) veille();
      return;
    }
    if (Date.now() - dernier > 45000) { ouvrirCalque('<div class="boite"><h2>Tu es toujours là&nbsp;?</h2><p>Ta commande s’efface dans <b data-compte>15</b> s</p><button class="feu" data-la>Je continue</button></div>'); compteur = 15; }
  }, 1000);
  // A la veille : l'etat toutes les 5 min en service, 30 min sinon (cout du serveur), 1 min si la connexion est coupee.
  setInterval(() => {
    if (ecran !== 'veille' || !session || !calque.hidden) return;
    if (Date.now() - dernierEtat < (horsLigne ? 60000 : bloquee() ? 1800000 : 300000)) return;
    const avant = bloquee();
    majEtat().then(() => { if (session && ecran === 'veille' && calque.hidden && bloquee() !== avant) veille(); });
  }, 30000);
  setInterval(() => {
    if (ecran !== 'veille' || !calque.hidden) return;
    fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (j.v && j.v !== window.BORNE.v && ecran === 'veille' && sessionStorage.getItem('borne-v') !== j.v) { sessionStorage.setItem('borne-v', j.v); location.reload(); }
    }).catch(() => {});
  }, 900000);

  /* ---------------- les gestes ---------------- */
  let toastT = null;
  function toast(t) {
    let z = document.getElementById('toast');
    if (!z) { z = document.createElement('p'); z.id = 'toast'; z.setAttribute('role', 'status'); document.body.appendChild(z); }
    z.textContent = t; z.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => z.classList.remove('on'), 1700);
  }
  function annuler() {
    if (!cmd.lignes.length) return veille();
    ouvrirCalque('<div class="boite"><h2>Annuler ta commande&nbsp;?</h2><p>Tout ce que tu as choisi sera effacé.</p><button class="feu" data-fermer>Non, je continue</button><button class="discret" data-oui-annuler>Oui, annuler</button></div>');
  }
  document.addEventListener('pointerdown', (e) => {
    bouge(); secretFait = false;
    if (ecran === 'veille' && calque.hidden && e.target.closest('[data-secret]')) { clearTimeout(secretT); secretT = setTimeout(secret, 4000); }
  });
  ['pointerup', 'pointercancel'].forEach((t) => document.addEventListener(t, () => clearTimeout(secretT)));
  document.addEventListener('click', (e) => {
    if (secretFait) { secretFait = false; return; } // le doigt se releve apres l'appui long
    const q = (s) => e.target.closest(s);
    let b;
    if ((b = q('[data-k]')) && pave) return touchePave(b.dataset.k);
    if (!calque.hidden) {
      if (q('[data-la]')) fermerCalque();
      else if (q('[data-oui-annuler]')) veille();
      else if ((b = q('[data-r]'))) reglages(b.dataset.r);
      else if (q('[data-fermer]')) { pave = null; fermerCalque(); }
      return;
    }
    if (ecran === 'veille') return commencer();
    if (q('[data-bas]')) { const on = document.body.classList.toggle('bas'); q('[data-bas]').querySelector('span').textContent = on ? 'Écran entier' : 'Abaisser'; return; }
    if (q('[data-annuler]')) return annuler();
    if ((b = q('[data-service]'))) { cmd.service = b.dataset.service; return carte(); }
    if ((b = q('[data-cat]'))) return changerCat(b.dataset.cat);
    if ((b = q('[data-info]'))) return info(PLATS[b.dataset.info]);
    if ((b = q('[data-plat]'))) return ouvrirPlat(b.dataset.plat);
    if ((b = q('[data-o]')) && comp) return choisir(b.dataset.g, b.dataset.o);
    if (q('[data-suite]')) return suite();
    if (q('[data-retour]') && comp) { clearTimeout(avance); if (comp.p) { comp.p--; dessinerPlat(); } else quitter(); return; }
    if (q('[data-quitter]')) return quitter();
    if (q('[data-panier]')) return cmd.petitPlus ? panier() : petitPlus();
    if (q('[data-recap]')) return panier();
    if (q('[data-carte]')) return carte();
    if ((b = q('[data-modifier]'))) return ouvrirPlat(cmd.lignes[+b.dataset.modifier].id, +b.dataset.modifier);
    if ((b = q('[data-moins],[data-plus]'))) {
      const moins = b.dataset.moins != null, n = +(moins ? b.dataset.moins : b.dataset.plus), l = cmd.lignes[n];
      l.qte = Math.min(20, l.qte + (moins ? -1 : 1)); if (l.qte <= 0) cmd.lignes.splice(n, 1);
      return panier();
    }
    if (q('[data-valider]')) return valider();
    if (q('[data-terminer]')) { clearTimeout(finT); veille(); }
  });

  // La borne reste sur sa page : ni menu, ni zoom, ni glisser, ni raccourci, ni retour arriere.
  ['contextmenu', 'dragstart', 'selectstart', 'gesturestart'].forEach((t) => document.addEventListener(t, (e) => e.preventDefault()));
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  document.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  if (!DEMO) document.addEventListener('keydown', (e) => { if (e.ctrlKey || e.altKey || e.metaKey || /^F\d+$|Escape|Browser/.test(e.key)) e.preventDefault(); });
  history.pushState(null, '', location.href);
  window.addEventListener('popstate', () => history.pushState(null, '', location.href));

  if (!session) activation();
  else { veille(); majEtat().then(() => { if (session && ecran === 'veille') veille(); }); }
})();
