// Funcții comune tuturor paginilor: formatare, favorite, comparație,
// navigație, stări de încărcare / gol / eroare.
(function () {
  // ---------- Formatare ----------
  const nf0 = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 1 });

  const fmt = {
    num: (v) => (v === null || v === undefined || isNaN(v) ? '–' : nf0.format(v)),
    num1: (v) => (v === null || v === undefined || isNaN(v) ? '–' : nf1.format(v)),
    mc: (v) => (v === null || v === undefined ? '–' : nf0.format(v) + ' m³'),
    pret: (v) => (v === null || v === undefined ? '–' : nf0.format(v) + ' lei/m³'),
    lei: (v) => (v === null || v === undefined || isNaN(v) ? '–' : nf0.format(v) + ' lei'),
    pct: (v) => (v === null || v === undefined || isNaN(v) ? '–' : nf1.format(v) + '%'),
    km: (v) => (v === null || v === undefined ? '–' : v < 10 ? nf1.format(v) + ' km' : nf0.format(v) + ' km'),
  };

  // Escapare HTML (datele vin din API, nu le inserăm niciodată „crude")
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // „Ocolul Silvic Sinaia" -> „OS Sinaia" (mai scurt pe telefon)
  function ocol(s) { return s ? String(s).replace(/^Ocolul Silvic\s+/i, 'OS ') : 'Ocol necunoscut'; }

  // Etichete pentru coduri
  const TIP_VANZARE = { pe_picior: 'Pe picior', fasonat: 'Fasonat' };
  const ZONE = {
    natura2000: 'Natura 2000',
    'arii-protejate': 'Arie protejată',
    'zonare-parcuri': 'Zonare parc',
    'zone-conservare': 'Zonă de conservare',
    unesco: 'UNESCO',
    'paduri-virgine': 'Păduri virgine',
  };
  const NIVEL = {
    interzis: { text: 'Tăiere interzisă în zonă', cls: 'bad' },
    conditionat: { text: 'Tăiere condiționată', cls: 'warn' },
    fara_restrictii_de_zona: { text: 'Fără restricții de zonă', cls: 'good' },
    permis: { text: 'Permis', cls: 'good' },
  };

  // tip_vanzare poate veni ca string (în GeoJSON) sau ca { cod, eticheta } (în listă)
  function tipCod(t) { return t && typeof t === 'object' ? t.cod : t; }
  function tipLabel(t) {
    if (!t) return 'Mod de vânzare necunoscut';
    if (typeof t === 'object') return t.eticheta || TIP_VANZARE[t.cod] || t.cod;
    return TIP_VANZARE[t] || t;
  }
  function zonaLabel(z) { return ZONE[z] || z; }

  // Normalizează numele de direcții ca să potrivim surse diferite
  // („DS Alba", „Direcția Silvică Alba", „ALBA" -> „alba")
  function cheie(s) {
    return String(s || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/directia silvica|^ds\s+|\bds\b/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  // Coordonate valide = în interiorul României (cu o mică margine).
  // Unele partizi au coordonate greșite: le păstrăm în listă, dar nu pe hartă.
  function coordValide(p) {
    if (!p || p.length < 2) return false;
    const [lon, lat] = p;
    return lon > 20 && lon < 30.2 && lat > 43.5 && lat < 48.4;
  }

  // Distanța în km între două puncte [lon, lat] (formula haversine)
  function distantaKm(a, b) {
    if (!a || !b) return null;
    const R = 6371, rad = Math.PI / 180;
    const dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }

  // ---------- Stocare locală (favorite + comparație) ----------
  function readLS(key, def) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v === null ? def : v; } catch (e) { return def; }
  }
  function writeLS(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* plin / blocat */ }
    document.dispatchEvent(new CustomEvent('store-change'));
  }

  // Din orice formă a partizii (listă, GeoJSON, fișă) păstrăm un rezumat,
  // ca pagina de favorite să poată afișa ceva și fără rețea.
  function rezumat(p) {
    return {
      id: p.id,
      cod: p.cod,
      directie: p.directie,
      ocol: p.ocol,
      judet: p.judet,
      volum_mc: p.volum_mc,
      pret_lei_mc: p.pret_lei_mc,
      tip_vanzare: tipCod(p.tip_vanzare),
      specie_principala: p.specie_principala,
      punct: p.punct || null,
      zone: Array.isArray(p.zone_protejate) ? p.zone_protejate : (p.zone_protejate && p.zone_protejate.straturi) || [],
      necesita_servitute: p.necesita_servitute,
    };
  }

  const Store = {
    favorite() { return readLS('rs_favorite', []); },
    isFav(id) { return this.favorite().some((f) => f.id === id); },
    toggleFav(p) {
      let favs = this.favorite();
      if (favs.some((f) => f.id === p.id)) {
        favs = favs.filter((f) => f.id !== p.id);
        toast('Scoasă de la favorite');
      } else {
        favs.unshift(Object.assign(rezumat(p), { adaugat: new Date().toISOString(), nota: '' }));
        toast('Salvată la favorite', 'ok');
      }
      writeLS('rs_favorite', favs);
      return this.isFav(p.id);
    },
    setNota(id, nota) {
      const favs = this.favorite();
      const f = favs.find((x) => x.id === id);
      if (f) { f.nota = nota; writeLS('rs_favorite', favs); }
    },
    removeFav(id) { writeLS('rs_favorite', this.favorite().filter((f) => f.id !== id)); },

    comparatie() { return readLS('rs_comparatie', []); },
    inCompare(id) { return this.comparatie().includes(id); },
    toggleCompare(p) {
      let c = this.comparatie();
      if (c.includes(p.id)) {
        c = c.filter((x) => x !== p.id);
      } else {
        if (c.length >= CONFIG.MAX_COMPARE) {
          toast('Poți compara maxim ' + CONFIG.MAX_COMPARE + ' partizi. Scoate una mai întâi.');
          return false;
        }
        c.push(p.id);
        // O partidă comparată e automat și la favorite (ca să o regăsim)
        if (!this.isFav(p.id)) {
          const favs = this.favorite();
          favs.unshift(Object.assign(rezumat(p), { adaugat: new Date().toISOString(), nota: '' }));
          writeLS('rs_favorite', favs);
        }
        toast('Adăugată la comparație (' + c.length + '/' + CONFIG.MAX_COMPARE + ')', 'ok');
      }
      writeLS('rs_comparatie', c);
      return c.includes(p.id);
    },
    setCompare(ids) { writeLS('rs_comparatie', ids.slice(0, CONFIG.MAX_COMPARE)); },
  };

  // ---------- Notificare scurtă (toast) ----------
  let toastTimer;
  // tip: 'ok' = bifă verde care se desenează singură
  function toast(msg, tip) {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.innerHTML = (tip === 'ok'
      ? '<svg class="toast-check" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7 12.5l3.2 3.2L17 9"/></svg>'
      : '') + '<span>' + esc(msg) + '</span>';
    // repornim animația de intrare chiar dacă toast-ul e deja deschis
    el.classList.remove('show'); void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  // ---------- Stări: încărcare / gol / eroare ----------
  const UI = {
    // Schelet de carduri cât se încarcă lista (mai liniștit decât un spinner)
    skeleton(el, n) {
      el.innerHTML = '<div aria-busy="true" aria-label="Se încarcă">' +
        Array.from({ length: n || 5 }, () => '<div class="skel-card"><div class="skeleton" style="width:60%;height:16px"></div>' +
          '<div class="skeleton" style="width:40%;height:12px;margin-top:8px"></div><div class="skeleton" style="width:80%;height:20px;margin-top:14px"></div></div>').join('') + '</div>';
    },
    loading(el, text) {
      el.innerHTML = '<div class="state"><div class="spinner" aria-hidden="true"></div><p>' + esc(text || 'Se încarcă…') + '</p></div>';
    },
    empty(el, title, hint, actionHtml) {
      el.innerHTML = '<div class="state"><div class="state-icon" aria-hidden="true">' + icon('tree') + '</div><h3>' + esc(title) + '</h3>' +
        (hint ? '<p>' + esc(hint) + '</p>' : '') + (actionHtml || '') + '</div>';
    },
    error(el, err, onRetry) {
      el.innerHTML = '<div class="state state-error" role="alert"><div class="state-icon" aria-hidden="true">!</div>' +
        '<h3>Nu am putut încărca datele</h3><p>' + esc(err && err.message ? err.message : err) + '</p>' +
        (onRetry ? '<button class="btn" type="button">Încearcă din nou</button>' : '') + '</div>';
      if (onRetry) el.querySelector('button').addEventListener('click', onRetry);
    },
  };


  // ---------- Iconițe SVG (în loc de emoji) ----------
  // Desene simple, cu linie, care iau culoarea textului (currentColor).
  const ICON_PATHS = {
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    chart: '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>',
    star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>',
    leaf: '<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19l8-8"/>',
    pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    scale: '<path d="M12 4v16"/><path d="M7 20h10"/><path d="M5 7h14"/><path d="M5 7l-3 6a3 3 0 0 0 6 0z"/><path d="M19 7l-3 6a3 3 0 0 0 6 0z"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
    list: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
    map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14"/><path d="M15 6v14"/>',
    nav: '<path d="M3 11l18-8-8 18-2-8z"/>',
    doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
    download: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
    tree: '<path d="M12 2l6 8h-3l4 6H5l4-6H6z"/><path d="M12 16v6"/>',
    heart: '<path d="M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z"/>',
  };
  function icon(name, opts) {
    const fill = opts && opts.fill ? 'currentColor' : 'none';
    return '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="' + fill + '" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON_PATHS[name] + '</svg>';
  }

  // ---------- Animații: pornite / oprite ----------
  // Un singur buton în meniu oprește toate efectele continue (frunze, ploaie, copaci la cursor).
  // Se ține minte în localStorage; „reduce motion" din sistem le oprește oricum.
  const Motion = {
    off() { return localStorage.getItem('rs_motion') === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches; },
    set(off) {
      localStorage.setItem('rs_motion', off ? 'off' : 'on');
      document.documentElement.classList.toggle('no-motion', off);
      document.dispatchEvent(new CustomEvent('motion-change'));
      renderNav();
    },
  };
  if (localStorage.getItem('rs_motion') === 'off') document.documentElement.classList.add('no-motion');

  // ---------- Navigație ----------
  const PAGES = [
    { href: 'index.html', label: 'Acasă', icon: 'home' },
    { href: 'catalog.html', label: 'Caută', icon: 'search' },
    { href: 'directii.html', label: 'Pe direcții', icon: 'chart' },
    { href: 'favorite.html', label: 'Favorite', icon: 'star', badge: true },
    { href: 'defrisari.html', label: 'Pădurea', icon: 'leaf' },
  ];

  function renderNav() {
    const here = (location.pathname.split('/').pop() || 'index.html');
    const nav = document.getElementById('nav');
    if (!nav) return;
    const nFav = Store.favorite().length;
    nav.innerHTML =
      '<a class="brand" href="index.html"><span class="brand-logo" aria-hidden="true">' + icon('tree') + '</span><span>Lemn de vânzare</span></a>' +
      '<div class="nav-links">' +
      PAGES.map((p) => {
        const active = here === p.href || (here === 'partida.html' && p.href === 'catalog.html');
        return '<a href="' + p.href + '"' + (active ? ' class="active" aria-current="page"' : '') + '>' +
          '<span class="nav-icon" aria-hidden="true">' + icon(p.icon) + '</span><span class="nav-label">' + p.label + '</span>' +
          (p.badge && nFav ? '<span class="badge">' + nFav + '</span>' : '') + '</a>';
      }).join('') +
      '</div>' +
      '<div class="nav-right"><button type="button" class="motion-btn" id="motion-btn" aria-pressed="' + Motion.off() + '" title="' + (Motion.off() ? 'Pornește animațiile' : 'Oprește animațiile') + '">' +
        (Motion.off() ? '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>' : '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>') +
        '<span class="motion-label">' + (Motion.off() ? 'Pornește animațiile' : 'Oprește animațiile') + '</span></button></div>';
    document.getElementById('motion-btn').addEventListener('click', () => Motion.set(!Motion.off()));
  }
  document.addEventListener('store-change', renderNav);
  // Sincronizare între taburi deschise simultan
  window.addEventListener('storage', () => document.dispatchEvent(new CustomEvent('store-change')));
  document.addEventListener('DOMContentLoaded', renderNav);

  // ---------- Comparație cu media ----------
  // Întoarce diferența procentuală a prețului față de o medie (ex. media direcției)
  function difPret(pret, medie) {
    if (!pret || !medie) return null;
    return ((pret - medie) / medie) * 100;
  }
  function difBadge(dif, fata) {
    if (dif === null || dif === undefined) return '';
    const r = Math.round(dif);
    if (Math.abs(r) < 3) return '<span class="chip chip-neutral" title="Preț apropiat de media ' + esc(fata) + '">≈ media ' + esc(fata) + '</span>';
    const cls = r < 0 ? 'chip-good' : 'chip-bad';
    return '<span class="chip ' + cls + '" title="Față de prețul mediu ponderat al ' + esc(fata) + '">' +
      (r < 0 ? '▼ ' : '▲ ') + Math.abs(r) + '% vs media ' + esc(fata) + '</span>';
  }

  // Mediile de preț pe direcție și pe specie (încărcate o singură dată)
  let mediiPromise = null;
  function medii() {
    if (!mediiPromise) {
      mediiPromise = Promise.all([API.statistici('directie'), API.statistici('specie')])
        .then(([d, s]) => {
          const pe = (rows) => {
            const m = {};
            rows.date.forEach((r) => { if (r.cod) m[r.cod] = r.pret_mediu_lei_mc; });
            return m;
          };
          return { directie: pe(d), specie: pe(s) };
        })
        .catch(() => ({ directie: {}, specie: {} })); // fără medii nu stricăm restul paginii
    }
    return mediiPromise;
  }

  // Link de navigație (Google Maps) către un punct
  function linkNavigatie(punct) {
    if (!punct) return null;
    return 'https://www.google.com/maps/dir/?api=1&destination=' + punct[1] + ',' + punct[0];
  }

  // ---------- Numere care „cresc" de la 0 (number pop-in) ----------
  // Caută primul număr din text (format românesc: 27.269 sau 6,3) și îl animă până la valoarea finală.
  function countUp(root) {
    if (Motion.off()) return;
    (root || document).querySelectorAll('.kpi .v, .stat .v, .insight .v').forEach((el) => {
      if (el.dataset.counted) return;
      const txt = el.textContent;
      const m = txt.match(/\d[\d.]*(,\d+)?/);
      if (!m) return;
      el.dataset.counted = '1';
      const dec = m[1] ? m[1].length - 1 : 0;
      const target = parseFloat(m[0].replace(/\./g, '').replace(',', '.'));
      const nf = new Intl.NumberFormat('ro-RO', { minimumFractionDigits: dec, maximumFractionDigits: dec });
      const before = txt.slice(0, m.index), after = txt.slice(m.index + m[0].length);
      const t0 = performance.now(), dur = 900;
      el.classList.add('pop-in');
      (function step(t) {
        const k = Math.min(1, (t - t0) / dur);
        const e = 1 - Math.pow(1 - k, 3); // easeOutCubic
        el.textContent = before + nf.format(target * e) + after;
        if (k < 1) requestAnimationFrame(step); else el.textContent = txt;
      })(t0);
    });
  }

  window.App = { Motion, countUp, icon, ocol, fmt, esc, tipCod, tipLabel, zonaLabel, ZONE, NIVEL, TIP_VANZARE, cheie, coordValide, distantaKm, Store, UI, toast, difPret, difBadge, medii, linkNavigatie, rezumat };
})();
