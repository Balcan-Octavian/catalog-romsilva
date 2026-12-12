// Pagina de start: ghidul cumpărătorului (carduri-specimen care se întorc)
// și sliderul de creștere (volumul minim, cu numărul de partizi în timp real).
(function () {
  const { fmt, esc, Store, UI, tipLabel, tipCod } = App;

  // ---------- Desene botanice (linie fină) ----------
  const RASINOASE = ['molid', 'brad', 'pin', 'larice', 'duglas', 'tisa'];
  function art(specie) {
    const s = (specie || '').toLowerCase();
    if (RASINOASE.some((r) => s.includes(r))) {
      // rășinos: ramură cu ace
      let ace = '';
      for (let i = 0; i < 9; i++) {
        const y = 110 - i * 11;
        ace += '<path d="M55 ' + y + 'l-' + (22 - i) + ' -10M55 ' + y + 'l' + (22 - i) + ' -10"/>';
      }
      return '<svg viewBox="0 0 110 130" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true"><g class="sway-h"><path d="M55 125V12"/>' + ace + '</g><circle cx="78" cy="30" r="5" stroke="#B5532E"/></svg>';
    }
    if (!specie) {
      // specie necunoscută: contur de frunză punctat
      return '<svg viewBox="0 0 110 130" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-dasharray="4 4" aria-hidden="true"><g class="sway-h"><path d="M55 120C85 95 88 50 55 10C22 50 25 95 55 120z"/><path d="M55 120V22"/></g><text x="55" y="76" text-anchor="middle" font-family="Young Serif, Georgia, serif" font-size="22" fill="#B5532E" stroke="none">?</text></svg>';
    }
    // foios: frunză cu nervuri
    return '<svg viewBox="0 0 110 130" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true"><g class="sway-h">' +
      '<path d="M55 125V112"/><path d="M55 112C88 92 92 48 55 10C18 48 22 92 55 112z"/><path d="M55 112V20"/>' +
      '<path d="M55 90l18-14M55 90l-18-14M55 70l17-15M55 70l-17-15M55 50l13-13M55 50l-13-13"/></g>' +
      '<circle cx="86" cy="104" r="4" stroke="#B5532E"/></svg>';
  }

  // ---------- Card-specimen ----------
  function specimen(p, i) {
    const id = 'sp-' + i;
    const zone = (p.zone_protejate && p.zone_protejate.straturi) || [];
    const fav = Store.isFav(p.id);
    return '<article class="specimen reveal" style="animation-delay:' + (i * 60) + 'ms" data-id="' + esc(p.id) + '">' +
      '<div class="specimen-inner">' +
        // Fața: desenul și eticheta de herbar
        '<div class="specimen-face specimen-front" id="' + id + '-f">' +
          '<span class="label-tag">' + (p.specie_principala ? esc(p.specie_principala) : 'Specie necunoscută') + '</span>' +
          '<div class="specimen-art">' + art(p.specie_principala) + '</div>' +
          '<h3>' + esc(App.ocol(p.ocol)) + '</h3>' +
          '<div class="small muted">DS ' + esc(p.directie || '–') + ' · nr. ' + esc(p.cod) + '</div>' +
          '<button type="button" class="btn btn-outline flip-btn" aria-controls="' + id + '-b" aria-expanded="false">Întoarce cardul</button>' +
        '</div>' +
        // Spatele: datele partizii
        '<div class="specimen-face specimen-back" id="' + id + '-b">' +
          '<span class="label-tag">Fișă de specimen</span>' +
          '<h3>' + esc(App.ocol(p.ocol)) + '</h3>' +
          '<dl>' +
            '<dt>Volum</dt><dd>' + fmt.mc(p.volum_mc) + '</dd>' +
            '<dt>Preț</dt><dd>' + fmt.pret(p.pret_lei_mc) + '</dd>' +
            '<dt>Mod</dt><dd>' + esc(tipLabel(p.tip_vanzare)) + '</dd>' +
            '<dt>Zone</dt><dd>' + (zone.length ? esc(zone.map(App.zonaLabel).join(', ')) : 'fără zone protejate') + '</dd>' +
            '<dt>Servitute</dt><dd>' + (p.necesita_servitute ? 'necesară' : 'nu') + '</dd>' +
          '</dl>' +
          '<div class="actions">' +
            '<a class="btn" href="partida.html?id=' + encodeURIComponent(p.id) + '">Detalii</a>' +
            '<button type="button" class="btn btn-outline" data-fav aria-pressed="' + fav + '">' + App.icon('star', { fill: fav }) + ' ' + (fav ? 'Salvată' : 'Salvează') + '</button>' +
            '<button type="button" class="btn btn-ghost flip-btn" aria-controls="' + id + '-f" aria-expanded="true">Înapoi</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  // ---------- Ghidul: alegi modul și volumul, apar partizile ----------
  const resultsEl = document.getElementById('guide-results');
  let items = [];
  let req = 0;

  function guideFilters() {
    const tip = document.querySelector('input[name=g-tip]:checked').value;
    const [vmin, vmax] = document.querySelector('input[name=g-vol]:checked').value.split('-');
    const f = {};
    if (tip) f.tip_vanzare = tip;
    if (vmin) f.volum_min = vmin;
    if (vmax) f.volum_max = vmax;
    return f;
  }

  async function loadGuide() {
    const id = ++req;
    const f = guideFilters();
    UI.loading(resultsEl, 'Căutăm specimenele potrivite…');
    try {
      const res = await API.partizi(Object.assign({ limita: 4 }, f));
      if (id !== req) return;
      items = res.date;
      if (!items.length) {
        UI.empty(resultsEl, 'Nicio partidă pentru această combinație', 'Încearcă alt volum sau alt mod de vânzare.');
        return;
      }
      resultsEl.innerHTML = '<div class="specimens">' + items.map(specimen).join('') + '</div>' +
        '<p style="margin-top:16px"><a class="btn btn-outline" href="catalog.html' + API.qs(f) + '">Vezi toate cele ' + fmt.num(res.pagina.total) + ' partizi în catalog →</a></p>';
    } catch (err) {
      if (id !== req) return;
      UI.error(resultsEl, err, loadGuide);
    }
  }
  document.querySelectorAll('input[name=g-tip], input[name=g-vol]').forEach((r) => r.addEventListener('change', loadGuide));

  // Întoarcerea cardului: click, atingere sau tastatură (butonul e focusabil)
  resultsEl.addEventListener('click', (e) => {
    const card = e.target.closest('.specimen');
    if (!card) return;
    if (e.target.closest('.flip-btn')) {
      const flipped = card.classList.toggle('flipped');
      card.querySelectorAll('.specimen-front .flip-btn').forEach((b) => b.setAttribute('aria-expanded', flipped));
      card.querySelectorAll('.specimen-back .flip-btn').forEach((b) => b.setAttribute('aria-expanded', !flipped));
      // mutăm focusul pe butonul de pe fața vizibilă
      const target = card.querySelector(flipped ? '.specimen-back .flip-btn' : '.specimen-front .flip-btn');
      setTimeout(() => target.focus({ preventScroll: true }), 50);
      // fața ascunsă nu trebuie să fie accesibilă din tastatură
      card.querySelector('.specimen-front').inert = flipped;
      card.querySelector('.specimen-back').inert = !flipped;
      return;
    }
    const favBtn = e.target.closest('[data-fav]');
    if (favBtn) {
      const p = items.find((x) => x.id === card.dataset.id);
      const on = Store.toggleFav(p);
      favBtn.innerHTML = App.icon('star', { fill: on }) + ' ' + (on ? 'Salvată' : 'Salvează');
      favBtn.setAttribute('aria-pressed', on);
    }
  });
  // la început, spatele cardurilor nu e accesibil din tastatură
  new MutationObserver(() => resultsEl.querySelectorAll('.specimen:not(.flipped) .specimen-back').forEach((b) => { b.inert = true; }))
    .observe(resultsEl, { childList: true });

  // ---------- Sliderul de creștere ----------
  const slider = document.getElementById('growth');
  const out = document.getElementById('growth-out');
  const count = document.getElementById('growth-count');
  const link = document.getElementById('growth-link');
  const plant = document.getElementById('growth-plant');

  // Planta: tulpina crește cu volumul, frunzele apar una câte una
  const LEAVES = [];
  for (let i = 0; i < 9; i++) {
    const y = 180 - i * 18, side = i % 2 ? 1 : -1;
    LEAVES.push('<g class="lf" data-i="' + i + '"><path d="M60 ' + y + 'C' + (60 + side * 30) + ' ' + (y - 4) + ' ' + (60 + side * 34) + ' ' + (y - 22) + ' ' + (60 + side * 30) + ' ' + (y - 26) + 'C' + (60 + side * 16) + ' ' + (y - 24) + ' ' + (60 + side * 4) + ' ' + (y - 14) + ' 60 ' + y + 'z"/></g>');
  }
  plant.innerHTML = '<svg viewBox="0 0 120 200" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">' +
    '<path d="M30 198H90" stroke="#B5532E"/><g class="stem"><path d="M60 198V20"/>' + LEAVES.join('') + '</g></svg>';

  function drawPlant(v) {
    const p = v / 900;
    plant.querySelector('.stem').style.transform = 'scaleY(' + (0.15 + p * 0.85) + ')';
    plant.querySelectorAll('.lf').forEach((l) => {
      const on = +l.dataset.i < Math.round(p * 9);
      l.style.opacity = on ? 1 : 0;
      l.style.transform = on ? 'scale(1)' : 'scale(.4)';
    });
  }

  let t;
  function onSlide() {
    const v = +slider.value;
    out.textContent = fmt.num(v) + ' m³';
    slider.setAttribute('aria-valuetext', 'cel puțin ' + v + ' metri cubi');
    link.href = 'catalog.html' + (v ? '?volum_min=' + v : '');
    drawPlant(v);
    clearTimeout(t);
    t = setTimeout(async () => {
      count.textContent = 'Se numără partizile…';
      try {
        const res = await API.partizi({ volum_min: v || undefined, limita: 1 });
        if (+slider.value !== v) return;
        count.innerHTML = '<b>' + fmt.num(res.pagina.total) + '</b> partizi au cel puțin ' + fmt.num(v) + ' m³.';
      } catch (err) {
        count.textContent = 'Nu am putut număra partizile: ' + err.message;
      }
    }, 250);
  }
  slider.addEventListener('input', onSlide);

  loadGuide();
  onSlide();
})();
