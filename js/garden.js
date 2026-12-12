

(function () {
  const GROW_SECONDS = 300;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = matchMedia('(max-width: 760px)').matches;

  let sec = 0;
  localStorage.removeItem('rs_garden_sec');
  const prog = () => Math.min(1, sec / GROW_SECONDS);

  const isCatalog = () => !!document.querySelector('.catalog');

  function bgColor(p) {
    const a = [246, 248, 247], b = [207, 233, 201];
    return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * p)).join(',') + ')';
  }
  function applyBg() { document.documentElement.style.setProperty('--bg', bgColor(prog())); }
  applyBg();

  setInterval(() => {
    if (document.hidden) return;
    sec += 1;
    applyBg();
    updateLabel();
  }, 1000);

  let canvas, ctx, can, label, W = 0, H = 0, dpr = 1;
  let blades = [];
  let drops = [];
  let rainBoost = 0;

  document.addEventListener('DOMContentLoaded', () => {
    if (isCatalog()) return;

    canvas = document.createElement('canvas');
    canvas.className = 'garden-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
    ctx = canvas.getContext('2d');

    can = document.createElement('button');
    can.type = 'button';
    can.className = 'watering-can';
    can.title = 'Udă grădina';
    can.setAttribute('aria-label', 'Udă grădina');
    can.innerHTML =
      '<svg viewBox="0 0 64 48" width="64" height="48" aria-hidden="true">' +
        '<path d="M14 18 h26 a4 4 0 0 1 4 4 v16 a6 6 0 0 1 -6 6 h-18 a6 6 0 0 1 -6 -6 z" fill="#2f7a4b"/>' +
        '<path d="M44 24 L60 12 l3 3 L46 32 z" fill="#245e3b"/>' +
        '<rect x="58" y="9" width="6" height="8" rx="2" transform="rotate(-37 61 13)" fill="#1b4a2e"/>' +
        '<path d="M18 18 q9 -14 18 0" fill="none" stroke="#245e3b" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M14 26 q-10 2 -8 12" fill="none" stroke="#245e3b" stroke-width="4" stroke-linecap="round"/>' +
        '<rect x="18" y="28" width="18" height="4" rx="2" fill="#7fbf8e"/>' +
      '</svg>';
    document.body.appendChild(can);

    label = document.createElement('div');
    label.className = 'garden-label';
    label.setAttribute('aria-live', 'off');
    document.body.appendChild(label);
    updateLabel();

    can.addEventListener('click', () => {
      rainBoost = 1;
      sec += 10;
      applyBg(); updateLabel();
      can.classList.remove('pour'); void can.offsetWidth; can.classList.add('pour');
    });

    resize();
    window.addEventListener('resize', resize);
    if (reduce) { draw(0); return; }
    requestAnimationFrame(loop);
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

    const n = Math.round((mobile ? 260 : 650) * Math.max(0.6, W / 1400));
    blades = [];
    for (let i = 0; i < n; i++) {
      const t = Math.random();
      blades.push({
        x: Math.random() * W,
        t,
        yRel: 1 - t * 0.92 + Math.random() * 0.06,
        h: 14 + Math.random() * 26,
        lean: Math.random() * 0.6 - 0.3,
        phase: Math.random() * Math.PI * 2,
        hue: 95 + Math.random() * 35,
        light: 32 + Math.random() * 18,
      });
    }
    blades.sort((a, b) => a.yRel - b.yRel);
  }

  function spout() {
    const r = can.getBoundingClientRect();
    return { x: r.left + 4, y: r.top + r.height * 0.25 };
  }

  let lastT = 0, acc = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    if (document.hidden) return;

    acc += t - lastT; lastT = t;
    if (acc < 33) return;
    acc = 0;
    draw(t / 1000);
  }

  function draw(time) {
    const p = prog();
    ctx.clearRect(0, 0, W, H);

    const top = H * (1 - p * 0.92);
    const g = ctx.createLinearGradient(0, top - 40, 0, H);
    g.addColorStop(0, 'rgba(120,190,110,0)');
    g.addColorStop(0.25, 'rgba(120,190,110,' + (0.10 + p * 0.10) + ')');
    g.addColorStop(1, 'rgba(70,150,80,' + (0.18 + p * 0.17) + ')');
    ctx.fillStyle = g;
    ctx.fillRect(0, top - 40, W, H - top + 40);

    ctx.lineCap = 'round';
    for (const b of blades) {
      if (b.t > p) continue;
      const grow = Math.min(1, (p - b.t) * 12 + 0.15);
      const y = b.yRel * H;
      const h = b.h * grow * (0.7 + p * 0.5);
      const sway = Math.sin(time * 1.6 + b.phase) * 4 * grow;
      ctx.strokeStyle = 'hsla(' + b.hue + ',55%,' + b.light + '%,0.55)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(b.x, y);
      ctx.quadraticCurveTo(b.x + b.lean * h * 0.5, y - h * 0.6, b.x + b.lean * h + sway, y - h);
      ctx.stroke();
    }

    if (reduce || !can) return;

    const s = spout();
    const rate = (mobile ? 2 : 3) + Math.round(rainBoost * 8);
    for (let i = 0; i < rate; i++) {
      drops.push({ x: s.x, y: s.y, vx: -1.5 - Math.random() * 3.5, vy: 1 + Math.random() * 2, life: 0 });
    }
    rainBoost = Math.max(0, rainBoost - 0.02);
    ctx.strokeStyle = 'rgba(60,130,215,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const ground = H * (1 - p * 0.92) + 20;
    drops = drops.filter((d) => {
      d.vy += 0.35; d.x += d.vx; d.y += d.vy; d.life++;
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.vx * 1.5, d.y - d.vy * 1.5);

      return d.y < Math.max(ground, H * 0.35) && d.y < H && d.x > -10 && d.life < 200;
    });
    ctx.stroke();
    if (drops.length > 400) drops.splice(0, drops.length - 400);
  }
})();
