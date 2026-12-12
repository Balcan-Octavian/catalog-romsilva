

(function () {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const svg = (inner, vb) => '<svg viewBox="' + (vb || '0 0 24 24') + '" width="1em" height="1em" aria-hidden="true">' + inner + '</svg>';
  const brad = svg('<path d="M12 1l7 9h-4l5 8H4l5-8H5z" fill="#2f7a4b"/><rect x="10.5" y="17" width="3" height="6" fill="#8a5a2b"/>');
  const copac = svg('<circle cx="12" cy="9" r="7.5" fill="#3f9a5c"/><rect x="10.5" y="14" width="3" height="9" fill="#8a5a2b"/>');
  const frunza = (c) => svg('<path d="M4 20C4 10 10 4 21 3c0 11-6 17-15 17z" fill="' + c + '"/><path d="M4 20l10-10" stroke="rgba(0,0,0,.25)" stroke-width="1.5"/>');
  const TREES = [brad, copac, brad, frunza('#4caf50'), frunza('#7cb342')];
  const LEAVES = [frunza('#4caf50'), frunza('#d98b2b'), frunza('#7cb342'), frunza('#c0582b')];
  const MAX = 30;
  let alive = 0;
  let last = { x: 0, y: 0, t: 0 };

  const layer = document.createElement('div');
  layer.className = 'fx-layer';
  layer.setAttribute('aria-hidden', 'true');
  document.addEventListener('DOMContentLoaded', () => document.body.appendChild(layer));

  function spawn(x, y, char, cls, dx, dy) {
    if (alive >= MAX) return;
    const el = document.createElement('span');
    el.className = 'fx ' + cls;
    el.innerHTML = char;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.setProperty('--dx', dx + 'px');
    el.style.setProperty('--dy', dy + 'px');
    el.style.setProperty('--rot', (Math.random() * 120 - 60) + 'deg');
    el.style.fontSize = (14 + Math.random() * 12) + 'px';
    layer.appendChild(el);
    alive++;
    el.addEventListener('animationend', () => { el.remove(); alive--; });
  }

  function blocked(target) {
    return target.closest && target.closest('.maplibregl-canvas-container, input, select, textarea, .no-fx');
  }

  if (matchMedia('(pointer: fine)').matches) {
    document.addEventListener('mousemove', (e) => {
      const now = performance.now();
      const dist = Math.hypot(e.clientX - last.x, e.clientY - last.y);
      if (now - last.t < 45 || dist < 28 || blocked(e.target)) return;
      last = { x: e.clientX, y: e.clientY, t: now };
      const ch = TREES[Math.floor(Math.random() * TREES.length)];
      spawn(e.clientX, e.clientY, ch, 'fx-trail', Math.random() * 30 - 15, -30 - Math.random() * 30);
    }, { passive: true });
  }

  document.addEventListener('pointerdown', (e) => {
    if (blocked(e.target)) return;
    if (!e.target.closest('button, .btn, .lot, a, .chip')) return;
    for (let i = 0; i < 7; i++) {
      const a = (Math.PI * 2 * i) / 7 + Math.random() * 0.5;
      const r = 40 + Math.random() * 40;
      spawn(e.clientX, e.clientY, LEAVES[i % LEAVES.length], 'fx-burst', Math.cos(a) * r, Math.sin(a) * r);
    }
  }, { passive: true });

  document.addEventListener('DOMContentLoaded', () => {
    const hero = document.querySelector('.hero');
    if (!hero) return;
    const box = document.createElement('div');
    box.className = 'falling';
    box.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 14; i++) {
      const s = document.createElement('span');
      s.innerHTML = LEAVES[i % LEAVES.length];
      s.style.left = Math.random() * 100 + '%';
      s.style.animationDelay = (-Math.random() * 12) + 's';
      s.style.animationDuration = (9 + Math.random() * 8) + 's';
      s.style.fontSize = (14 + Math.random() * 14) + 'px';
      box.appendChild(s);
    }
    hero.prepend(box);
  });
})();

(function () {

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act=fav], [data-act=cmp], #fav-btn, #cmp-btn, #pop-fav, [data-del]');
    if (!b) return;
    b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
  });

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-reveal-words]').forEach((el) => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const words = el.textContent.trim().split(/\s+/);
      el.setAttribute('aria-label', el.textContent.trim());
      el.innerHTML = words.map((w, i) => '<span class="word" aria-hidden="true" style="--i:' + i + '">' + w + '</span>').join(' ');
    });
  });
})();
