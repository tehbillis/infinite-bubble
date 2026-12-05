'use strict';
// Drawing helpers: cached orb sprites and the animated sky behind everything.

const Sprites = {
  cache: new Map(),
  themeId: null,
  px: 0,

  // Orb sprites are pre-rendered per theme and on-screen size for speed.
  reset(theme, radiusPx) {
    const px = Math.max(8, Math.round(radiusPx));
    if (this.themeId === theme.id && this.px === px) return;
    this.cache.clear();
    this.themeId = theme.id;
    this.px = px;
  },

  get(theme, key) {
    let s = this.cache.get(key);
    if (!s) { s = this.build(theme, key); this.cache.set(key, s); }
    return s;
  },

  orbKey(orb) {
    if (orb.kind === 'stone') return 'stone';
    if (orb.kind === 'spirit') return 'spirit';
    if (orb.kind === 'prism' || orb.kind === 'bomb' || orb.kind === 'comet') return orb.kind;
    return `c${orb.color}`;
  },

  build(theme, key) {
    const r = this.px;
    const pad = Math.ceil(r * 0.25);
    const size = (r + pad) * 2;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d');
    const cx = size / 2, cy = size / 2;

    const shade = (hex, amt) => {
      const n = parseInt(hex.slice(1), 16);
      let rr = (n >> 16) & 255, gg = (n >> 8) & 255, bb = n & 255;
      const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
      rr = Math.round((t - rr) * p + rr); gg = Math.round((t - gg) * p + gg); bb = Math.round((t - bb) * p + bb);
      return `rgb(${rr},${gg},${bb})`;
    };

    const sphere = (fill, alpha = 1) => {
      g.save();
      g.globalAlpha = alpha;
      // Soft outer glow.
      g.shadowColor = fill;
      g.shadowBlur = r * 0.35;
      const grad = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
      grad.addColorStop(0, shade(fill, 0.55));
      grad.addColorStop(0.45, fill);
      grad.addColorStop(1, shade(fill, -0.45));
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx, cy, r * 0.97, 0, Math.PI * 2);
      g.fill();
      g.restore();
      // Rim light.
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = Math.max(1, r * 0.06);
      g.beginPath();
      g.arc(cx, cy, r * 0.9, Math.PI * 0.15, Math.PI * 0.85);
      g.stroke();
    };

    const gloss = () => {
      const hg = g.createLinearGradient(cx, cy - r, cx, cy - r * 0.2);
      hg.addColorStop(0, 'rgba(255,255,255,0.75)');
      hg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = hg;
      g.beginPath();
      g.ellipse(cx - r * 0.18, cy - r * 0.5, r * 0.5, r * 0.3, -0.35, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.beginPath();
      g.arc(cx - r * 0.45, cy - r * 0.5, r * 0.09, 0, Math.PI * 2);
      g.fill();
    };

    const glyph = (text, color = 'rgba(255,255,255,0.95)', scale = 1, emoji = theme.emoji) => {
      g.save();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (emoji) {
        g.font = `${Math.round(r * 1.0 * scale)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
        g.shadowColor = 'rgba(0,0,0,0.45)';
        g.shadowBlur = r * 0.15;
        g.fillText(text, cx, cy + r * 0.06);
      } else {
        g.font = `bold ${Math.round(r * 1.05 * scale)}px "Segoe UI Symbol","Noto Sans Symbols","Noto Sans Symbols 2","DejaVu Sans",serif`;
        g.shadowColor = 'rgba(0,0,0,0.5)';
        g.shadowBlur = r * 0.18;
        g.fillStyle = color;
        g.fillText(text, cx, cy + r * 0.04);
      }
      g.restore();
    };

    if (key.startsWith('c')) {
      const o = theme.orbs[Number(key.slice(1))];
      sphere(o.fill);
      glyph(o.glyph, o.fill === '#e8eefc' || o.fill === '#efe3cf' ? 'rgba(60,40,90,0.85)' : 'rgba(255,255,255,0.95)');
      gloss();
    } else if (key === 'stone') {
      sphere(theme.stone.fill);
      // Speckled granite.
      const rng = U.rng(7);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      for (let i = 0; i < 18; i++) {
        const a = rng() * Math.PI * 2, d = rng() * r * 0.8;
        g.beginPath();
        g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * 0.06, 0, Math.PI * 2);
        g.fill();
      }
      glyph(theme.stone.glyph, 'rgba(230,225,240,0.85)', 0.95);
      gloss();
    } else if (key === 'spirit') {
      const grad = g.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.7, theme.spirit.fill);
      grad.addColorStop(1, 'rgba(255,255,255,0.15)');
      g.shadowColor = '#fff';
      g.shadowBlur = r * 0.6;
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx, cy, r * 0.95, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
      glyph(theme.spirit.glyph, '#fff', 1.05, true);
      gloss();
    } else if (key === 'prism') {
      g.save();
      g.shadowColor = '#fff';
      g.shadowBlur = r * 0.5;
      const cg = g.createConicGradient ? g.createConicGradient(0, cx, cy) : null;
      if (cg) {
        ['#ff4f6d', '#ffb627', '#ffe066', '#3fe0a0', '#58b8ff', '#9a63ff', '#ff7fd1', '#ff4f6d'].forEach((c, i, a) => cg.addColorStop(i / (a.length - 1), c));
        g.fillStyle = cg;
      } else g.fillStyle = '#ff7fd1';
      g.beginPath();
      g.arc(cx, cy, r * 0.97, 0, Math.PI * 2);
      g.fill();
      g.restore();
      const wg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      wg.addColorStop(0, 'rgba(255,255,255,0.8)');
      wg.addColorStop(0.5, 'rgba(255,255,255,0.1)');
      wg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = wg;
      g.fill();
      glyph('✧︎', '#fff', 1.1, false);
      gloss();
    } else if (key === 'bomb') {
      sphere('#f3e7b5');
      g.fillStyle = 'rgba(150,130,90,0.35)';
      [[-0.3, -0.1, 0.18], [0.25, 0.25, 0.22], [0.1, -0.4, 0.12], [-0.2, 0.4, 0.1]].forEach(([dx, dy, rr]) => {
        g.beginPath();
        g.arc(cx + dx * r, cy + dy * r, rr * r, 0, Math.PI * 2);
        g.fill();
      });
      gloss();
    } else if (key === 'comet') {
      const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, '#fffbe6');
      grad.addColorStop(0.35, '#ffd34d');
      grad.addColorStop(0.75, '#ff6a2b');
      grad.addColorStop(1, 'rgba(255,60,40,0.2)');
      g.shadowColor = '#ff8a2b';
      g.shadowBlur = r * 0.8;
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();
    } else if (key === 'star') {
      // Gold sparkle ring overlay for bonus orbs.
      g.strokeStyle = '#ffe9a0';
      g.lineWidth = r * 0.12;
      g.shadowColor = '#ffd34d';
      g.shadowBlur = r * 0.4;
      g.beginPath();
      g.arc(cx, cy, r * 0.92, 0, Math.PI * 2);
      g.stroke();
    }
    return { canvas: cv, half: size / 2 };
  },
};

// ---------- The sky: full-screen animated background canvas ----------
const Sky = {
  canvas: null, ctx: null, w: 0, h: 0, dpr: 1,
  stars: [], motes: [], shooting: [],
  theme: null,
  t: 0,
  excitement: 0, // briefly brightens the sky after big combos

  init(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());
  },

  setTheme(theme) { this.theme = theme; this.seed(); },

  // Faint zodiac constellation drawn into the sky (null to hide).
  constellation: null,
  conT: 0,
  setConstellation(signId) {
    if (this.constellation === signId) return;
    this.constellation = signId;
    this.conT = 0;
  },

  drawConstellation(g, dt) {
    const c = this.constellation && CONSTELLATIONS[this.constellation];
    if (!c) return;
    this.conT += dt;
    const size = Math.min(this.w * 0.82, this.h * 0.42, 520);
    const ox = this.w / 2 - size / 2, oy = this.h * 0.32 - size / 2;
    const P = ([x, y]) => [ox + x * size, oy + y * size];
    const draw = U.clamp(this.conT / 2.2, 0, 1);
    const glow = 0.16 + this.excitement * 0.25;
    g.save();
    g.lineWidth = 1.4;
    g.strokeStyle = this.theme.ui.accent;
    g.shadowColor = this.theme.ui.accent;
    g.shadowBlur = 8;
    const total = c.lines.length;
    c.lines.forEach(([a, b], i) => {
      const k = U.clamp(draw * total - i, 0, 1);
      if (k <= 0) return;
      const [x1, y1] = P(c.stars[a]), [x2, y2] = P(c.stars[b]);
      g.globalAlpha = glow;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k);
      g.stroke();
    });
    g.shadowBlur = 14;
    g.fillStyle = '#ffffff';
    c.stars.forEach((st, i) => {
      const [x, y] = P(st);
      const tw = 0.55 + 0.45 * Math.sin(this.t * 2 + i * 1.3);
      g.globalAlpha = Math.min(1, draw * 2) * (0.35 + glow) * tw + 0.1;
      g.beginPath();
      g.arc(x, y, (i % 3 === 0 ? 2.6 : 1.8) * (1 + this.excitement * 0.5), 0, Math.PI * 2);
      g.fill();
    });
    g.restore();
  },

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.seed();
  },

  seed() {
    const rng = U.rng(42);
    const n = Math.round((this.w * this.h) / 2600);
    this.stars = Array.from({ length: Math.min(500, n) }, () => ({
      x: rng() * this.w, y: rng() * this.h, r: rng() ** 3 * 1.8 + 0.3,
      tw: rng() * Math.PI * 2, sp: 0.5 + rng() * 2.5, hue: rng(),
    }));
    this.motes = Array.from({ length: 36 }, () => this.newMote(rng, true));
  },

  newMote(rng = Math.random, anywhere = false) {
    return {
      x: rng() * this.w, y: anywhere ? rng() * this.h : this.h + 20,
      r: 8 + rng() * 60, vx: (rng() - 0.5) * 12, vy: -(6 + rng() * 22),
      a: 0.05 + rng() * 0.12, rot: rng() * 6, life: 0, phase: rng() * 6,
    };
  },

  draw(dt) {
    if (!this.theme || !this.ctx) return;
    this.t += dt;
    this.excitement = Math.max(0, this.excitement - dt * 0.6);
    const g = this.ctx, th = this.theme, w = this.w, h = this.h, t = this.t;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, th.sky[0]);
    sky.addColorStop(0.55, th.sky[1]);
    sky.addColorStop(1, th.sky[2]);
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);

    // Drifting nebulae.
    g.globalCompositeOperation = 'lighter';
    th.nebula.forEach((col, i) => {
      const nx = w * (0.25 + 0.5 * Math.sin(t * 0.03 + i * 2.1) * 0.6 + i * 0.25);
      const ny = h * (0.3 + 0.25 * Math.cos(t * 0.025 + i * 1.7) + i * 0.15);
      const rad = Math.max(w, h) * (0.35 + 0.08 * Math.sin(t * 0.1 + i));
      const ng = g.createRadialGradient(nx, ny, 0, nx, ny, rad);
      ng.addColorStop(0, col);
      ng.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = ng;
      g.fillRect(0, 0, w, h);
    });
    g.globalCompositeOperation = 'source-over';

    // Moon.
    const mx = w * 0.82, my = h * 0.13, mr = Math.min(w, h) * 0.07 + 18;
    const mg = g.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 3.2);
    mg.addColorStop(0, th.moon.glow);
    mg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = mg;
    g.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
    g.fillStyle = th.moon.color;
    g.beginPath();
    g.arc(mx, my, mr, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.08)';
    [[-0.3, -0.2, 0.22], [0.25, 0.15, 0.3], [0.05, -0.45, 0.12], [-0.2, 0.4, 0.15]].forEach(([dx, dy, r]) => {
      g.beginPath();
      g.arc(mx + dx * mr, my + dy * mr, r * mr, 0, Math.PI * 2);
      g.fill();
    });

    // Twinkling stars.
    const boost = 1 + this.excitement * 1.5;
    for (const s of this.stars) {
      const a = (0.45 + 0.55 * Math.sin(t * s.sp + s.tw)) * Math.min(1, boost * 0.8);
      g.globalAlpha = Math.max(0, Math.min(1, a));
      g.fillStyle = s.hue > 0.85 ? th.ui.accent : '#ffffff';
      g.beginPath();
      g.arc(s.x, s.y, s.r * (s.r > 1.6 ? boost : 1), 0, Math.PI * 2);
      g.fill();
      if (s.r > 1.7) {
        g.globalAlpha *= 0.5;
        g.fillRect(s.x - s.r * 3, s.y - 0.4, s.r * 6, 0.8);
        g.fillRect(s.x - 0.4, s.y - s.r * 3, 0.8, s.r * 6);
      }
    }
    g.globalAlpha = 1;

    this.drawConstellation(g, dt);

    // Shooting stars.
    if (Math.random() < dt * (0.12 + this.excitement)) {
      this.shooting.push({ x: Math.random() * w, y: Math.random() * h * 0.5, vx: -(300 + Math.random() * 400), vy: 150 + Math.random() * 200, life: 1 });
    }
    this.shooting = this.shooting.filter(s => (s.life -= dt * 1.2) > 0);
    for (const s of this.shooting) {
      s.x += s.vx * dt; s.y += s.vy * dt;
      const tail = g.createLinearGradient(s.x, s.y, s.x - s.vx * 0.18, s.y - s.vy * 0.18);
      tail.addColorStop(0, `rgba(255,255,255,${s.life})`);
      tail.addColorStop(1, 'rgba(255,255,255,0)');
      g.strokeStyle = tail;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(s.x, s.y);
      g.lineTo(s.x - s.vx * 0.18, s.y - s.vy * 0.18);
      g.stroke();
    }

    // Theme ambience.
    for (const m of this.motes) {
      m.life += dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt * (th.ambient === 'fog' ? 0.25 : 1);
      if (m.y < -80 || m.x < -100 || m.x > w + 100) Object.assign(m, this.newMote());
      if (th.ambient === 'fog') {
        const fg = g.createRadialGradient(m.x, m.y + h * 0.35, 0, m.x, m.y + h * 0.35, m.r * 3);
        fg.addColorStop(0, `rgba(200,255,220,${m.a * 0.6})`);
        fg.addColorStop(1, 'rgba(200,255,220,0)');
        g.fillStyle = fg;
        g.fillRect(m.x - m.r * 3, m.y + h * 0.35 - m.r * 3, m.r * 6, m.r * 6);
      } else if (th.ambient === 'embers') {
        g.fillStyle = `rgba(255,${120 + Math.round(80 * Math.sin(m.life * 3 + m.phase))},60,${0.5 + 0.4 * Math.sin(m.life * 4 + m.phase)})`;
        g.beginPath();
        g.arc(m.x + Math.sin(m.life + m.phase) * 10, m.y, 1 + m.r / 40, 0, Math.PI * 2);
        g.fill();
      } else if (th.ambient === 'sparkles') {
        const a = 0.4 + 0.6 * Math.abs(Math.sin(m.life * 2 + m.phase));
        g.fillStyle = `rgba(255,220,240,${a})`;
        const s = 1.5 + m.r / 30;
        g.save();
        g.translate(m.x + Math.sin(m.life * 0.8 + m.phase) * 20, m.y);
        g.rotate(m.life);
        g.fillRect(-s * 2, -0.6, s * 4, 1.2);
        g.fillRect(-0.6, -s * 2, 1.2, s * 4);
        g.restore();
      } else {
        g.fillStyle = `rgba(255,240,200,${0.25 + 0.35 * Math.abs(Math.sin(m.life + m.phase))})`;
        g.beginPath();
        g.arc(m.x, m.y, 0.8 + m.r / 50, 0, Math.PI * 2);
        g.fill();
      }
    }
  },
};
