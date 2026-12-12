// Privire de ansamblu pe direcții silvice:
//   GET /partizi/statistici?grupare=directie  -> nr. partizi, volum, preț mediu
//   GET /romsilva/disponibil                  -> volumul disponibil pe direcție
//   GET /partizi/geo                          -> poziția medie a partizilor fiecărei direcții (pentru hartă)
(function () {
  const { fmt, esc, UI, cheie, coordValide } = App;
  let rows = [];
  let chart = null;
  let metric = 'volum';
  let sortKey = 'volum', sortDir = -1;

  const link = (cod) => 'catalog.html?directie=' + encodeURIComponent(cod);

  async function load() {
    const tableEl = document.getElementById('table');
    UI.loading(tableEl, 'Se încarcă statisticile…');
    try {
      const [stat, disp] = await Promise.all([API.statistici('directie'), API.disponibil()]);
      // Potrivim direcțiile din cele două surse după numele normalizat
      const dispMap = {};
      disp.date.forEach((d) => { dispMap[cheie(d.directie_cheie || d.directie)] = d; });
      rows = stat.date.filter((r) => r.cod).map((r) => {
        const d = dispMap[cheie(r.cod)];
        return {
          cod: r.cod,
          nr: r.nr_partizi,
          volum: r.volum_mc || 0,
          pret: r.pret_mediu_lei_mc,
          disponibil: d ? d.volum_mc : null,
          acoperire: d && d.volum_mc ? (r.volum_mc / d.volum_mc) * 100 : null,
        };
      });
      // Direcții cu volum disponibil, dar fără partizi în catalog
      disp.date.forEach((d) => {
        if (!rows.some((r) => cheie(r.cod) === cheie(d.directie_cheie || d.directie))) {
          rows.push({ cod: d.directie, nr: 0, volum: 0, pret: null, disponibil: d.volum_mc, acoperire: 0, faraCatalog: true });
        }
      });
      renderInsights();
      App.countUp(document.getElementById('insights'));
      renderTable();
      renderChart();
      renderMap();
    } catch (err) {
      UI.error(tableEl, err, load);
      document.getElementById('insights').innerHTML = '';
    }
    loadSpecies();
  }

  function renderInsights() {
    const cu = rows.filter((r) => r.nr > 0);
    const totVol = cu.reduce((a, r) => a + r.volum, 0);
    const totDisp = rows.reduce((a, r) => a + (r.disponibil || 0), 0);
    const maxVol = [...cu].sort((a, b) => b.volum - a.volum)[0];
    const ieftin = cu.filter((r) => r.pret && r.nr >= 30).sort((a, b) => a.pret - b.pret)[0];
    const acop = rows.filter((r) => r.acoperire !== null && r.nr > 0).sort((a, b) => a.acoperire - b.acoperire);
    const fara = rows.filter((r) => r.faraCatalog).map((r) => 'DS ' + r.cod);
    const card = (t, v, s, href) => '<a class="card insight" style="text-decoration:none;color:inherit" ' + (href ? 'href="' + href + '"' : '') + '><div class="small muted">' + t + '</div><div class="v">' + v + '</div><div class="small">' + s + '</div></a>';
    document.getElementById('insights').innerHTML =
      card('Cel mai mult lemn', 'DS ' + esc(maxVol.cod), fmt.mc(maxVol.volum) + ' în ' + fmt.num(maxVol.nr) + ' partizi', link(maxVol.cod)) +
      (ieftin ? card('Cel mai mic preț mediu', 'DS ' + esc(ieftin.cod), fmt.pret(ieftin.pret) + ' (min. 30 partizi)', link(ieftin.cod)) : '') +
      card('Ajuns în catalog, la nivel național', fmt.pct(totDisp ? (totVol / totDisp) * 100 : null), fmt.mc(totVol) + ' din ' + fmt.mc(totDisp) + ' disponibili') +
      (acop.length ? card('Cea mai mică parte scoasă la vânzare', 'DS ' + esc(acop[0].cod), fmt.pct(acop[0].acoperire) + ' din disponibil' +
        (fara.length ? '<br><span class="muted">' + esc(fara.join(', ')) + ': nicio partidă în catalog</span>' : ''), link(acop[0].cod)) : '');
  }

  // ---------- Tabel sortabil ----------
  const COLS = [
    { k: 'cod', l: 'Direcție', f: (r) => '<b>DS ' + esc(r.cod) + '</b>' },
    { k: 'nr', l: 'Partizi', n: true, f: (r) => fmt.num(r.nr) },
    { k: 'volum', l: 'Volum în catalog', n: true, f: (r) => fmt.mc(r.volum) },
    { k: 'pret', l: 'Preț mediu', n: true, f: (r) => fmt.pret(r.pret) },
    { k: 'disponibil', l: 'Disponibil', n: true, f: (r) => fmt.mc(r.disponibil) },
    { k: 'acoperire', l: 'Ajuns în catalog', n: true, f: (r) => r.acoperire === null ? '–' :
      // Bara și procentul stau în coloane fixe, ca toate barele să înceapă în același loc.
      // Peste 100% (mai mult în catalog decât „disponibil"), bara e plină și colorată diferit.
      '<div class="meter' + (r.acoperire > 100 ? ' over' : '') + '"' + (r.acoperire > 100 ? ' title="Peste volumul raportat ca disponibil"' : '') + '><div class="bar"><span style="width:' + Math.min(100, r.acoperire).toFixed(0) + '%"></span></div><span class="meter-v">' + fmt.pct(r.acoperire) + '</span></div>' },
  ];

  function renderTable() {
    const sorted = [...rows].sort((a, b) => {
      const x = a[sortKey], y = b[sortKey];
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      return typeof x === 'string' ? sortDir * x.localeCompare(y, 'ro') : sortDir * (x - y);
    });
    document.getElementById('table').innerHTML = '<table class="data sortable"><thead><tr>' +
      COLS.map((c) => '<th scope="col" data-k="' + c.k + '"' + (c.n ? ' class="n"' : '') + (sortKey === c.k ? ' aria-sort="' + (sortDir > 0 ? 'ascending' : 'descending') + '"' : '') + ' tabindex="0">' + c.l + '</th>').join('') +
      '</tr></thead><tbody>' +
      sorted.map((r) => '<tr data-cod="' + esc(r.cod) + '"' + (r.nr ? ' tabindex="0"' : ' class="muted"') + '>' + COLS.map((c) => '<td' + (c.n ? ' class="n"' : '') + '>' + c.f(r) + '</td>').join('') + '</tr>').join('') +
      '</tbody></table>';
  }
  document.getElementById('table').addEventListener('click', (e) => {
    const th = e.target.closest('th[data-k]');
    if (th) {
      const k = th.dataset.k;
      if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = k === 'cod' ? 1 : -1; }
      renderTable();
      return;
    }
    const tr = e.target.closest('tr[data-cod]');
    if (tr && !tr.classList.contains('muted')) location.href = link(tr.dataset.cod);
  });
  document.getElementById('table').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') e.target.click();
  });

  // ---------- Grafic ----------
  function renderChart() {
    if (!window.Chart) { document.querySelector('.chart-box').innerHTML = '<div class="state">Graficul nu s-a putut încărca.</div>'; return; }
    const cfg = {
      volum: { label: 'Volum în catalog (m³)', v: (r) => r.volum, color: '#2f7a4b' },
      pret: { label: 'Preț mediu (lei/m³)', v: (r) => r.pret, color: '#a0662d' },
      acoperire: { label: '% din volumul disponibil', v: (r) => r.acoperire, color: '#245e3b' },
    }[metric];
    const data = rows.filter((r) => cfg.v(r) !== null && r.nr > 0).sort((a, b) => cfg.v(b) - cfg.v(a));
    if (chart) chart.destroy();
    chart = new Chart(document.getElementById('chart'), {
      type: 'bar',
      data: { labels: data.map((r) => r.cod), datasets: [{ label: cfg.label, data: data.map(cfg.v), backgroundColor: cfg.color, borderRadius: 3 }] },
      options: {
        indexAxis: 'y', responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => cfg.label + ': ' + fmt.num1(c.raw) } } },
        scales: { y: { ticks: { autoSkip: false, font: { size: 11 } } }, x: { ticks: { callback: (v) => fmt.num(v) } } },
        onClick: (e, els) => { if (els.length) location.href = link(data[els[0].index].cod); },
      },
    });
  }
  document.getElementById('chart-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    metric = b.dataset.m;
    document.querySelectorAll('#chart-tabs button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
    renderChart();
  });

  // ---------- Harta cu bule ----------
  async function renderMap() {
    const el = document.getElementById('dir-map');
    if (!window.maplibregl) { el.innerHTML = '<div class="state">Harta nu s-a putut încărca.</div>'; return; }
    const map = new maplibregl.Map({ container: el, style: CONFIG.MAP_STYLE, center: CONFIG.MAP_CENTER, zoom: 5.2, attributionControl: { compact: true }, cooperativeGestures: true });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
    let fc;
    try { fc = await API.geo({}); } catch (e) { return; }
    // Poziția medie a partizilor fiecărei direcții
    const acc = {};
    fc.features.forEach((f) => {
      const p = f.geometry && f.geometry.type === 'Point' ? f.geometry.coordinates : null;
      const d = f.properties.directie;
      if (!d || !coordValide(p)) return;
      acc[d] = acc[d] || { x: 0, y: 0, n: 0 };
      acc[d].x += p[0]; acc[d].y += p[1]; acc[d].n++;
    });
    const feats = rows.filter((r) => acc[r.cod]).map((r) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [acc[r.cod].x / acc[r.cod].n, acc[r.cod].y / acc[r.cod].n] },
      properties: { cod: r.cod, volum: r.volum, pret: r.pret || 0, nr: r.nr, acoperire: r.acoperire },
    }));
    const maxVol = Math.max(...feats.map((f) => f.properties.volum));
    const ready = () => {
      map.addSource('dir', { type: 'geojson', data: { type: 'FeatureCollection', features: feats } });
      map.addLayer({
        id: 'dir', type: 'circle', source: 'dir',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['sqrt', ['get', 'volum']], 0, 4, Math.sqrt(maxVol), 34],
          'circle-color': ['interpolate', ['linear'], ['get', 'pret'], 90, '#2f9a5a', 140, '#d9b44a', 190, '#8a4b1f'],
          'circle-opacity': 0.8, 'circle-stroke-width': 1.5, 'circle-stroke-color': '#fff',
        },
      });
      map.addLayer({ id: 'dir-l', type: 'symbol', source: 'dir', layout: { 'text-field': ['get', 'cod'], 'text-size': 10, 'text-offset': [0, 0], 'text-font': ['Noto Sans Regular'] }, paint: { 'text-color': '#12321f', 'text-halo-color': '#fff', 'text-halo-width': 1.2 } });
      const pop = new maplibregl.Popup({ closeButton: false, offset: 10 });
      map.on('mousemove', 'dir', (e) => {
        const p = e.features[0].properties;
        map.getCanvas().style.cursor = 'pointer';
        pop.setLngLat(e.lngLat).setHTML('<b>DS ' + esc(p.cod) + '</b><br>' + fmt.mc(p.volum) + ' · ' + fmt.num(p.nr) + ' partizi<br>preț mediu ' + fmt.pret(p.pret) + '<br>' + (p.acoperire !== 'null' && p.acoperire !== null ? fmt.pct(+p.acoperire) + ' din disponibil' : '')).addTo(map);
      });
      map.on('mouseleave', 'dir', () => { map.getCanvas().style.cursor = ''; pop.remove(); });
      map.on('click', 'dir', (e) => { location.href = link(e.features[0].properties.cod); });
    };
    if (map.loaded()) ready(); else map.on('load', ready);
  }

  // ---------- Specii ----------
  async function loadSpecies() {
    const el = document.getElementById('species');
    UI.loading(el);
    try {
      const s = await API.statistici('specie');
      const data = s.date.filter((r) => r.cod).slice(0, 20);
      const necunoscut = s.date.find((r) => !r.cod);
      el.innerHTML = '<table class="data"><thead><tr><th>Specie</th><th class="n">Partizi</th><th class="n">Volum</th><th class="n">Preț mediu</th></tr></thead><tbody>' +
        data.map((r) => '<tr><td><a href="catalog.html?specie=' + encodeURIComponent(r.cod) + '">' + esc(r.cod) + '</a></td><td class="n">' + fmt.num(r.nr_partizi) + '</td><td class="n">' + fmt.mc(r.volum_mc) + '</td><td class="n">' + fmt.pret(r.pret_mediu_lei_mc) + '</td></tr>').join('') +
        (necunoscut ? '<tr class="muted"><td><i>specie necunoscută</i></td><td class="n">' + fmt.num(necunoscut.nr_partizi) + '</td><td class="n">' + fmt.mc(necunoscut.volum_mc) + '</td><td class="n">' + fmt.pret(necunoscut.pret_mediu_lei_mc) + '</td></tr>' : '') +
        '</tbody></table>';
    } catch (err) {
      UI.error(el, err, loadSpecies);
    }
  }

  load();
})();
