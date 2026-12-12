// Fișa unei partizi: toate informațiile din GET /partizi/{id}
(function () {
  const { fmt, esc, Store, UI, tipCod, tipLabel, zonaLabel, NIVEL, coordValide, distantaKm, difPret, difBadge, linkNavigatie } = App;
  const content = document.getElementById('content');
  const id = new URLSearchParams(location.search).get('id');

  // „Înapoi" păstrează filtrele, dacă am venit din catalog
  if (document.referrer && document.referrer.includes('catalog.html')) {
    document.getElementById('back').href = document.referrer;
  }

  if (!id) {
    UI.empty(content, 'Nicio partidă selectată', 'Alege o partidă din catalog.', '<a class="btn" href="catalog.html">Deschide catalogul</a>');
    return;
  }

  async function load() {
    UI.loading(content, 'Se încarcă fișa partizii…');
    try {
      const [p, medii] = await Promise.all([API.partida(id), App.medii()]);
      render(p, medii);
    } catch (err) {
      if (err.status === 404) {
        UI.empty(content, 'Partida nu există', 'Este posibil să fi fost retrasă din catalog sau linkul e greșit.', '<a class="btn" href="catalog.html">Înapoi la catalog</a>');
      } else {
        UI.error(content, err, load);
      }
    }
  }

  function render(p, medii) {
    document.title = (p.ocol || 'Partidă') + ' · ' + p.cod + ' · Lemn de vânzare';
    const tip = tipCod(p.tip_vanzare);
    const valoare = p.volum_mc && p.pret_lei_mc ? p.volum_mc * p.pret_lei_mc : null;
    const mDir = medii.directie[p.directie];
    const mSp = p.specie_principala ? medii.specie[p.specie_principala] : null;
    const r = p.restrictii || { nivel: 'fara_restrictii_de_zona', reguli: [], nota: '' };
    const niv = NIVEL[r.nivel] || NIVEL.fara_restrictii_de_zona;
    const areLoc = coordValide(p.punct);
    const fav = Store.isFav(p.id), cmp = Store.inCompare(p.id);
    const zp = p.zone_protejate || { straturi: [] };

    content.innerHTML =
      '<div class="detail-head">' +
        '<div>' +
          '<h1>' + esc(p.ocol || 'Ocol necunoscut') + ' · partida ' + esc(p.cod) + '</h1>' +
          '<div class="muted">Direcția Silvică ' + esc(p.directie || '–') + (p.judet ? ' · județul ' + esc(p.judet) : '') + ' · ' + esc((p.sursa && p.sursa.eticheta) || '') + '</div>' +
          '<div class="lot-tags" style="margin-top:8px">' +
            '<span class="chip ' + (tip === 'fasonat' ? 'chip-wood' : '') + '">' + esc(tipLabel(p.tip_vanzare)) + '</span>' +
            (p.specie_principala ? '<span class="chip">' + esc(p.specie_principala) + '</span>' : '<span class="chip chip-unknown">specie necunoscută</span>') +
            (p.necesita_servitute ? '<span class="chip chip-warn">necesită drept de servitute</span>' : p.necesita_servitute === false ? '<span class="chip chip-good">acces fără servitute</span>' : '') +
          '</div>' +
        '</div>' +
        '<div class="detail-actions">' +
          '<button class="btn ' + (fav ? '' : 'btn-outline') + '" id="fav-btn" type="button" aria-pressed="' + fav + '">' + App.icon('star', { fill: fav }) + ' ' + (fav ? 'La favorite' : 'Salvează') + '</button>' +
          '<button class="btn btn-outline" id="cmp-btn" type="button" aria-pressed="' + cmp + '">' + App.icon('scale') + ' ' + (cmp ? 'În comparație' : 'Compară') + '</button>' +
          (areLoc ? '<a class="btn btn-outline" target="_blank" rel="noopener" href="' + linkNavigatie(p.platforma && coordValide(p.platforma) ? p.platforma : p.punct) + '">' + App.icon('nav') + ' Navighează</a>' : '') +
        '</div>' +
      '</div>' +

      '<div class="stats">' +
        stat('Volum', fmt.mc(p.volum_mc)) +
        stat('Preț de pornire', fmt.pret(p.pret_lei_mc), difBadge(difPret(p.pret_lei_mc, mDir), 'DS') + (mDir ? '<div class="muted">media DS: ' + fmt.pret(mDir) + '</div>' : '')) +
        stat('Valoare estimată', fmt.lei(valoare), '<span class="muted">volum × preț de pornire</span>') +
        (mSp ? stat('Media speciei', fmt.pret(mSp), difBadge(difPret(p.pret_lei_mc, mSp), p.specie_principala.toLowerCase())) : '') +
        '<div class="stat" id="dist-stat"><div class="l">Distanța de tine</div><div class="v" id="dist-v">' +
          (areLoc ? '<button class="btn btn-sm btn-outline" id="dist-btn" type="button">' + App.icon('pin') + ' Calculează</button>' : '–') + '</div></div>' +
      '</div>' +

      '<div class="banner ' + niv.cls + '">' +
        esc(niv.text) +
        (zp.straturi.length ? ': atinge ' + esc(zp.straturi.map(zonaLabel).join(', ')) + (zp.procent ? ' (' + fmt.pct(zp.procent) + ' din contur)' : '') : '') +
        (r.nota ? '<div class="small" style="font-weight:400;margin-top:4px">' + esc(r.nota) + '</div>' : '') +
      '</div>' +

      '<div class="grid-2">' +
        '<div class="card">' +
          '<h2>Locație</h2>' +
          (areLoc ? '<div class="mini-map" id="mini-map" role="region" aria-label="Harta partizii"></div>' +
            '<p class="small muted">Punct: ' + p.punct[1].toFixed(5) + ', ' + p.punct[0].toFixed(5) +
            (p.platforma && coordValide(p.platforma) ? ' · pătratul maro = platforma primară' : '') + '</p>'
            : '<div class="state"><div class="state-icon">' + App.icon('pin') + '</div><p>Partida nu are coordonate valide în sursă. Folosește ocolul silvic și documentele pentru localizare.</p></div>') +
        '</div>' +
        '<div class="card">' +
          '<h2>Specii</h2>' + speciiHtml(p) +
        '</div>' +
      '</div>' +

      '<div class="grid-2" style="margin-top:16px">' +
        '<div class="card"><h2>Zone protejate</h2>' + zoneHtml(p) + '</div>' +
        '<div class="card"><h2>Detalii și documente</h2>' + detaliiHtml(p) + '</div>' +
      '</div>';

    document.getElementById('fav-btn').addEventListener('click', (e) => {
      const on = Store.toggleFav(p);
      e.currentTarget.innerHTML = App.icon('star', { fill: on }) + ' ' + (on ? 'La favorite' : 'Salvează');
      e.currentTarget.classList.toggle('btn-outline', !on);
    });
    document.getElementById('cmp-btn').addEventListener('click', (e) => {
      const on = Store.toggleCompare(p);
      e.currentTarget.innerHTML = App.icon('scale') + ' ' + (on ? 'În comparație' : 'Compară');
      if (on && Store.comparatie().length >= 2) App.toast('Vezi comparația în pagina Favorite');
    });
    const db = document.getElementById('dist-btn');
    if (db) db.addEventListener('click', () => {
      db.textContent = 'Se caută…';
      navigator.geolocation.getCurrentPosition((pos) => {
        const d = distantaKm([pos.coords.longitude, pos.coords.latitude], p.punct);
        document.getElementById('dist-v').textContent = fmt.km(d) + ' în linie dreaptă';
      }, () => { db.textContent = 'Acces refuzat'; }, { enableHighAccuracy: true, timeout: 10000 });
    });
    if (areLoc) miniMap(p);
    App.countUp(content);
  }

  function stat(l, v, s) {
    return '<div class="stat"><div class="l">' + l + '</div><div class="v">' + v + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>';
  }

  function speciiHtml(p) {
    if (!p.specii || !p.specii.length) {
      return '<div class="state" style="padding:20px"><div class="state-icon">?</div><h3>Specie necunoscută</h3>' +
        '<p>Pentru această partidă catalogul nu indică speciile. Ele se cunosc doar când partida poate fi legată de un act de punere în valoare (APV) 2026. ' +
        'Consultă documentele licitației.</p></div>';
    }
    const total = p.specii.reduce((a, s) => a + (s.volum_marcat_mc || 0), 0);
    return '<div class="table-wrap"><table class="data"><thead><tr><th>Specie</th><th class="n">Arbori</th><th class="n">Volum</th><th class="n">Pondere</th></tr></thead><tbody>' +
      p.specii.map((s) => {
        const pct = total ? (s.volum_marcat_mc / total) * 100 : 0;
        return '<tr><td><b>' + esc(s.specie) + '</b><div class="small muted">' + esc(s.grupa_specie === 'RASINOASE' ? 'rășinoase' : s.grupa_specie === 'FOIOASE' ? 'foioase' : '') + '</div></td>' +
          '<td class="n">' + fmt.num(s.nr_arbori) + '</td><td class="n">' + fmt.mc(s.volum_marcat_mc) + '</td>' +
          '<td class="n"><div class="meter"><div class="bar"><span style="width:' + pct.toFixed(0) + '%"></span></div><span class="meter-v">' + fmt.pct(pct) + '</span></div></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="small muted">Volum marcat în APV-ul legat. Sortimente: lemn gros = G1+G2+G3, mijlociu = M1+M2+M3.</p>' +
      '<div class="table-wrap"><table class="data"><thead><tr><th>Specie</th><th class="n">Gros</th><th class="n">Mijlociu</th><th class="n">Subțire</th><th class="n">Foc</th></tr></thead><tbody>' +
      p.specii.map((s) => '<tr><td>' + esc(s.specie) + '</td><td class="n">' + fmt.num1(s.lemn_gros_mc) + '</td><td class="n">' + fmt.num1(s.lemn_mijlociu_mc) + '</td><td class="n">' + fmt.num1(s.lemn_subtire_mc) + '</td><td class="n">' + fmt.num1(s.lemn_foc_mc) + '</td></tr>').join('') +
      '</tbody></table></div>';
  }

  function zoneHtml(p) {
    const ints = p.intersectii || [];
    if (!ints.length) return '<p>Partida nu atinge nicio zonă protejată cunoscută.</p>';
    const reguli = (p.restrictii && p.restrictii.reguli) || [];
    return ints.map((z) => {
      const rr = z.restrictie;
      const cls = rr ? (rr.nivel === 'interzis' ? 'bad' : rr.nivel === 'conditionat' ? 'warn' : 'good') : '';
      return '<div class="zone-item ' + cls + '">' +
        '<b>' + esc(z.denumire || z.cod) + '</b> <span class="muted small">' + esc(z.cod) + '</span>' +
        '<div class="small">' + esc((z.strat && z.strat.eticheta) || '') + (z.tip ? ' · ' + esc(z.tip) : '') +
          (z.procent !== null && z.procent !== undefined ? ' · ' + fmt.pct(z.procent) + ' din contur' : '') +
          (z.suprafata_ha ? ' · ' + fmt.num1(z.suprafata_ha) + ' ha' : '') +
          (z.punct_in_zona ? ' · punctul partizii e în zonă' : '') + '</div>' +
        (rr ? '<div class="small" style="margin-top:4px"><b>' + esc(NIVEL[rr.nivel] ? NIVEL[rr.nivel].text : rr.nivel) + ':</b> ' + esc(rr.text) + '</div>' : '') +
      '</div>';
    }).join('') +
    (reguli.length ? '<p class="small muted">' + reguli.length + ' reguli distincte se aplică. Textul regulilor e orientativ.</p>' : '');
  }

  function detaliiHtml(p) {
    const rows = [
      ['ID', p.id],
      ['Cod / nr. SUMAL', p.cod],
      ['Ocol silvic', p.ocol],
      ['Direcție silvică', p.directie],
      ['Județ', p.judet],
      ['Mod de vânzare', tipLabel(p.tip_vanzare)],
      ['Fel tăiere', p.fel_taiere && p.fel_taiere.eticheta],
      ['Natura produsului', p.natura_produs],
      ['Suprafață', p.suprafata_ha ? fmt.num1(p.suprafata_ha) + ' ha' : null],
      ['Contur', p.are_contur ? (p.contur_ha ? fmt.num1(p.contur_ha) + ' ha' : 'da') : null],
      ['APV 2026 legat', p.apv_2026_id],
    ];
    // Câmpurile specifice sursei (ex. borderou, proprietate)
    Object.entries(p.atribute || {}).forEach(([k, v]) => {
      if (v === null || v === '' || typeof v === 'object') return;
      rows.push([k.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()), v]);
    });
    const docs = p.documente || [];
    return '<dl class="kv">' + rows.filter((r) => r[1] !== null && r[1] !== undefined && r[1] !== '').map((r) => '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>').join('') + '</dl>' +
      '<h3 style="margin-top:16px">Documente</h3>' +
      (docs.length ? '<ul>' + docs.map((d) => /^https?:\/\//.test(d.url)
        ? '<li><a href="' + esc(d.url) + '" target="_blank" rel="noopener">' + App.icon('doc') + ' ' + esc(d.tip || 'Document') + '</a></li>'
        : '<li>' + esc(d.tip) + '</li>').join('') + '</ul>'
        : '<p class="muted">Nu există documente publice atașate.</p>');
  }

  function miniMap(p) {
    if (!window.maplibregl) { document.getElementById('mini-map').innerHTML = '<div class="state">Harta nu s-a putut încărca.</div>'; return; }
    const map = new maplibregl.Map({ container: 'mini-map', style: CONFIG.MAP_STYLE, center: p.punct, zoom: 12, attributionControl: { compact: true }, cooperativeGestures: true });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
    map.on('load', () => {
      if (p.contur) {
        map.addSource('contur', { type: 'geojson', data: { type: 'Feature', geometry: p.contur, properties: {} } });
        map.addLayer({ id: 'contur-f', type: 'fill', source: 'contur', paint: { 'fill-color': '#2f7a4b', 'fill-opacity': 0.25 } });
        map.addLayer({ id: 'contur-l', type: 'line', source: 'contur', paint: { 'line-color': '#12321f', 'line-width': 2 } });
      }
      new maplibregl.Marker({ color: tipCod(p.tip_vanzare) === 'fasonat' ? '#a0662d' : '#2f7a4b' }).setLngLat(p.punct).addTo(map);
      if (p.platforma && coordValide(p.platforma)) {
        const el = document.createElement('div');
        el.style.cssText = 'width:16px;height:16px;background:#8a5a2b;border:2px solid #fff;border-radius:3px;box-shadow:0 0 0 1px rgba(0,0,0,.3)';
        el.title = 'Platforma primară';
        new maplibregl.Marker({ element: el }).setLngLat(p.platforma).addTo(map);
        const b = new maplibregl.LngLatBounds(p.punct, p.punct).extend(p.platforma);
        map.fitBounds(b, { padding: 60, maxZoom: 14 });
      }
    });
  }

  load();
})();
