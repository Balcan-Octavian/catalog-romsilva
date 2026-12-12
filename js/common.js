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
        toast('Salvată la favorite ★');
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
        toast('Adăugată la comparație (' + c.length + '/' + CONFIG.MAX_COMPARE + ')');
      }
      writeLS('rs_comparatie', c);
      return c.includes(p.id);
    },
    setCompare(ids) { writeLS('rs_comparatie', ids.slice(0, CONFIG.MAX_COMPARE)); },
  };

  // ---------- Notificare scurtă (toast) ----------
  let toastTimer;
  function toast(msg) {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  // ---------- Stări: încărcare / gol / eroare ----------
  const UI = {
    loading(el, text) {
      el.innerHTML = '<div class="state"><div class="spinner" aria-hidden="true"></div><p>' + esc(text || 'Se încarcă…') + '</p></div>';
    },
    empty(el, title, hint, actionHtml) {
      el.innerHTML = '<div class="state"><div class="state-icon" aria-hidden="true">🌲</div><h3>' + esc(title) + '</h3>' +
        (hint ? '<p>' + esc(hint) + '</p>' : '') + (actionHtml || '') + '</div>';
    },
    error(el, err, onRetry) {
      el.innerHTML = '<div class="state state-error" role="alert"><div class="state-icon" aria-hidden="true">⚠️</div>' +
        '<h3>Nu am putut încărca datele</h3><p>' + esc(err && err.message ? err.message : err) + '</p>' +
        (onRetry ? '<button class="btn" type="button">Încearcă din nou</button>' : '') + '</div>';
      if (onRetry) el.querySelector('button').addEventListener('click', onRetry);
    },
  };

  // ---------- Navigație ----------
  const PAGES = [
    { href: 'index.html', label: 'Acasă', icon: '🏠' },
    { href: 'catalog.html', label: 'Caută', icon: '🔎' },
    { href: 'directii.html', label: 'Pe direcții', icon: '📊' },
    { href: 'favorite.html', label: 'Favorite', icon: '★', badge: true },
    { href: 'defrisari.html', label: 'Pădurea', icon: '💚' },
  ];

  function renderNav() {
    const here = (location.pathname.split('/').pop() || 'index.html');
    const nav = document.getElementById('nav');
    if (!nav) return;
    const nFav = Store.favorite().length;
    nav.innerHTML =
      '<a class="brand" href="index.html"><span class="brand-logo" aria-hidden="true">🪵</span><span>Lemn de vânzare</span></a>' +
      '<div class="nav-links">' +
      PAGES.map((p) => {
        const active = here === p.href || (here === 'partida.html' && p.href === 'catalog.html');
        return '<a href="' + p.href + '"' + (active ? ' class="active" aria-current="page"' : '') + '>' +
          '<span class="nav-icon" aria-hidden="true">' + p.icon + '</span><span class="nav-label">' + p.label + '</span>' +
          (p.badge && nFav ? '<span class="badge">' + nFav + '</span>' : '') + '</a>';
      }).join('') +
      '</div>';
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

  window.App = { ocol, fmt, esc, tipCod, tipLabel, zonaLabel, ZONE, NIVEL, TIP_VANZARE, cheie, coordValide, distantaKm, Store, UI, toast, difPret, difBadge, medii, linkNavigatie, rezumat };
})();
