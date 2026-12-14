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
  const qs = new URLSearchParams(location.search);
  if (qs.get('invite')) { store.set('bredele-invite', qs.get('invite')); qs.delete('invite'); history.replaceState(null, '', location.pathname + (qs.toString() ? '?' + qs : '') + location.hash); }

  const err = e => (e && (e.message || e.error_description)) || 'erreur inconnue';
  let started = false;

  async function start(session) {
    if (started || !session) return; started = true;
    const uid = session.user.id;
    try {
      // 1. Prénom
      let { data: prof } = await sb.from('profils').select('prenom').eq('user_id', uid).maybeSingle();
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

  function login(msg = '') {
    show(`<h2>Bienvenue dans le carnet des Bredele</h2>
      <p>Entrez votre adresse e-mail : vous recevrez un lien pour vous connecter, sans mot de passe.</p>
      ${store.get('bredele-invite') ? '<p class="gok">Vous avez été invité dans un carnet de famille : connectez-vous pour le rejoindre.</p>' : ''}
      <form id="glog"><label class="fld">Adresse e-mail<input type="email" name="email" required autocomplete="email" placeholder="prenom@exemple.fr"></label>
      <button class="btn main" type="submit">Recevoir le lien</button></form>${msg}`);
    $('#glog').addEventListener('submit', async e => {
      e.preventDefault();
      const email = new FormData(e.target).get('email').trim();
      const b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Envoi…';
      const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
      if (error) { b.disabled = false; b.textContent = 'Recevoir le lien'; alertGate(`Pas pu envoyer le lien : ${esc(err(error))}.`); return; }
      show(`<h2>Regardez vos e-mails</h2><p>Un lien de connexion vient de partir vers <strong>${esc(email)}</strong>. Ouvrez-le sur cet appareil.</p><p class="meta">Rien reçu ? Regardez dans les indésirables, ou <a href="#" id="gback">recommencez</a>.</p>`);
      $('#gback').onclick = ev => { ev.preventDefault(); login(); };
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
  sb.auth.onAuthStateChange((ev, session) => { if (session && !started) start(session); });
})();
