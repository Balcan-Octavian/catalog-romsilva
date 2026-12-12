// „Grădina": o stropitoare udă fundalul, iar iarba crește pe tot ecranul
// în funcție de cât timp petreci pe site.
//
// - Timpul se adună în localStorage (rs_garden_sec), deci grădina continuă
//   de la o pagină la alta și la următoarea vizită.
// - Progresul p merge de la 0 la 1 în GROW_SECONDS secunde.
// - Fundalul paginii trece treptat de la alb-gri la verde deschis.
// - Iarba e desenată pe un <canvas> fix, în spatele conținutului (z-index -1),
//   deci cardurile albe rămân perfect lizibile.
// - Click pe stropitoare = ploaie mai puternică și un mic „boost" de creștere.
(function () {
  const GROW_SECONDS = 300;            // 5 minute până la grădina completă
  const KEY = 'rs_garden_sec';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = matchMedia('(max-width: 760px)').matches;

  let sec = parseFloat(localStorage.getItem(KEY)) || 0;
  const prog = () => Math.min(1, sec / GROW_SECONDS);

  // Pe pagina de căutare harta acoperă tot ecranul: doar adunăm timpul, nu desenăm
  const isCatalog = () => !!document.querySelector('.catalog');

  // ---------- Culoarea fundalului ----------
  // amestec între fundalul salvie (#DDE5CF) și un verde-salvie mai plin
  function bgColor(p) {
    const a = [221, 229, 207], b = [200, 214, 176];  // #DDE5CF -> #C8D6B0
    return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * p)).join(',') + ')';
  }
  function applyBg() { document.documentElement.style.setProperty('--bg', bgColor(prog())); }
  applyBg();

  // Numărăm timpul doar cât pagina e vizibilă
  setInterval(() => {
    if (document.hidden) return;
    sec += 1;
    if (sec % 5 === 0) localStorage.setItem(KEY, String(sec));
    applyBg();
    updateLabel();
  }, 1000);
  window.addEventListener('pagehide', () => localStorage.setItem(KEY, String(sec)));

  // ---------- Elemente ----------
  let canvas, ctx, can, label, W = 0, H = 0, dpr = 1;
  let blades = [];   // firele de iarbă (poziții fixe, cresc cu p)
  let drops = [];    // picăturile de ploaie
  let rainBoost = 0; // ploaie mai deasă după click

  document.addEventListener('DOMContentLoaded', () => {
    if (isCatalog()) return;

    canvas = document.createElement('canvas');
    canvas.className = 'garden-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
    ctx = canvas.getContext('2d');

    // Stropitoarea (SVG desenat de noi)
    can = document.createElement('button');
    can.type = 'button';
    can.className = 'watering-can';
    can.title = 'Udă grădina';
    can.setAttribute('aria-label', 'Udă grădina');
    can.innerHTML =
      '<svg viewBox="0 0 64 48" width="64" height="48" aria-hidden="true">' +
        '<path d="M14 18 h26 a4 4 0 0 1 4 4 v16 a6 6 0 0 1 -6 6 h-18 a6 6 0 0 1 -6 -6 z" fill="#3F5E2C"/>' +
        '<path d="M44 24 L60 12 l3 3 L46 32 z" fill="#4F6F3A"/>' +
        '<rect x="58" y="9" width="6" height="8" rx="2" transform="rotate(-37 61 13)" fill="#26291C"/>' +
        '<path d="M18 18 q9 -14 18 0" fill="none" stroke="#4F6F3A" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M14 26 q-10 2 -8 12" fill="none" stroke="#4F6F3A" stroke-width="4" stroke-linecap="round"/>' +
        '<rect x="18" y="28" width="18" height="4" rx="2" fill="#B5532E"/>' +
      '</svg>';
    document.body.appendChild(can);

    label = document.createElement('div');
    label.className = 'garden-label';
    label.setAttribute('aria-live', 'off');
    document.body.appendChild(label);
    updateLabel();

    can.addEventListener('click', () => {
      rainBoost = 1;
      sec += 10;                       // fiecare udare grăbește creșterea
      localStorage.setItem(KEY, String(sec));
      applyBg(); updateLabel();
      can.classList.remove('pour'); void can.offsetWidth; can.classList.add('pour');
    });

    resize();
    window.addEventListener('resize', resize);
    if (reduce) { draw(0); return; }   // fără animație: doar iarba statică
    requestAnimationFrame(loop);
    document.addEventListener('motion-change', () => draw(0));
  });

  function updateLabel() {
    if (!label) return;
    const p = prog();
    label.textContent = p >= 1 ? 'Grădina e completă!' : 'Grădina ta: ' + Math.round(p * 100) + '%';
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Generăm firele de iarbă o singură dată pentru dimensiunea ecranului.
    // Fiecare are un „prag" t: apare doar când progresul trece de el,
    // iar poziția lui verticală urcă pe măsură ce pragul e mai mare -> iarba
    // „urcă" de jos în sus pe tot ecranul.
    const n = Math.round((mobile ? 260 : 650) * Math.max(0.6, W / 1400));
    blades = [];
    for (let i = 0; i < n; i++) {
      const t = Math.random();
      blades.push({
        x: Math.random() * W,
        t,                                      // pragul de apariție (0..1)
        yRel: 1 - t * 0.92 + Math.random() * 0.06, // cât de sus e (1 = jos de tot)
        h: 14 + Math.random() * 26,
        lean: Math.random() * 0.6 - 0.3,
        phase: Math.random() * Math.PI * 2,
        hue: 95 + Math.random() * 35,
        light: 32 + Math.random() * 18,
      });
    }
    blades.sort((a, b) => a.yRel - b.yRel);     // desenăm de sus în jos (cele din față ultimele)
  }

  // Gura stropitorii, în coordonatele ecranului
  function spout() {
    const r = can.getBoundingClientRect();
    return { x: r.left + 4, y: r.top + r.height * 0.25 };
  }

  let lastT = 0, acc = 0, lastStatic = 0, drawnStatic = false;
  function loop(t) {
    requestAnimationFrame(loop);
    if (document.hidden) return;
    // Animațiile oprite: iarba rămâne statică, fără ploaie
    if (window.App && App.Motion.off()) { if (!drawnStatic) { draw(0); drawnStatic = true; } return; }
    drawnStatic = false;
    // Iarba crește încet; o redesenăm des doar când plouă
    if (rainBoost <= 0 && drops.length === 0) { if (t - lastStatic < 1000) return; lastStatic = t; draw(0); return; }
    // ~30 fps sunt suficiente pentru un fundal, economisim bateria
    acc += t - lastT; lastT = t;
    if (acc < 33) return;
    acc = 0;
    draw(t / 1000);
  }

  function draw(time) {
    const p = prog();
    ctx.clearRect(0, 0, W, H);

    // „Pământul" verde care urcă: un gradient de jos până unde a ajuns iarba
    const top = H * (1 - p * 0.92);
    const g = ctx.createLinearGradient(0, top - 40, 0, H);
    g.addColorStop(0, 'rgba(110,138,74,0)');
    g.addColorStop(0.25, 'rgba(110,138,74,' + (0.08 + p * 0.08) + ')');
    g.addColorStop(1, 'rgba(63,94,44,' + (0.14 + p * 0.14) + ')');
    ctx.fillStyle = g;
    ctx.fillRect(0, top - 40, W, H - top + 40);

    // Firele de iarbă care au apărut deja
    ctx.lineCap = 'round';
    for (const b of blades) {
      if (b.t > p) continue;
      const grow = Math.min(1, (p - b.t) * 12 + 0.15); // un fir nou crește în câteva secunde
      const y = b.yRel * H;
      const h = b.h * grow * (0.7 + p * 0.5);
      const sway = time ? Math.sin(time * 1.2 + b.phase) * 3 * grow : 0;
      ctx.strokeStyle = 'hsla(' + (b.hue - 10) + ',32%,' + (b.light - 4) + '%,0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(b.x, y);
      ctx.quadraticCurveTo(b.x + b.lean * h * 0.5, y - h * 0.6, b.x + b.lean * h + sway, y - h);
      ctx.stroke();
    }

    if (reduce || !can) return;

    // Ploaia din stropitoare: doar după click pe stropitoare (nu continuu)
    const s = spout();
    const rate = rainBoost > 0 ? (mobile ? 3 : 5) + Math.round(rainBoost * 8) : 0;
    for (let i = 0; i < rate; i++) {
      drops.push({ x: s.x, y: s.y, vx: -1.5 - Math.random() * 3.5, vy: 1 + Math.random() * 2, life: 0 });
    }
    rainBoost = Math.max(0, rainBoost - 0.02);
    ctx.strokeStyle = 'rgba(90,120,150,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const ground = H * (1 - p * 0.92) + 20;
    drops = drops.filter((d) => {
      d.vy += 0.35; d.x += d.vx; d.y += d.vy; d.life++;
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.vx * 1.5, d.y - d.vy * 1.5);
      // picătura dispare când atinge „pământul" sau iese din ecran
      return d.y < Math.max(ground, H * 0.35) && d.y < H && d.x > -10 && d.life < 200;
    });
    ctx.stroke();
    if (drops.length > 400) drops.splice(0, drops.length - 400);
  }
})();
