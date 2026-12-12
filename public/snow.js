'use strict';
/* Neve che cade + lucine natalizie. Solo decorazione. */
(function () {
  // ---- Lucine in alto ----
  const lights = document.querySelector('.lights');
  if (lights) {
    const colors = ['#e63946', '#f4c542', '#2fbf71', '#4ea8de', '#f28482'];
    const count = Math.max(10, Math.round(window.innerWidth / 42));
    for (let i = 0; i < count; i++) {
      const li = document.createElement('li');
      li.style.setProperty('--c', colors[i % colors.length]);
      li.style.setProperty('--d', `${(i * 0.37) % 2.4}s`);
      lights.append(li);
    }
  }

  // ---- Neve ----
  const canvas = document.getElementById('snow');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = 0, h = 0, dpr = 1, flakes = [];

  function makeFlake(randomY) {
    const r = Math.random() * 2.6 + 0.8;
    return {
      x: Math.random() * w,
      y: randomY ? Math.random() * h : -10,
      r,
      vy: r * 0.35 + Math.random() * 0.4,
      sway: Math.random() * Math.PI * 2,
      swaySpeed: 0.005 + Math.random() * 0.015,
      swayAmp: 0.3 + Math.random() * 0.7,
      alpha: 0.45 + Math.random() * 0.5,
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const target = Math.min(220, Math.round((w * h) / 7000));
    while (flakes.length < target) flakes.push(makeFlake(true));
    flakes.length = target;
    if (reduceMotion) draw();
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    for (const f of flakes) {
      ctx.globalAlpha = f.alpha;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function step() {
    for (const f of flakes) {
      f.sway += f.swaySpeed;
      f.y += f.vy;
      f.x += Math.sin(f.sway) * f.swayAmp;
      if (f.y > h + 10) Object.assign(f, makeFlake(false));
      if (f.x > w + 10) f.x = -10;
      if (f.x < -10) f.x = w + 10;
    }
    draw();
    requestAnimationFrame(step);
  }

  window.addEventListener('resize', resize);
  resize();
  if (!reduceMotion) requestAnimationFrame(step);

  // Piccola "esplosione" di stelline dorate quando si scopre il destinatario.
  window.sparkle = function (originEl) {
    if (reduceMotion || !originEl) return;
    const rect = originEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    for (let i = 0; i < 28; i++) {
      const s = document.createElement('span');
      s.className = 'spark';
      s.textContent = i % 3 ? '✦' : '❄';
      const angle = (Math.PI * 2 * i) / 28;
      const dist = 70 + Math.random() * 70;
      s.style.left = `${cx}px`;
      s.style.top = `${cy}px`;
      s.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      s.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
      document.body.append(s);
      setTimeout(() => s.remove(), 1100);
    }
  };
})();
