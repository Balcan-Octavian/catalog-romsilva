// Pagina de căutare: filtre + listă + hartă, sincronizate.
//
// Fluxul:
//   1. Citim filtrele din URL (ca un link cu filtre să poată fi trimis altcuiva).
//   2. La orice schimbare de filtru: actualizăm URL-ul, cerem lista (/partizi)
//      și punctele pentru hartă (/partizi/geo) cu ACELEAȘI filtre.
//   3. Harta grupează punctele (clustering MapLibre), lista e paginată cu cursor.
//   4. Hover pe un rând din listă evidențiază punctul pe hartă; click pe un punct
//      evidențiază rândul din listă.
(function () {
  const { fmt, esc, Store, UI, tipCod, tipLabel, zonaLabel, coordValide, distantaKm, difPret, difBadge } = App;

  // Filtrele trimise la API (numele sunt exact cele din documentația API-ului)
  const FILTRE = ['cauta', 'directie', 'ocol', 'specie', 'tip_vanzare', 'in_zona', 'volum_min', 'volum_max', 'pret_min', 'pret_max', 'servitute'];
  const ETICHETE = {
    cauta: 'Căutare', directie: 'DS', ocol: 'Ocol', specie: 'Specie', tip_vanzare: 'Mod', in_zona: 'Zonă',
    volum_min: 'Volum ≥', volum_max: 'Volum ≤', pret_min: 'Preț ≥', pret_max: 'Preț ≤', servitute: 'Servitute',
  };

  const state = {
    filtre: {},        // filtrele active
    sort: '',
    doarHarta: false,  // lista arată doar ce e în zona vizibilă a hărții
    cursor: null,      // cursorul pentru „Încarcă mai multe"
    items: [],         // partizile afișate în listă
    total: 0,
    geoCount: null,    // câte partizi au coordonate valide (sunt pe hartă)
    totalFaraBbox: null, // totalul cu filtrele curente, fără limitarea la zona hărții
    eu: null,          // poziția utilizatorului [lon, lat], dacă a permis
    medii: { directie: {}, specie: {} },
    reqId: 0,          // ignorăm răspunsurile vechi dacă filtrele s-au schimbat între timp
  };

  const $ = (id) => document.getElementById(id);
  const listEl = $('list');

  // ---------- URL <-> filtre ----------
  function readUrl() {
    const p = new URLSearchParams(location.search);
    FILTRE.forEach((k) => { if (p.get(k)) state.filtre[k] = p.get(k); });
    state.sort = p.get('sort') || '';
    state.doarHarta = p.get('zona') === '1';
    return p;
  }
  function writeUrl() {
    const p = new URLSearchParams();
    FILTRE.forEach((k) => { if (state.filtre[k]) p.set(k, state.filtre[k]); });
    if (state.sort) p.set('sort', state.sort);
    if (state.doarHarta) p.set('zona', '1');
    const s = p.toString();
    history.replaceState(null, '', location.pathname + (s ? '?' + s : ''));
  }

  // ---------- Formular <-> filtre ----------
  function syncClear() {
    const b = document.querySelector('.clear-btn');
    if (b) b.hidden = !$('f-cauta').value;
  }
  function fillForm() {
    ['cauta', 'directie', 'ocol', 'specie', 'in_zona', 'volum_min', 'volum_max', 'pret_min', 'pret_max'].forEach((k) => {
      $('f-' + k).value = state.filtre[k] || '';
    });
    $('f-servitute').checked = state.filtre.servitute === 'false';
    syncClear();
    markSelects();
    document.querySelectorAll('#f-tip_vanzare button').forEach((b) => b.classList.toggle('on', b.dataset.v === (state.filtre.tip_vanzare || '')));
    $('f-sort').value = state.sort;
    $('f-bbox').checked = state.doarHarta;
  }
  // Selecturile cu o valoare aleasă devin colorate
  function markSelects() {
    document.querySelectorAll('.filters select').forEach((s) => s.classList.toggle('has-value', !!s.value));
  }
  // Interval greșit (min > max): câmpurile tremură scurt și primești un mesaj
  function checkRange(a, b) {
    const x = parseFloat($(a).value), y = parseFloat($(b).value);
    const bad = !isNaN(x) && !isNaN(y) && x > y;
    [a, b].forEach((id) => {
      $(id).classList.toggle('invalid', bad);
      $(id).setAttribute('aria-invalid', bad);
      if (bad) { $(id).classList.remove('shake'); void $(id).offsetWidth; $(id).classList.add('shake'); }
    });
    return bad;
  }

  function readForm() {
    markSelects();
    const f = {};
    ['cauta', 'directie', 'ocol', 'specie', 'in_zona', 'volum_min', 'volum_max', 'pret_min', 'pret_max'].forEach((k) => {
      const v = $('f-' + k).value.trim();
      if (v) f[k] = v;
    });
    if ($('f-servitute').checked) f.servitute = 'false';
    const on = document.querySelector('#f-tip_vanzare button.on');
    if (on && on.dataset.v) f.tip_vanzare = on.dataset.v;
    state.filtre = f;
    state.sort = $('f-sort').value;
  }

  // Chip-uri pentru filtrele active (cu × ca să le scoți rapid)
  function renderActive() {
    const box = $('active-filters');
    const keys = Object.keys(state.filtre);
    const n = keys.filter((k) => k !== 'cauta').length;
    $('filters-count').hidden = !n;
    $('filters-count').textContent = n;
    box.innerHTML = keys.map((k) => {
      let v = state.filtre[k];
      if (k === 'tip_vanzare') v = tipLabel(v);
      if (k === 'in_zona') v = v === 'niciuna' ? 'în afara zonelor protejate' : v === 'oricare' ? 'orice zonă protejată' : zonaLabel(v);
      if (k === 'servitute') v = 'fără';
      if (k.startsWith('pret')) v += ' lei/m³';
      if (k.startsWith('volum')) v += ' m³';
      return '<button type="button" class="chip" data-k="' + k + '" aria-label="Scoate filtrul ' + esc(ETICHETE[k]) + '">' +
        esc(ETICHETE[k]) + ': ' + esc(v) + ' ✕</button>';
    }).join('') + (keys.length > 1 ? '<button type="button" class="chip chip-neutral" data-k="*">Șterge tot</button>' : '');
  }
  $('active-filters').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-k]');
    if (!b) return;
    if (b.dataset.k === '*') state.filtre = {};
    else delete state.filtre[b.dataset.k];
    fillForm();
    refresh();
  });

  // ---------- Filtre: valori posibile (din /partizi/fatete) ----------
  async function loadFatete() {
    try {
      const f = await API.fatete();
      const opt = (arr, sel) => arr.map((o) => '<option value="' + esc(o.cod) + '">' + esc(o.eticheta || o.cod) + ' (' + fmt.num(o.n) + ')</option>').join('');
      $('f-directie').insertAdjacentHTML('beforeend', opt([...f.directie].sort((a, b) => (a.eticheta || a.cod).localeCompare(b.eticheta || b.cod, 'ro'))));
      $('f-specie').insertAdjacentHTML('beforeend', opt(f.specie));
      $('ocoale').innerHTML = f.ocol.map((o) => '<option value="' + esc(o.cod) + '">').join('');
      if (f.pret_max) $('f-pret_max').placeholder = 'max ' + fmt.num(f.pret_max);
      if (f.volum_max) $('f-volum_max').placeholder = 'max ' + fmt.num(f.volum_max);
      fillForm(); // re-selectăm valorile din URL acum că opțiunile există
    } catch (e) {
      // Fără fațete filtrele text/număr tot funcționează
      console.warn('fatete', e);
    }
  }

  // ---------- Lista ----------
  // Evidențiază (cu galben) textul căutat în numele ocolului sau în numărul SUMAL
  const fold = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function mark(text, term) {
    text = String(text || '');
    if (!term) return esc(text);
    const i = fold(text).indexOf(fold(term));
    if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + '<mark class="hit">' + esc(text.slice(i, i + term.length)) + '</mark>' + esc(text.slice(i + term.length));
  }

  function lotHtml(p) {
    const tip = tipCod(p.tip_vanzare);
    const zone = (p.zone_protejate && p.zone_protejate.straturi) || [];
    const fav = Store.isFav(p.id), cmp = Store.inCompare(p.id);
    const dist = state.eu && coordValide(p.punct) ? distantaKm(state.eu, p.punct) : null;
    const medie = state.medii.directie[p.directie];
    const valoare = p.volum_mc && p.pret_lei_mc ? p.volum_mc * p.pret_lei_mc : null;
    return '<article class="lot" data-id="' + esc(p.id) + '" tabindex="0">' +
      '<div>' +
        '<div class="lot-title"><a href="partida.html?id=' + encodeURIComponent(p.id) + '">' + mark(App.ocol(p.ocol), state.filtre.ocol ? App.ocol(state.filtre.ocol) : state.filtre.cauta) + ' · ' + mark(p.cod, state.filtre.cauta) + '</a></div>' +
        '<div class="lot-sub">DS ' + esc(p.directie || '–') + (p.judet ? ' · jud. ' + esc(p.judet) : '') + (dist !== null ? ' · la ' + fmt.km(dist) : '') + '</div>' +
      '</div>' +
      '<div class="lot-actions">' +
        (coordValide(p.punct) ? '<button type="button" class="icon-btn" data-act="map" title="Arată pe hartă" aria-label="Arată pe hartă">' + App.icon('pin') + '</button>' : '') +
        '<button type="button" class="icon-btn' + (cmp ? ' on' : '') + '" data-act="cmp" title="Compară" aria-label="Adaugă la comparație" aria-pressed="' + cmp + '">' + App.icon('scale') + '</button>' +
        '<button type="button" class="icon-btn' + (fav ? ' on' : '') + '" data-act="fav" title="Favorită" aria-label="Salvează la favorite" aria-pressed="' + fav + '">' + App.icon('star', { fill: fav }) + '</button>' +
      '</div>' +
      '<div class="lot-nums">' +
        '<span><b>' + fmt.mc(p.volum_mc) + '</b></span>' +
        '<span><b>' + fmt.pret(p.pret_lei_mc) + '</b></span>' +
        (valoare ? '<span class="muted">≈ ' + fmt.lei(valoare) + '</span>' : '') +
      '</div>' +
      '<div class="lot-tags">' +
        '<span class="chip ' + (tip === 'fasonat' ? 'chip-wood' : '') + '">' + esc(tipLabel(p.tip_vanzare)) + '</span>' +
        (p.specie_principala ? '<span class="chip">' + esc(p.specie_principala) + '</span>' : '<span class="chip chip-unknown">specie necunoscută</span>') +
        difBadge(difPret(p.pret_lei_mc, medie), 'DS') +
        (zone.length ? '<span class="chip chip-warn" title="' + esc(zone.map(zonaLabel).join(', ')) + '">' + esc(zone.map(zonaLabel).join(', ')) + '</span>' : '') +
        (p.necesita_servitute ? '<span class="chip chip-neutral">necesită servitute</span>' : '') +
        (!coordValide(p.punct) ? '<span class="chip chip-neutral" title="Coordonatele lipsesc sau sunt în afara României">fără locație pe hartă</span>' : '') +
      '</div>' +
    '</article>';
  }

  function renderList(append) {
    if (!state.items.length) {
      UI.empty(listEl, 'Nicio partidă nu corespunde filtrelor', 'Încearcă să lărgești intervalul de preț sau volum, ori să scoți un filtru.',
        '<button class="btn" type="button" id="empty-reset">Resetează filtrele</button>');
      const b = $('empty-reset');
      if (b) b.addEventListener('click', () => { state.filtre = {}; state.doarHarta = false; fillForm(); refresh(); });
      return;
    }
    // La o căutare nouă, cardurile apar pe rând (reveal); la „încarcă mai multe" nu
    const html = state.items.map((p, i) => append ? lotHtml(p) : lotHtml(p).replace('<article class="lot"', '<article class="lot reveal-item" style="--i:' + Math.min(i, 10) + '"')).join('') +
      (state.cursor ? '<button type="button" class="btn btn-outline load-more" id="more-btn">Încarcă mai multe (' + fmt.num(state.total - state.items.length) + ' rămase)</button>' : '');
    listEl.innerHTML = html;
    if (!append) listEl.scrollTop = 0;
  }

  // Click-uri în listă (delegare de evenimente)
  listEl.addEventListener('click', (e) => {
    const more = e.target.closest('#more-btn');
    if (more) { loadMore(more); return; }
    const card = e.target.closest('.lot');
    if (!card) return;
    const p = state.items.find((x) => x.id === card.dataset.id);
    const act = e.target.closest('[data-act]');
    if (act) {
      e.preventDefault();
      if (act.dataset.act === 'fav') Store.toggleFav(p);
      if (act.dataset.act === 'cmp') Store.toggleCompare(p);
      if (act.dataset.act === 'map') { showOnMap(p); }
      return;
    }
    if (e.target.closest('a')) return; // link-ul din titlu
    location.href = 'partida.html?id=' + encodeURIComponent(p.id);
  });
  listEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList.contains('lot')) location.href = 'partida.html?id=' + encodeURIComponent(e.target.dataset.id);
  });
  // Hover pe listă -> evidențiere pe hartă
  listEl.addEventListener('mouseover', (e) => {
    const card = e.target.closest('.lot');
    if (!card) return;
    const p = state.items.find((x) => x.id === card.dataset.id);
    highlight(p && coordValide(p.punct) ? p.punct : null);
  });
  listEl.addEventListener('mouseleave', () => highlight(null));

  // Când se schimbă favoritele (și din alt tab), redesenăm butoanele
  document.addEventListener('store-change', () => {
    listEl.querySelectorAll('.lot').forEach((card) => {
      const id = card.dataset.id;
      const fav = Store.isFav(id), cmp = Store.inCompare(id);
      const fb = card.querySelector('[data-act=fav]'), cb = card.querySelector('[data-act=cmp]');
      if (fb) { fb.classList.toggle('on', fav); fb.innerHTML = App.icon('star', { fill: fav }); fb.setAttribute('aria-pressed', fav); }
      if (cb) { cb.classList.toggle('on', cmp); cb.setAttribute('aria-pressed', cmp); }
    });
    updateFavLayer();
  });

  function listParams() {
    const p = Object.assign({}, state.filtre, { limita: CONFIG.PAGE_SIZE });
    if (state.sort) p.sort = state.sort;
    if (state.doarHarta && map) {
      const b = map.getBounds();
      p.bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((x) => x.toFixed(4)).join(',');
    }
    return p;
  }

  async function loadList() {
    const id = ++state.reqId;
    UI.skeleton(listEl, 5);
    $('results-count').textContent = 'Se încarcă…';
    try {
      const res = await API.partizi(listParams());
      if (id !== state.reqId) return; // între timp s-au schimbat filtrele
      state.items = res.date;
      state.cursor = res.pagina.urmator;
      state.total = res.pagina.total;
      if (!state.doarHarta) state.totalFaraBbox = res.pagina.total;
      renderCount();
      renderNoGeo();
      renderList(false);
    } catch (err) {
      if (id !== state.reqId) return;
      $('results-count').textContent = 'Eroare';
      UI.error(listEl, err, loadList);
    }
  }

  async function loadMore(btn) {
    btn.disabled = true;
    btn.textContent = 'Se încarcă…';
    try {
      const res = await API.partizi(Object.assign(listParams(), { cursor: state.cursor }));
      state.items = state.items.concat(res.date);
      state.cursor = res.pagina.urmator;
      const top = listEl.scrollTop;
      renderList(true);
      listEl.scrollTop = top;
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Nu s-a putut încărca. Încearcă din nou';
    }
  }

  // Câte partizi din rezultate nu apar pe hartă (coordonate lipsă sau greșite)
  function renderNoGeo() {
    const note = $('no-geo-note');
    const fara = !state.doarHarta && state.totalFaraBbox !== null && state.geoCount !== null ? state.totalFaraBbox - state.geoCount : 0;
    note.hidden = fara <= 0;
    note.textContent = fara > 0 ? fmt.num(fara) + ' partizi au coordonate lipsă sau greșite: apar doar în listă, nu pe hartă.' : '';
  }

  function renderCount() {
    $('results-count').innerHTML = '<strong>' + fmt.num(state.total) + '</strong> partizi' + (state.doarHarta ? ' în zona hărții' : '');
  }

  // ---------- Harta ----------
  let map = null, popup = null, mapReady = false, pendingGeo = null;

  function initMap() {
    if (!window.maplibregl) {
      $('map-overlay').innerHTML = '<b>Harta nu s-a putut încărca.</b> Lista funcționează în continuare.';
      return;
    }
    map = new maplibregl.Map({
      container: 'map',
      style: CONFIG.MAP_STYLE,
      center: CONFIG.MAP_CENTER,
      zoom: CONFIG.MAP_ZOOM,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    const geo = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false });
    map.addControl(geo, 'top-right');
    geo.on('geolocate', (e) => { const pt = [e.coords.longitude, e.coords.latitude]; setEu(pt); drawRaza(pt); renderNear(); });

    map.on('load', () => {
      // Sursa cu toate punctele filtrate, grupate în clustere
      map.addSource('partizi', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        cluster: true,
        clusterMaxZoom: 11,
        clusterRadius: 48,
        clusterProperties: { volum: ['+', ['coalesce', ['get', 'volum_mc'], 0]] },
      });
      map.addLayer({
        id: 'clusters', type: 'circle', source: 'partizi', filter: ['has', 'point_count'],
        paint: {
          'circle-color': ['step', ['get', 'point_count'], '#7fbf8e', 50, '#3f9a5c', 300, '#245e3b', 1500, '#12321f'],
          'circle-radius': ['step', ['get', 'point_count'], 15, 50, 20, 300, 26, 1500, 32],
          'circle-stroke-width': 3, 'circle-stroke-color': 'rgba(255,255,255,.8)',
        },
      });
      map.addLayer({
        id: 'cluster-count', type: 'symbol', source: 'partizi', filter: ['has', 'point_count'],
        layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12, 'text-font': ['Noto Sans Bold'] },
        paint: { 'text-color': '#fff' },
      });
      map.addLayer({
        id: 'puncte', type: 'circle', source: 'partizi', filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': ['case', ['==', ['get', 'tip_vanzare'], 'fasonat'], '#a0662d', '#2f7a4b'],
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 5, 12, 8],
          'circle-stroke-width': 2, 'circle-stroke-color': '#fff',
        },
      });
      // Strat separat pentru favorite (inel galben)
      map.addSource('fav', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'fav', type: 'circle', source: 'fav', paint: { 'circle-radius': 9, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 3, 'circle-stroke-color': '#f0b429' } });
      // Punctul evidențiat (hover din listă / selecție)
      map.addSource('sel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'sel', type: 'circle', source: 'sel', paint: { 'circle-radius': 14, 'circle-color': 'rgba(240,180,41,.35)', 'circle-stroke-width': 3, 'circle-stroke-color': '#12321f' } });
      // Cercul „în jurul tău"
      map.addSource('raza', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'raza-f', type: 'fill', source: 'raza', paint: { 'fill-color': '#1a73e8', 'fill-opacity': 0.06 } }, 'clusters');
      map.addLayer({ id: 'raza-l', type: 'line', source: 'raza', paint: { 'line-color': '#1a73e8', 'line-width': 2, 'line-dasharray': [2, 2] } }, 'clusters');
      // Poziția utilizatorului
      map.addSource('eu', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'eu', type: 'circle', source: 'eu', paint: { 'circle-radius': 7, 'circle-color': '#1a73e8', 'circle-stroke-width': 3, 'circle-stroke-color': '#fff' } });

      // Click pe cluster -> zoom
      map.on('click', 'clusters', async (e) => {
        const f = e.features[0];
        const zoom = await map.getSource('partizi').getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({ center: f.geometry.coordinates, zoom });
      });
      // Click pe punct -> popup + evidențiere în listă
      map.on('click', 'puncte', (e) => openPopup(e.features[0].properties, e.features[0].geometry.coordinates));
      ['clusters', 'puncte'].forEach((l) => {
        map.on('mouseenter', l, () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', l, () => { map.getCanvas().style.cursor = ''; });
      });
      // Lista „doar zona vizibilă" se reîncarcă la mutarea hărții
      map.on('moveend', debounce(() => { if (state.doarHarta) loadList(); }, 350));

      mapReady = true;
      if (pendingGeo) { setGeo(pendingGeo); pendingGeo = null; }
      updateFavLayer();
      if (state.eu) { setEu(state.eu); drawRaza(state.eu); }
    });
    map.on('error', (e) => console.warn('map', e && e.error));
  }

  function openPopup(p, coords) {
    if (!map) return;
    if (popup) popup.remove();
    const fav = Store.isFav(p.id);
    const html = '<div class="popup-title">' + esc(App.ocol(p.ocol)) + ' · ' + esc(p.cod) + '</div>' +
      '<div class="small muted">DS ' + esc(p.directie || '–') + '</div>' +
      '<div>' + fmt.mc(p.volum_mc) + ' · <b>' + fmt.pret(p.pret_lei_mc) + '</b></div>' +
      '<div class="small">' + esc(tipLabel(p.tip_vanzare)) + ' · ' + (p.specie_principala ? esc(p.specie_principala) : '<i>specie necunoscută</i>') + '</div>' +
      '<div class="popup-actions"><a class="btn btn-sm" href="partida.html?id=' + encodeURIComponent(p.id) + '">Detalii</a>' +
      '<button type="button" class="btn btn-sm btn-outline" id="pop-fav">' + (fav ? 'Salvată' : 'Salvează') + '</button></div>';
    popup = new maplibregl.Popup({ offset: 12, maxWidth: '280px' }).setLngLat(coords).setHTML(html).addTo(map);
    const btn = popup.getElement().querySelector('#pop-fav');
    btn.addEventListener('click', () => {
      // GeoJSON aduce zone_protejate ca text JSON în proprietăți -> îl refacem
      const obj = Object.assign({}, p, { punct: coords, zone_protejate: parseArr(p.zone_protejate) });
      const now = Store.toggleFav(obj);
      btn.textContent = now ? 'Salvată' : 'Salvează';
    });
    // Evidențiere în listă
    listEl.querySelectorAll('.lot.hl').forEach((x) => x.classList.remove('hl'));
    const card = listEl.querySelector('.lot[data-id="' + CSS.escape(p.id) + '"]');
    if (card) { card.classList.add('hl'); card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    highlight(coords);
  }

  function parseArr(v) {
    if (Array.isArray(v)) return v;
    try { return JSON.parse(v) || []; } catch (e) { return []; }
  }

  function highlight(coords) {
    if (!mapReady) return;
    map.getSource('sel').setData({ type: 'FeatureCollection', features: coords ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: coords }, properties: {} }] : [] });
  }

  function showOnMap(p) {
    if (!map || !coordValide(p.punct)) return;
    setView('map');
    map.resize();
    map.flyTo({ center: p.punct, zoom: Math.max(map.getZoom(), 12) });
    map.once('moveend', () => openPopup(Object.assign({}, p, { tip_vanzare: tipCod(p.tip_vanzare) }), p.punct));
  }

  function updateFavLayer() {
    if (!mapReady) return;
    const feats = Store.favorite().filter((f) => coordValide(f.punct)).map((f) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: f.punct }, properties: { id: f.id } }));
    map.getSource('fav').setData({ type: 'FeatureCollection', features: feats });
  }

  // Transformă orice geometrie (Point / MultiPolygon) într-un punct
  function toPoint(g) {
    if (!g) return null;
    if (g.type === 'Point') return g.coordinates;
    if (g.type === 'MultiPolygon' || g.type === 'Polygon') {
      const ring = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates[0][0];
      let x = 0, y = 0;
      ring.forEach((c) => { x += c[0]; y += c[1]; });
      return [x / ring.length, y / ring.length];
    }
    return null;
  }

  function setGeo(fc) {
    if (!mapReady) { pendingGeo = fc; return; }
    map.getSource('partizi').setData(fc);
  }

  async function loadGeo() {
    const id = state.reqId;
    $('map-loading').classList.add('show');
    try {
      const fc = await API.geo(state.filtre);
      if (id !== state.reqId) return;
      // Păstrăm doar punctele cu coordonate valide
      const features = [];
      fc.features.forEach((f) => {
        const pt = toPoint(f.geometry);
        if (coordValide(pt)) features.push({ type: 'Feature', id: f.id, geometry: { type: 'Point', coordinates: pt }, properties: f.properties });
      });
      state.geoCount = features.length;
      state.geoFeatures = features;
      renderNear();
      // Cu filtre active și puține rezultate, centrăm harta pe ele
      if (mapReady && !state.doarHarta && !state.eu && Object.keys(state.filtre).length && features.length && features.length < 3000) {
        const b = new maplibregl.LngLatBounds(features[0].geometry.coordinates, features[0].geometry.coordinates);
        features.forEach((f) => b.extend(f.geometry.coordinates));
        map.fitBounds(b, { padding: 50, maxZoom: 11, duration: 600 });
      }
      setGeo({ type: 'FeatureCollection', features });
      $('map-count').innerHTML = '<b>' + fmt.num(features.length) + '</b> partizi pe hartă';
      renderNoGeo();
    } catch (err) {
      if ($('map-count')) $('map-count').textContent = 'Harta nu a putut încărca punctele: ' + err.message;
    } finally {
      $('map-loading').classList.remove('show');
    }
  }

  // ---------- Poziția utilizatorului („lângă mine") ----------
  function setEu(pt) {
    state.eu = pt;
    if (mapReady) map.getSource('eu').setData({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: pt }, properties: {} }] });
    if (state.items.length) renderList(true); // afișăm distanțele
  }
  const RAZA_KM = 30;
  // Cere locația și arată partizile din jur. `auto` = cerut la deschiderea paginii.
  // Dacă browserul nu dă locația, spunem de ce și oferim varianta manuală (alegi direcția silvică / județul).
  function langaMine(auto) {
    const banner = $('near-banner');
    banner.hidden = false;
    if (!navigator.geolocation || !window.isSecureContext) {
      nearFallback('Browserul tău nu poate da locația.');
      return;
    }
    banner.innerHTML = '<span><span class="dot-live"></span> Caut poziția ta ca să-ți arăt ce partizi sunt în jur…</span>';
    const ok = (pos) => {
      localStorage.setItem('rs_loc', 'ok');
      const pt = [pos.coords.longitude, pos.coords.latitude];
      setEu(pt);
      drawRaza(pt);
      // Mutăm harta pe zona din jur și filtrăm lista pe ce se vede
      state.doarHarta = true;
      $('f-bbox').checked = true;
      writeUrl();
      if (map) map.flyTo({ center: pt, zoom: 9.3 }); else loadList();
      renderNear();
    };
    const fail = (err) => {
      if (err && err.code === 1) {
        // Refuzat: nu mai întrebăm singuri la fiecare vizită, dar butonul rămâne
        if (auto) localStorage.setItem('rs_loc', 'refuz');
        nearFallback('Browserul a blocat locația pentru acest site. Apasă pe iconița din stânga adresei (lacăt / setări site), alege Locație → Permite, apoi „Încearcă din nou”.');
      } else if (err && err.code === 3) {
        nearFallback('Locația a durat prea mult. Mai încearcă o dată sau alege zona manual.');
      } else {
        nearFallback('Nu am putut afla poziția. Verifică dacă localizarea e pornită în setările sistemului pentru browser (Windows: Setări → Confidențialitate → Locație; Mac: Setări sistem → Confidențialitate → Servicii de localizare).');
      }
    };
    // Întâi poziția rapidă (Wi-Fi/rețea, merge și pe laptop), apoi o a doua încercare mai răbdătoare
    navigator.geolocation.getCurrentPosition(ok, (err) => {
      if (err.code === 1) return fail(err);
      navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: true, timeout: 20000, maximumAge: 600000 });
    }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 });
  }

  // Varianta fără GPS: mesaj clar + „Încearcă din nou” + alegerea manuală a zonei
  let fatetePromise = null;
  function nearFallback(msg) {
    const banner = $('near-banner');
    banner.hidden = false;
    const opts = [...$('f-directie').options].filter((o) => o.value).map((o) => '<option value="' + esc(o.value) + '">' + esc(o.textContent) + '</option>').join('');
    banner.innerHTML = '<span>' + esc(msg) + '</span>' +
      '<span class="near-actions"><button type="button" class="btn btn-sm btn-outline" id="near-retry">Încearcă din nou</button>' +
      (opts ? '<label class="sr-only" for="near-zona">Alege zona</label><select id="near-zona"><option value="">sau alege zona (direcția silvică)…</option>' + opts + '</select>' : '') +
      '</span>';
    $('near-retry').addEventListener('click', () => langaMine(false));
    // Lista de zone vine din API; dacă încă nu a sosit, refacem bannerul când sosește
    if (!opts && fatetePromise) fatetePromise.then(() => { if ($('near-retry') && $('f-directie').options.length > 1) nearFallback(msg); });
    const z = $('near-zona');
    if (z) z.addEventListener('change', () => {
      if (!z.value) return;
      $('f-directie').value = z.value;
      readForm(); refresh();
      banner.hidden = true;
    });
  }

  // Câte partizi (cu filtrele curente) sunt la mai puțin de RAZA_KM de utilizator
  function renderNear() {
    const banner = $('near-banner');
    if (!state.eu || !state.geoFeatures) return;
    const aproape = state.geoFeatures.filter((f) => distantaKm(state.eu, f.geometry.coordinates) <= RAZA_KM);
    const vol = aproape.reduce((a, f) => a + (f.properties.volum_mc || 0), 0);
    banner.hidden = false;
    banner.innerHTML = '<span><span class="dot-live"></span> <b>' + fmt.num(aproape.length) + '</b> partizi (' + fmt.mc(vol) + ') la mai puțin de ' + RAZA_KM + ' km de tine</span>' +
      '<button type="button" class="btn btn-sm btn-outline" id="near-all">Toată țara</button>';
    $('near-all').addEventListener('click', () => {
      state.doarHarta = false; $('f-bbox').checked = false; writeUrl();
      if (map) map.flyTo({ center: CONFIG.MAP_CENTER, zoom: CONFIG.MAP_ZOOM });
      loadList();
    });
  }

  // Cercul de RAZA_KM în jurul utilizatorului
  function drawRaza(pt) {
    if (!mapReady) return;
    const pts = [];
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      pts.push([pt[0] + (RAZA_KM / (111.32 * Math.cos(pt[1] * Math.PI / 180))) * Math.cos(a), pt[1] + (RAZA_KM / 110.57) * Math.sin(a)]);
    }
    map.getSource('raza').setData({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] }, properties: {} });
  }

  // ---------- Telefon: comutare Listă / Hartă ----------
  function setView(v) {
    const isMobile = matchMedia('(max-width: 760px)').matches;
    if (!isMobile) return;
    $('catalog').classList.toggle('show-map', v === 'map');
    document.querySelectorAll('.view-switch button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
    // Harta începe sub bara de căutare
    $('catalog').style.setProperty('--side-top', ($('search-form').offsetHeight + $('active-filters').offsetHeight + document.querySelector('.results-head').offsetHeight) + 'px');
    if (v === 'map' && map) setTimeout(() => map.resize(), 50);
  }
  document.querySelectorAll('.view-switch button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

  // ---------- Evenimente formular ----------
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

  function refresh() {
    state.geoCount = null; state.totalFaraBbox = null;
    writeUrl();
    renderActive();
    state.reqId++;
    loadList();
    loadGeo();
  }
  const refreshSoon = debounce(() => { readForm(); refresh(); }, 350);

  // Pe desktop filtrele se aplică instant; pe telefon la fel, dar panoul se poate închide cu „Arată rezultatele"
  $('filters').addEventListener('input', (e) => { if (e.target.matches('input[type=number], input[type=text]')) refreshSoon(); });
  // Verificăm intervalele când utilizatorul iese din câmp
  ['volum', 'pret'].forEach((k) => ['_min', '_max'].forEach((s) => $('f-' + k + s).addEventListener('change', () => {
    if (checkRange('f-' + k + '_min', 'f-' + k + '_max')) App.toast((k === 'pret' ? 'Prețul' : 'Volumul') + ' minim e mai mare decât maximul.');
  })));

  // Butonul ✕ din căutare: textul se „dizolvă", apoi câmpul se golește
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'clear-btn';
  clearBtn.setAttribute('aria-label', 'Șterge căutarea');
  clearBtn.textContent = '✕';
  $('f-cauta').after(clearBtn);

  $('f-cauta').addEventListener('input', syncClear);
  clearBtn.addEventListener('click', () => {
    const inp = $('f-cauta');
    inp.classList.add('dissolve');
    setTimeout(() => {
      inp.value = '';
      inp.classList.remove('dissolve');
      syncClear();
      inp.focus();
      inp.dispatchEvent(new Event('input'));
    }, 280);
  });
  $('filters').addEventListener('change', (e) => { if (e.target.matches('select, input[type=checkbox]')) { readForm(); refresh(); } });
  $('f-tip_vanzare').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    document.querySelectorAll('#f-tip_vanzare button').forEach((x) => x.classList.toggle('on', x === b));
    readForm(); refresh();
  });
  $('f-cauta').addEventListener('input', refreshSoon);
  $('f-sort').addEventListener('change', () => { readForm(); writeUrl(); state.reqId++; loadList(); });
  $('f-bbox').addEventListener('change', (e) => { state.doarHarta = e.target.checked; writeUrl(); loadList(); });
  $('filters-btn').addEventListener('click', () => {
    const open = $('filters').classList.toggle('open');
    $('filters-btn').setAttribute('aria-expanded', open);
  });
  $('apply-btn').addEventListener('click', () => {
    readForm(); refresh();
    $('filters').classList.remove('open');
    $('filters-btn').setAttribute('aria-expanded', 'false');
  });
  $('reset-btn').addEventListener('click', () => { state.filtre = {}; state.sort = ''; fillForm(); refresh(); });

  // ---------- Pornire ----------
  const params = readUrl();
  fillForm();
  syncClear();
  renderActive();
  // Pe desktop, panoul de filtre e deschis implicit
  if (matchMedia('(min-width: 761px) and (min-height: 860px)').matches) { $('filters').classList.add('open'); $('filters-btn').setAttribute('aria-expanded', 'true'); }
  initMap();
  fatetePromise = loadFatete();
  App.medii().then((m) => { state.medii = m; if (state.items.length) renderList(true); });
  refresh();
  // Cerem locația: la „Partizi lângă mine" de pe prima pagină, sau automat dacă nu a refuzat înainte
  // (și dacă nu a venit cu un link cu filtre anume)
  if (params.get('langa') === '1') langaMine(false);
  else if (localStorage.getItem('rs_loc') !== 'refuz' && !location.search) langaMine(true);
  else if (!location.search) nearFallback('Vrei să vezi partizile din jurul tău? Permite locația sau alege zona.');
})();
