// Favorite (localStorage) + comparație 2–3 partizi
(function () {
  const { fmt, esc, Store, UI, tipLabel, zonaLabel, NIVEL, coordValide, distantaKm, difPret } = App;
  const favsEl = document.getElementById('favs');
  const cmpEl = document.getElementById('compare');
  let eu = null;           // poziția utilizatorului, pentru distanță
  const fise = {};         // fișele complete descărcate pentru comparație (id -> partida)

  // ---------- Lista de favorite ----------
  function renderFavs() {
    const favs = Store.favorite();
    const sel = Store.comparatie();
    document.getElementById('fav-title').textContent = 'Favorite (' + favs.length + ')';
    document.getElementById('csv-btn').disabled = !favs.length;
    document.getElementById('clear-btn').disabled = !favs.length;
    if (!favs.length) {
      UI.empty(favsEl, 'Nu ai salvat încă nicio partidă', 'Apasă steluța de pe o partidă din catalog ca s-o regăsești aici.', '<a class="btn" href="catalog.html">Caută partizi</a>');
      return;
    }
    favsEl.innerHTML = favs.map((f) => {
      const on = sel.includes(f.id);
      const dist = eu && coordValide(f.punct) ? distantaKm(eu, f.punct) : null;
      return '<div class="card fav-item" style="margin-bottom:10px">' +
        '<input type="checkbox" data-cmp="' + esc(f.id) + '" ' + (on ? 'checked' : '') + ' aria-label="Compară ' + esc(f.cod) + '">' +
        '<div>' +
          '<div class="lot-title"><a href="partida.html?id=' + encodeURIComponent(f.id) + '">' + esc(App.ocol(f.ocol)) + ' · ' + esc(f.cod) + '</a></div>' +
          '<div class="lot-sub">DS ' + esc(f.directie || '–') + (dist !== null ? ' · la ' + fmt.km(dist) : '') + '</div>' +
          '<div class="lot-nums" style="margin-top:4px"><b>' + fmt.mc(f.volum_mc) + '</b><b>' + fmt.pret(f.pret_lei_mc) + '</b>' +
            '<span class="chip ' + (f.tip_vanzare === 'fasonat' ? 'chip-wood' : '') + '">' + esc(tipLabel(f.tip_vanzare)) + '</span>' +
            (f.specie_principala ? '<span class="chip">' + esc(f.specie_principala) + '</span>' : '<span class="chip chip-unknown">specie necunoscută</span>') +
            (f.zone && f.zone.length ? '<span class="chip chip-warn">' + esc(f.zone.map(zonaLabel).join(', ')) + '</span>' : '') +
          '</div>' +
          '<label class="sr-only" for="nota-' + esc(f.id) + '">Notă</label>' +
          '<textarea id="nota-' + esc(f.id) + '" data-nota="' + esc(f.id) + '" rows="1" placeholder="Notă personală (ex. de văzut drumul de acces)">' + esc(f.nota || '') + '</textarea>' +
        '</div>' +
        '<button class="icon-btn on" type="button" data-del="' + esc(f.id) + '" title="Scoate de la favorite" aria-label="Scoate de la favorite">' + App.icon('star', { fill: true }) + '</button>' +
      '</div>';
    }).join('');
  }

  favsEl.addEventListener('change', (e) => {
    const id = e.target.dataset.cmp;
    if (!id) return;
    let sel = Store.comparatie();
    if (e.target.checked) {
      if (sel.length >= CONFIG.MAX_COMPARE) {
        e.target.checked = false;
        App.toast('Poți compara maxim ' + CONFIG.MAX_COMPARE + ' partizi.');
        return;
      }
      sel.push(id);
    } else {
      sel = sel.filter((x) => x !== id);
    }
    Store.setCompare(sel);
  });
  favsEl.addEventListener('input', debounce((e) => { if (e.target.dataset.nota) Store.setNota(e.target.dataset.nota, e.target.value); }, 400));
  favsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]');
    const id = b && b.dataset.del;
    if (!id) return;
    Store.removeFav(id);
    Store.setCompare(Store.comparatie().filter((x) => x !== id));
  });

  // ---------- Comparația ----------
  async function renderCompare() {
    const ids = Store.comparatie();
    const sec = document.getElementById('compare-section');
    sec.hidden = ids.length === 0;
    if (!ids.length) return;
    if (ids.length === 1) {
      cmpEl.innerHTML = '<p class="muted">Mai bifează cel puțin o partidă din lista de mai jos ca să vezi comparația.</p>';
      document.getElementById('verdict').innerHTML = '';
      return;
    }
    // Descărcăm fișele complete (specii, restricții) pentru partizile comparate
    const lipsa = ids.filter((id) => !fise[id]);
    if (lipsa.length) {
      UI.loading(cmpEl, 'Încarc fișele partizilor…');
      try {
        const res = await Promise.all(lipsa.map((id) => API.partida(id)));
        res.forEach((p) => { fise[p.id] = p; });
      } catch (err) {
        UI.error(cmpEl, err, renderCompare);
        return;
      }
    }
    const medii = await App.medii();
    const ps = Store.comparatie().map((id) => fise[id]).filter(Boolean);
    if (ps.length < 2) return;

    // Fiecare rând: etichetă, valoarea afișată, valoarea numerică și care e „mai bună"
    const nivelScor = { fara_restrictii_de_zona: 0, conditionat: 1, interzis: 2 };
    const rows = [
      { l: 'Ocol / DS', f: (p) => esc(App.ocol(p.ocol)) + '<div class="small muted">DS ' + esc(p.directie || '–') + '</div>' },
      { l: 'Volum', f: (p) => fmt.mc(p.volum_mc), v: (p) => p.volum_mc, best: 'max' },
      { l: 'Preț de pornire', f: (p) => fmt.pret(p.pret_lei_mc), v: (p) => p.pret_lei_mc, best: 'min' },
      { l: 'Față de media DS', f: (p) => { const d = difPret(p.pret_lei_mc, medii.directie[p.directie]); return d === null ? '–' : (d < 0 ? '▼ ' : '▲ ') + Math.abs(Math.round(d)) + '%'; }, v: (p) => difPret(p.pret_lei_mc, medii.directie[p.directie]), best: 'min' },
      { l: 'Valoare estimată', f: (p) => fmt.lei(p.volum_mc * p.pret_lei_mc), v: (p) => p.volum_mc * p.pret_lei_mc },
      { l: 'Mod de vânzare', f: (p) => esc(tipLabel(p.tip_vanzare)) },
      { l: 'Specie principală', f: (p) => p.specie_principala ? esc(p.specie_principala) : '<i class="muted">necunoscută</i>' },
      { l: 'Specii (volum)', f: (p) => p.specii && p.specii.length ? p.specii.slice(0, 4).map((s) => esc(s.specie) + ' ' + fmt.num(s.volum_marcat_mc)).join('<br>') : '<i class="muted">–</i>' },
      { l: 'Lemn gros', f: (p) => { const g = sum(p.specii, 'lemn_gros_mc'); return g ? fmt.mc(g) : '–'; }, v: (p) => sum(p.specii, 'lemn_gros_mc') || null, best: 'max' },
      { l: 'Restricții de zonă', f: (p) => { const n = NIVEL[(p.restrictii || {}).nivel] || NIVEL.fara_restrictii_de_zona; return '<span class="chip chip-' + n.cls + '">' + esc(n.text) + '</span>'; }, v: (p) => nivelScor[(p.restrictii || {}).nivel] ?? 0, best: 'min' },
      { l: 'Zone protejate', f: (p) => { const z = (p.zone_protejate || {}).straturi || []; return z.length ? esc(z.map(zonaLabel).join(', ')) : 'niciuna'; } },
      { l: 'Servitute', f: (p) => p.necesita_servitute ? 'necesită' : p.necesita_servitute === false ? 'nu' : '–', v: (p) => p.necesita_servitute === null ? null : p.necesita_servitute ? 1 : 0, best: 'min' },
      { l: 'Documente', f: (p) => (p.documente || []).filter((d) => /^https?:/.test(d.url)).map((d) => '<a href="' + esc(d.url) + '" target="_blank" rel="noopener">' + esc(d.tip || 'doc') + '</a>').join('<br>') || '–' },
    ];
    if (eu) rows.splice(1, 0, { l: 'Distanța de tine', f: (p) => coordValide(p.punct) ? fmt.km(distantaKm(eu, p.punct)) : '–', v: (p) => coordValide(p.punct) ? distantaKm(eu, p.punct) : null, best: 'min' });

    cmpEl.innerHTML = '<table class="compare-table"><thead><tr><th scope="col"><span class="sr-only">Criteriu</span></th>' +
      ps.map((p) => '<th scope="col"><a href="partida.html?id=' + encodeURIComponent(p.id) + '">' + esc(p.cod) + '</a> ' +
        '<button class="btn btn-ghost btn-sm" type="button" data-uncmp="' + esc(p.id) + '" aria-label="Scoate din comparație">✕</button></th>').join('') +
      '</tr></thead><tbody>' +
      rows.map((r) => {
        let bestVal = null;
        if (r.best) {
          const vals = ps.map(r.v).filter((x) => x !== null && x !== undefined && !isNaN(x));
          // marcăm „cel mai bun" doar dacă valorile diferă
          if (vals.length > 1 && new Set(vals).size > 1) bestVal = r.best === 'min' ? Math.min(...vals) : Math.max(...vals);
        }
        return '<tr><th scope="row">' + r.l + '</th>' + ps.map((p) => {
          const isBest = bestVal !== null && r.v(p) === bestVal;
          return '<td' + (isBest ? ' class="best"' : '') + '>' + r.f(p) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table>';

    renderVerdict(ps, medii);
  }

  // Un rezumat în cuvinte: ce partidă câștigă la ce
  function renderVerdict(ps, medii) {
    const lines = [];
    const by = (fn, dir) => ps.filter((p) => fn(p) !== null && fn(p) !== undefined).sort((a, b) => dir * (fn(a) - fn(b)))[0];
    const ieftin = by((p) => p.pret_lei_mc, 1);
    const mare = by((p) => p.volum_mc, -1);
    if (ieftin) lines.push('Cel mai mic preț pe m³: <b>' + esc(ieftin.cod) + '</b> (' + fmt.pret(ieftin.pret_lei_mc) + ').');
    if (mare) lines.push('Cel mai mare volum: <b>' + esc(mare.cod) + '</b> (' + fmt.mc(mare.volum_mc) + ').');
    const libere = ps.filter((p) => !p.restrictii || p.restrictii.nivel === 'fara_restrictii_de_zona');
    if (libere.length && libere.length < ps.length) lines.push('Fără restricții de zonă: <b>' + libere.map((p) => esc(p.cod)).join(', ') + '</b>.');
    if (eu) {
      const aproape = by((p) => coordValide(p.punct) ? distantaKm(eu, p.punct) : null, 1);
      if (aproape) lines.push('Cea mai apropiată: <b>' + esc(aproape.cod) + '</b> (' + fmt.km(distantaKm(eu, aproape.punct)) + ').');
    }
    document.getElementById('verdict').innerHTML = lines.length ? '<h3>Pe scurt</h3><ul>' + lines.map((l) => '<li>' + l + '</li>').join('') + '</ul>' : '';
  }

  cmpEl.addEventListener('click', (e) => {
    const id = e.target.dataset && e.target.dataset.uncmp;
    if (id) Store.setCompare(Store.comparatie().filter((x) => x !== id));
  });

  document.getElementById('dist-btn').addEventListener('click', (e) => {
    if (!navigator.geolocation) return App.toast('Browserul nu permite localizarea.');
    e.target.textContent = 'Se caută poziția…';
    navigator.geolocation.getCurrentPosition((pos) => {
      eu = [pos.coords.longitude, pos.coords.latitude];
      e.target.textContent = 'Distanța e afișată';
      renderAll();
    }, () => { e.target.textContent = 'Acces la locație refuzat'; }, { enableHighAccuracy: true, timeout: 10000 });
  });

  // ---------- Export CSV ----------
  document.getElementById('csv-btn').addEventListener('click', () => {
    const favs = Store.favorite();
    const cols = [
      ['id', (f) => f.id], ['cod_sumal', (f) => f.cod], ['directie', (f) => f.directie], ['ocol', (f) => f.ocol], ['judet', (f) => f.judet],
      ['volum_mc', (f) => f.volum_mc], ['pret_lei_mc', (f) => f.pret_lei_mc], ['valoare_estimata_lei', (f) => f.volum_mc && f.pret_lei_mc ? Math.round(f.volum_mc * f.pret_lei_mc) : ''],
      ['tip_vanzare', (f) => tipLabel(f.tip_vanzare)], ['specie', (f) => f.specie_principala || 'necunoscută'],
      ['zone_protejate', (f) => (f.zone || []).map(zonaLabel).join('; ')], ['servitute', (f) => f.necesita_servitute ? 'da' : 'nu'],
      ['lat', (f) => f.punct ? f.punct[1] : ''], ['lon', (f) => f.punct ? f.punct[0] : ''], ['nota', (f) => f.nota || ''],
      ['link', (f) => new URL('partida.html?id=' + encodeURIComponent(f.id), location.href).href],
    ];
    const cell = (v) => { const s = String(v === null || v === undefined ? '' : v); return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = '﻿' + [cols.map((c) => c[0]).join(','), ...favs.map((f) => cols.map((c) => cell(c[1](f))).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'partizi-favorite-romsilva.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  document.getElementById('clear-btn').addEventListener('click', () => {
    if (!confirm('Ștergi toate partizile salvate?')) return;
    localStorage.removeItem('rs_favorite');
    Store.setCompare([]);
  });

  function sum(arr, k) { return (arr || []).reduce((a, s) => a + (s[k] || 0), 0); }
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

  function renderAll() { renderFavs(); renderCompare(); }
  // Notele se salvează la tastare: nu redesenăm lista atunci (ar pierde focusul)
  let typing = false;
  favsEl.addEventListener('focusin', (e) => { if (e.target.tagName === 'TEXTAREA') typing = true; });
  favsEl.addEventListener('focusout', () => { typing = false; });
  document.addEventListener('store-change', () => { if (!typing) renderAll(); });
  renderAll();
})();
