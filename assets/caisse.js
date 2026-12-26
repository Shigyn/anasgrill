/* ===================================================================
   Anas Grill — l'ecran de caisse des bornes (LocWeb, 2026-12-26)
   Sur un telephone ou une tablette au comptoir. Le client dit « je suis le
   35 » : on touche 35, on encaisse, on touche « Paye », le ticket sort en
   cuisine. Active une fois avec le code cuisine du snack.
   =================================================================== */
(function () {
  'use strict';
  const C = window.CAISSE, app = document.getElementById('app'), volet = document.getElementById('volet');
  const DEMO = new URLSearchParams(location.search).has('demo');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const euros = (c) => (c / 100).toFixed(2).replace('.', ',') + ' €';
  const lire = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const ecrire = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  let session = DEMO ? { jeton: 'demo', snack: { nom: 'Démonstration' } } : lire('ag-caisse');
  let son = lire('ag-caisse-son') !== false;
  let liste = [], connues = null, ouverte = null, envoi = false, canal = null, client = null, canalOk = DEMO, horsLigne = false, minuteur = null;

  /* ---------------- le serveur ---------------- */
  const il = (min) => new Date(Date.now() - min * 60000).toISOString();
  let demo = [
    { id: 'a', numero: 35, prenom: 'Borne · Sur place', cree_le: il(1), total_cents: 1850, lignes: [{ qte: 1, n: 'Tacos 2 viandes', resume: 'poulet, kefta · sauce algérienne' }, { qte: 1, n: 'Canette', resume: 'Coca-Cola' }, { qte: 1, n: 'Tiramisu', resume: '' }] },
    { id: 'b', numero: 36, prenom: 'Borne · À emporter', cree_le: il(0), total_cents: 950, lignes: [{ qte: 1, n: 'Burger Anas Grill', resume: 'sans oignons' }] },
  ];
  function appel(corps) {
    if (DEMO) {
      if (corps.action !== 'caisse') demo = demo.filter((x) => x.id !== corps.id);
      return new Promise((ok) => setTimeout(() => ok({ fait: true, commandes: demo.slice() }), 250));
    }
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 12000);
    return fetch(C.fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jeton: session && session.jeton, ...corps }), signal: stop.signal })
      .then((r) => r.json().catch(() => ({})).then((j) => {
        if (r.ok) return j;
        const e = new Error(j.refus || 'Pas de connexion. Réessaie.'); e.acces = !!j.acces; throw e;
      }), () => { throw new Error('Pas de connexion. Réessaie.'); }).finally(() => clearTimeout(t));
  }

  /* ---------------- activation ---------------- */
  function activation(erreur) {
    clearTimeout(minuteur); fermer();
    if (canal && client) { client.removeChannel(canal); canal = null; }
    app.innerHTML = `<main class="entree"><img src="../assets/logo.webp" alt="Anas Grill" width="130"><h1>Caisse des bornes</h1>
      <form><label for="code">Code cuisine du restaurant</label><input id="code" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="8 chiffres"><p class="erreur" role="alert">${esc(erreur || '')}</p><button class="feu">Ouvrir la caisse</button></form></main>`;
    app.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const b = app.querySelector('button'), code = app.querySelector('input').value; b.disabled = true;
      appel({ action: 'activer', pour: 'caisse', code }).then((j) => { session = { jeton: j.jeton, snack: j.snack }; ecrire('ag-caisse', session); demarrer(); })
        .catch((x) => { b.disabled = false; app.querySelector('.erreur').textContent = x.message; });
    });
  }
  function desactiver(m) { session = null; ecrire('ag-caisse', null); activation(m); }

  /* ---------------- la liste ---------------- */
  function demarrer() {
    connues = null;
    app.innerHTML = `<header class="tete"><img src="../assets/logo.webp" alt="" width="54"><div><b>Caisse des bornes</b><small>${esc(session.snack.nom)} · <span data-etat>Connexion…</span></small></div><button class="rond" data-son aria-pressed="${son}"></button></header>
      <main class="liste" data-liste aria-live="polite"></main>${DEMO ? '<p class="demo">Démonstration : rien n’est envoyé en cuisine</p>' : ''}`;
    boutonSon(); charger();
    if ('wakeLock' in navigator) veiller();
  }
  function boutonSon() { const b = app.querySelector('[data-son]'); b.setAttribute('aria-pressed', son); b.textContent = son ? 'Son : oui' : 'Son : non'; }
  const attente = (d) => { const m = Math.floor((Date.now() - Date.parse(d)) / 60000); return m < 1 ? 'à l’instant' : 'il y a ' + (m < 60 ? m + ' min' : Math.floor(m / 60) + ' h'); };
  const service = (c) => c.prenom.replace(/^Borne · /, '');
  function dessiner() {
    const z = app.querySelector('[data-liste]'); if (!z) return;
    const e = app.querySelector('[data-etat]');
    e.textContent = horsLigne ? 'Hors ligne' : 'En ligne'; e.className = horsLigne ? 'off' : 'on';
    z.innerHTML = (horsLigne ? '<p class="alerte">Connexion perdue. Les nouvelles commandes s’afficheront au retour du réseau.</p>' : '') +
      (liste.length ? liste.map((c) => `<button class="cmd" data-id="${esc(c.id)}"><b>${c.numero}</b><span>${esc(service(c))}<small>${attente(c.cree_le)}</small></span><em>${euros(c.total_cents)}</em></button>`).join('')
        : '<p class="vide"><b>Rien à encaisser</b>Les commandes des bornes arrivent ici toutes seules.</p>');
  }
  function recevoir(l) {
    const neuve = connues && l.some((c) => !connues.has(c.id));
    liste = l; connues = new Set(l.map((c) => c.id));
    if (neuve) sonner();
    // Encaissee depuis un autre appareil pendant qu'on la regarde.
    if (ouverte && !envoi && !connues.has(ouverte)) { fermer(); toast('Commande déjà traitée'); }
    dessiner();
  }
  let enCours = null;
  function charger() {
    if (!session) return Promise.resolve();
    if (enCours) return enCours;
    enCours = appel({ action: 'caisse' }).then((j) => { horsLigne = false; if (!canal && j.canal) ecouter(j.canal); if (!envoi) recevoir(j.commandes); })
      .catch((e) => { if (e.acces) return desactiver(e.message); horsLigne = true; dessiner(); })
      .finally(() => { enCours = null; boucle(); });
    return enCours;
  }
  // Le direct apporte les commandes. L'appel regulier n'est qu'un filet : 2 min, ou 15 s
  // si le direct est coupe. Ecran eteint : aucun appel (cout du serveur).
  function boucle() {
    clearTimeout(minuteur); if (!session || DEMO) return;
    minuteur = setTimeout(() => { if (document.hidden) return; charger(); }, canalOk && !horsLigne ? 120000 : 15000);
  }
  function ecouter(nom) {
    if (!window.supabase) return;
    client = client || window.supabase.createClient(C.url, C.cle, { auth: { persistSession: false } });
    canal = client.channel('ag-cuisine-' + nom).on('broadcast', { event: 'commande' }, () => charger())
      .subscribe((st) => { const avant = canalOk; canalOk = st === 'SUBSCRIBED'; if (canalOk && !avant) charger(); else boucle(); });
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && session) { charger(); veiller(); } });
  setInterval(() => { if (!document.hidden && liste.length) dessiner(); }, 30000);

  /* ---------------- une commande ---------------- */
  function ouvrir(id) {
    const c = liste.find((x) => x.id === id); if (!c) return;
    ouverte = id;
    volet.innerHTML = `<section role="dialog" aria-modal="true" aria-labelledby="v-num"><header><b id="v-num">N° ${c.numero}</b><span>${esc(service(c))}</span></header>
      <ul>${c.lignes.map((l) => `<li><b>${l.qte} × ${esc(l.n)}</b><em>${l.prix_u ? euros(l.prix_u * l.qte) : ''}</em>${l.resume ? `<small>${esc(l.resume)}</small>` : ''}</li>`).join('')}</ul>
      <p class="total"><span>À encaisser</span><b>${euros(c.total_cents)}</b></p><p class="erreur" role="alert"></p>
      <button class="feu" data-paye>Payé, envoyer en cuisine</button><div class="deux"><button class="discret" data-retour>Retour</button><button class="discret" data-parti>Client parti</button></div></section>`;
    volet.hidden = false; volet.querySelector('[data-paye]').focus();
  }
  function fermer() { ouverte = null; volet.hidden = true; volet.innerHTML = ''; }
  function traiter(action) {
    if (envoi || !ouverte) return;
    const c = liste.find((x) => x.id === ouverte); envoi = true;
    volet.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    appel({ action, id: c.id }).then((j) => {
      envoi = false; fermer(); recevoir(j.commandes);
      toast(!j.fait ? 'Le ' + c.numero + ' était déjà traité' : action === 'encaisser' ? 'Le ' + c.numero + ' part en cuisine' : 'Le ' + c.numero + ' est annulé');
    }).catch((e) => {
      envoi = false; if (e.acces) return desactiver(e.message);
      volet.querySelectorAll('button').forEach((b) => { b.disabled = false; });
      volet.querySelector('.erreur').textContent = e.message;
    });
  }

  /* ---------------- son, ecran allume, message ---------------- */
  let audio = null;
  function sonner() {
    if (!son) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      [0, .18].forEach((d, n) => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = n ? 1175 : 880; g.gain.setValueAtTime(.25, audio.currentTime + d); g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + d + .3); o.connect(g).connect(audio.destination); o.start(audio.currentTime + d); o.stop(audio.currentTime + d + .32); });
    } catch (e) {}
  }
  function veiller() { try { navigator.wakeLock.request('screen').catch(() => {}); } catch (e) {} }
  let toastT = null;
  function toast(t) { const z = document.getElementById('toast'); z.textContent = t; z.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => z.classList.remove('on'), 2600); }

  document.addEventListener('click', (e) => {
    if (audio && audio.state === 'suspended') audio.resume();
    const q = (s) => e.target.closest(s); let b;
    if (q('[data-paye]')) traiter('encaisser');
    else if ((b = q('[data-parti]'))) { if (b.dataset.sur) traiter('abandonner'); else { b.dataset.sur = 1; b.textContent = 'Sûr ? Annuler'; } }
    else if (q('[data-retour]') || (e.target === volet && !envoi)) fermer();
    else if (q('[data-son]')) { son = !son; ecrire('ag-caisse-son', son); boutonSon(); sonner(); }
    else if ((b = q('[data-id]'))) ouvrir(b.dataset.id);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !volet.hidden && !envoi) fermer(); });
  if (session) demarrer(); else activation();
})();
