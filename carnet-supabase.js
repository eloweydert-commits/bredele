/* Le carnet des Bredele — connexion, carnets de famille et stockage sur Supabase.
   Fournit à l'appli les mêmes briques qu'avant : claude.use('db' | 'user' | 'assets'). */
(() => {
  const CFG = window.BREDELE_CONFIG || {};
  const $ = s => document.querySelector(s);
  const store = {get(k){try{return localStorage.getItem(k)}catch(e){return null}}, set(k,v){try{v == null ? localStorage.removeItem(k) : localStorage.setItem(k,v)}catch(e){}}};
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  let resolveReady; const ready = new Promise(r => resolveReady = r);
  window.claude = { use: async name => { const ctx = await ready; return ctx ? ctx[name] || null : null; } };

  const gate = $('#gate'), box = $('#gatebox');
  let flash = '';
  const show = html => { box.innerHTML = html + (flash ? `<p class="gerr">${flash}</p>` : ''); flash = ''; gate.hidden = false; document.body.classList.add('gated'); };
  const hide = () => { gate.hidden = true; document.body.classList.remove('gated'); };

  if (!CFG.url || !CFG.anonKey || !window.supabase) {
    show(`<h2>Configuration à faire</h2><p>Renseignez l'adresse et la clé de votre projet Supabase dans le fichier <code>config.js</code>, puis redéployez. Le mode d'emploi est dans <code>LISEZMOI.md</code>.</p>`);
    return;
  }
  const sb = window.supabase.createClient(CFG.url, CFG.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' } });

  // Invitation dans l'adresse : ?invite=CODE (gardée pendant la connexion)
  const recovery = /type=recovery/.test(location.hash);
  const qs = new URLSearchParams(location.search);
  if (qs.get('invite')) { store.set('bredele-invite', qs.get('invite')); qs.delete('invite'); history.replaceState(null, '', location.pathname + (qs.toString() ? '?' + qs : '') + location.hash); }

  const err = e => (e && (e.message || e.error_description)) || 'erreur inconnue';
  let started = false;

  async function start(session) {
    if (started || !session) return; started = true;
    const uid = session.user.id;
    try {
      // 1. Prénom
      if (recovery) await newPassword();
      let { data: prof } = await sb.from('profils').select('prenom').eq('user_id', uid).maybeSingle();
      const metaName = (session.user.user_metadata?.prenom || '').trim();
      if (!prof && metaName) { const { error } = await sb.from('profils').upsert({ user_id: uid, prenom: metaName.slice(0, 40) }); if (!error) prof = { prenom: metaName }; }
      if (!prof) prof = await askName(uid);
      // 2. Invitation en attente
      const code = store.get('bredele-invite');
      if (code) {
        const { data: f, error } = await sb.rpc('rejoindre_foyer', { code_invit: code });
        store.set('bredele-invite', null);
        if (error) flash = `Le lien d'invitation n'a pas marché : ${esc(err(error))}.`;
        else store.set('bredele-foyer', f);
      }
      // 3. Carnet
      const foyer = await pickFoyer(uid);
      hide();
      resolveReady(await makeCtx(uid, prof.prenom, foyer));
      accountBar(foyer, prof.prenom);
    } catch (e) {
      started = false;
      show(`<h2>Oups</h2><p>${esc(err(e))}</p><button class="btn main" onclick="location.reload()">Réessayer</button>`);
    }
  }

  function alertGate(msg) { const n = document.createElement('p'); n.className = 'gerr'; n.innerHTML = msg; box.prepend(n); }

  const back = location.origin + location.pathname;
  function login(mode = 'in') {
    const inv = store.get('bredele-invite') ? '<p class="gok">Vous avez été invité dans un carnet de famille : connectez-vous ou créez votre compte pour le rejoindre.</p>' : '';
    const tabs = `<div class="gtabs" role="tablist"><button type="button" role="tab" data-m="in" aria-selected="${mode === 'in'}">Se connecter</button><button type="button" role="tab" data-m="up" aria-selected="${mode === 'up'}">Créer un compte</button></div>`;
    if (mode === 'forgot') {
      show(`<h2>Mot de passe oublié</h2><p>Entrez votre adresse e-mail : vous recevrez un lien pour choisir un nouveau mot de passe.</p>
        <form id="gfg"><label class="fld">Adresse e-mail<input type="email" name="email" required autocomplete="email"></label><button class="btn main" type="submit">Recevoir le lien</button></form>
        <p class="meta"><a href="#" data-m="in">Retour à la connexion</a></p>`);
      $('#gfg').addEventListener('submit', async e => {
        e.preventDefault(); const email = new FormData(e.target).get('email').trim();
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: back });
        if (error) { alertGate(`Pas pu envoyer le lien : ${esc(err(error))}.`); return; }
        show(`<h2>Regardez vos e-mails</h2><p>Un lien pour choisir un nouveau mot de passe vient de partir vers <strong>${esc(email)}</strong>.</p><p class="meta"><a href="#" data-m="in">Retour à la connexion</a></p>`);
      });
    } else {
      const up = mode === 'up';
      show(`<h2>Bienvenue dans le carnet des Bredele</h2>${inv}${tabs}
        <form id="glog">${up ? '<label class="fld">Prénom<input name="prenom" required maxlength="40" autocomplete="given-name"></label>' : ''}
        <label class="fld">Adresse e-mail<input type="email" name="email" required autocomplete="email" placeholder="prenom@exemple.fr"></label>
        <label class="fld">Mot de passe${up ? ' <small>8 caractères minimum</small>' : ''}<input type="password" name="pw" required minlength="${up ? 8 : 1}" autocomplete="${up ? 'new-password' : 'current-password'}"></label>
        <label class="tgl"><input type="checkbox" id="gshow"> Afficher le mot de passe</label>
        <button class="btn main" type="submit">${up ? 'Créer mon compte' : 'Se connecter'}</button></form>
        ${up ? '' : '<p class="meta"><a href="#" data-m="forgot">Mot de passe oublié ?</a></p>'}`);
      $('#gshow').onchange = e => { $('#glog [name=pw]').type = e.target.checked ? 'text' : 'password'; };
      $('#glog').addEventListener('submit', async e => {
        e.preventDefault();
        const f = new FormData(e.target), email = f.get('email').trim(), password = f.get('pw');
        const b = e.target.querySelector('button[type=submit]'); b.disabled = true;
        if (up) {
          const prenom = (f.get('prenom') || '').trim().slice(0, 40);
          const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: back, data: { prenom } } });
          b.disabled = false;
          if (error) { alertGate(`Pas pu créer le compte : ${esc(frErr(error))}.`); return; }
          if (!data.session) show(`<h2>Plus qu'une étape</h2><p>Un e-mail de confirmation vient de partir vers <strong>${esc(email)}</strong>. Cliquez sur le lien qu'il contient, puis revenez vous connecter.</p><p class="meta"><a href="#" data-m="in">Se connecter</a></p>`);
        } else {
          const { error } = await sb.auth.signInWithPassword({ email, password });
          b.disabled = false;
          if (error) alertGate(esc(frErr(error)));
        }
      });
    }
    box.querySelectorAll('[data-m]').forEach(a => a.onclick = ev => { ev.preventDefault(); login(a.dataset.m); });
  }

  function frErr(e) {
    const m = err(e);
    if (/invalid login credentials/i.test(m)) return 'Adresse e-mail ou mot de passe incorrect';
    if (/email not confirmed/i.test(m)) return 'Adresse e-mail pas encore confirmée : cliquez sur le lien reçu par e-mail';
    if (/already registered|already exists/i.test(m)) return 'Un compte existe déjà avec cette adresse : connectez-vous';
    if (/password should be|at least/i.test(m)) return 'Mot de passe trop court (8 caractères minimum)';
    if (/rate limit/i.test(m)) return 'Trop d\'essais, réessayez dans quelques minutes';
    return m;
  }

  function newPassword() {
    return new Promise(res => {
      show(`<h2>Nouveau mot de passe</h2><form id="gnp"><label class="fld">Nouveau mot de passe <small>8 caractères minimum</small><input type="password" name="pw" required minlength="8" autocomplete="new-password"></label><button class="btn main" type="submit">Enregistrer</button></form>`);
      $('#gnp').addEventListener('submit', async e => {
        e.preventDefault();
        const { error } = await sb.auth.updateUser({ password: new FormData(e.target).get('pw') });
        if (error) { alertGate(esc(frErr(error))); return; }
        res();
      });
    });
  }

  function askName(uid) {
    return new Promise(res => {
      show(`<h2>Comment vous appelez-vous ?</h2><p>Votre prénom s'affichera à côté de ce que vous cochez.</p>
        <form id="gname"><label class="fld">Prénom<input name="p" required maxlength="40" autocomplete="given-name"></label><button class="btn main" type="submit">Continuer</button></form>`);
      $('#gname').addEventListener('submit', async e => {
        e.preventDefault();
        const prenom = new FormData(e.target).get('p').trim().slice(0, 40); if (!prenom) return;
        const { error } = await sb.from('profils').upsert({ user_id: uid, prenom });
        if (error) { alertGate(esc(err(error))); return; }
        res({ prenom });
      });
    });
  }

  async function pickFoyer(uid) {
    const { data: ms, error } = await sb.from('membres').select('foyer_id, role, foyers(nom)').eq('user_id', uid);
    if (error) throw error;
    const want = store.get('bredele-foyer');
    const found = (ms || []).find(m => m.foyer_id === want) || (ms && ms.length === 1 ? ms[0] : null);
    if (found) { store.set('bredele-foyer', found.foyer_id); return { id: found.foyer_id, role: found.role, nom: found.foyers?.nom || 'Notre carnet' }; }
    return new Promise(res => {
      show(`<h2>${ms && ms.length ? 'Choisissez un carnet' : 'Votre carnet de famille'}</h2>
        ${(ms || []).map(m => `<button class="btn gf" data-f="${esc(m.foyer_id)}">${esc(m.foyers?.nom || 'Carnet')}</button>`).join('')}
        <form id="gnew"><label class="fld">${ms && ms.length ? 'Ou créer un nouveau carnet' : 'Créez le carnet de votre famille'}<input name="n" required maxlength="60" placeholder="Les Bredele de la famille Martin"></label><button class="btn main" type="submit">Créer le carnet</button></form>
        <form id="ginv"><label class="fld">Ou rejoindre un carnet : collez le lien d'invitation<input name="c" required placeholder="https://…?invite=…"></label><button class="btn" type="submit">Rejoindre</button></form>`);
      box.querySelectorAll('.gf').forEach(b => b.onclick = () => { const m = ms.find(x => x.foyer_id === b.dataset.f); store.set('bredele-foyer', m.foyer_id); res({ id: m.foyer_id, role: m.role, nom: m.foyers?.nom }); });
      $('#gnew').addEventListener('submit', async e => {
        e.preventDefault(); const nom = new FormData(e.target).get('n').trim(); if (!nom) return;
        const { data: f, error } = await sb.rpc('creer_foyer', { nom_foyer: nom });
        if (error) { alertGate(esc(err(error))); return; }
        store.set('bredele-foyer', f); res({ id: f, role: 'proprio', nom });
      });
      $('#ginv').addEventListener('submit', async e => {
        e.preventDefault(); let c = new FormData(e.target).get('c').trim();
        try { c = new URL(c).searchParams.get('invite') || c; } catch (x) {}
        const { data: f, error } = await sb.rpc('rejoindre_foyer', { code_invit: c });
        if (error) { alertGate(`Lien refusé : ${esc(err(error))}.`); return; }
        store.set('bredele-foyer', f); started = false; location.reload();
      });
    });
  }

  function accountBar(foyer, prenom) {
    const bar = $('#account');
    bar.innerHTML = `<span><strong>${esc(foyer.nom)}</strong> · ${esc(prenom)}</span>
      <button type="button" class="lnk" id="ainv">Inviter</button>
      <button type="button" class="lnk" id="aswitch">Changer de carnet</button>
      <button type="button" class="lnk" id="aout">Se déconnecter</button>`;
    bar.hidden = false;
    $('#aout').onclick = async () => { await sb.auth.signOut(); store.set('bredele-foyer', null); location.reload(); };
    $('#aswitch').onclick = () => { store.set('bredele-foyer', null); location.reload(); };
    $('#ainv').onclick = async () => {
      const { data: code, error } = await sb.rpc('creer_invitation', { f: foyer.id });
      if (error) { alert('Pas pu créer le lien : ' + err(error)); return; }
      const link = location.origin + location.pathname + '?invite=' + encodeURIComponent(code);
      show(`<h2>Inviter quelqu'un</h2><p>Envoyez ce lien à la personne : elle se connecte avec son e-mail et rejoint « ${esc(foyer.nom)} ». Il marche 30 jours.</p>
        <input class="glink" readonly value="${esc(link)}"><div class="acts"><button class="btn main" id="gcopy">Copier le lien</button><button class="btn" id="gclose">Fermer</button></div>`);
      $('#gcopy').onclick = async () => { try { await navigator.clipboard.writeText(link); $('#gcopy').textContent = 'Copié !'; } catch (x) { $('.glink').select(); } };
      $('#gclose').onclick = hide;
    };
  }

  // ---------- Briques pour l'appli ----------
  async function makeCtx(uid, prenom, foyer) {
    const F = foyer.id;
    const cache = new Map();           // path -> data
    const listeners = new Set();       // {col|doc, path, cb}
    const parent = p => p.slice(0, p.lastIndexOf('/'));
    const alive = d => d && !d.__supprime;

    // chargement initial
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from('docs').select('path, data').eq('foyer_id', F).range(from, from + 999);
      if (error) throw error;
      data.forEach(r => cache.set(r.path, r.data));
      if (data.length < 1000) break;
    }
    const colSnap = path => ({ docs: [...cache].filter(([p, d]) => parent(p) === path && alive(d)).map(([p, d]) => ({ id: p.slice(path.length + 1), data: () => d })) });
    const docSnap = path => { const d = cache.get(path); return { exists: alive(d), data: () => (alive(d) ? d : undefined) }; };
    const notify = path => listeners.forEach(l => {
      if (l.kind === 'col' && parent(path) === l.path) l.cb(colSnap(l.path));
      if (l.kind === 'doc' && path === l.path) l.cb(docSnap(l.path));
    });

    // temps réel : les cases cochées par la famille apparaissent toutes seules
    sb.channel('docs-' + F)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'foyer_id=eq.' + F }, pl => {
        const row = pl.new && pl.new.path ? pl.new : null;
        if (!row) return;
        const before = JSON.stringify(cache.get(row.path));
        if (before === JSON.stringify(row.data)) return;
        cache.set(row.path, row.data); notify(row.path);
      }).subscribe();

    const queue = {};
    const write = (path, data) => {
      cache.set(path, data);
      return queue[path] = (queue[path] || Promise.resolve()).then(async () => {
        const { error } = await sb.from('docs').upsert({ foyer_id: F, path, data }, { onConflict: 'foyer_id,path' });
        if (error) throw error;
      });
    };
    const db = {
      collection: path => ({
        onSnapshot(cb, onErr) { const l = { kind: 'col', path, cb }; listeners.add(l); setTimeout(() => { try { cb(colSnap(path)); } catch (e) { onErr && onErr(e); } }, 0); return () => listeners.delete(l); }
      }),
      doc: path => ({
        set: data => write(path, data),
        delete: () => write(path, { __supprime: true }),
        onSnapshot(cb) { const l = { kind: 'doc', path, cb }; listeners.add(l); setTimeout(() => cb(docSnap(path)), 0); return () => listeners.delete(l); }
      })
    };

    const names = {};
    const user = {
      id: async () => uid,
      canEdit: async () => foyer.role === 'proprio',
      profiles: async ids => {
        const miss = ids.filter(i => !(i in names));
        if (miss.length) { const { data } = await sb.from('profils').select('user_id, prenom').in('user_id', miss); (data || []).forEach(p => names[p.user_id] = p.prenom); }
        return Object.fromEntries(ids.map(i => [i, { name: names[i] || 'quelqu\'un' }]));
      }
    };
    names[uid] = prenom;

    const assets = {
      upload: async blob => {
        const ext = (blob.type || '').includes('png') ? 'png' : (blob.type || '').includes('webp') ? 'webp' : 'jpg';
        const rid = (crypto.randomUUID && crypto.randomUUID()) || (Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
        const path = `${F}/${rid}.${ext}`;
        const { error } = await sb.storage.from('photos').upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
        if (error) throw error;
        return { id: path };
      },
      delete: async id => { await sb.storage.from('photos').remove([id]); }
    };
    return { db, user, assets };
  }

  // Photos privées : adresses signées, demandées par paquets et gardées en mémoire
  const PIX = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  const urls = new Map(); const pending = new Set(); let timer = null;
  window.blobUrl = id => {
    if (!id) return PIX;
    const u = urls.get(id); if (u) return u;
    pending.add(id); clearTimeout(timer);
    timer = setTimeout(async () => {
      const ids = [...pending]; pending.clear();
      const { data } = await sb.storage.from('photos').createSignedUrls(ids, 60 * 60 * 12);
      (data || []).forEach(d => d.signedUrl && urls.set(d.path, d.signedUrl));
      window.dispatchEvent(new Event('blobs'));
    }, 30);
    return PIX;
  };

  sb.auth.getSession().then(({ data }) => { if (data.session) start(data.session); else login(); });
  sb.auth.onAuthStateChange((ev, session) => { if (ev === 'SIGNED_OUT') return; if (session && !started) start(session); });
})();
