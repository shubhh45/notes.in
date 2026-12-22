/* =========================================================
   MARVEL CHARACTER THEMES, EMBLEMS & AMBIENT CANVAS ENGINE
   ========================================================= */

window.MARVEL_THEMES = {
  ironman: {
    id: 'ironman',
    name: 'Iron Man',
    archiveLabel: 'STARK ARCHIVE',
    protocol: 'MARK LXXXV PROTOCOL',
    quote: '"Sometimes you gotta run before you can walk." — Organize lectures, PDFs, labs & formulas by subsection.',
    accent: '#ef3b3a',
    accent2: '#00d4ff',
    accent3: '#f5b942',
    particles: ['#00d4ff', '#f5b942', '#ef3b3a'],
    particleCount: 52,
    connectDist: 115,
    emblem: `
      <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="44" stroke="#00d4ff" stroke-width="3" opacity="0.85"/>
        <circle cx="50" cy="50" r="35" stroke="#f5b942" stroke-width="2" stroke-dasharray="10 6"/>
        <circle cx="50" cy="50" r="24" fill="rgba(0,212,255,0.18)" stroke="#00d4ff" stroke-width="3"/>
        <path d="M50 18 L66 46 L50 68 L34 46 Z" stroke="#e0f7ff" stroke-width="2.4" fill="rgba(0,212,255,0.32)"/>
        <path d="M50 28 L72 66 H28 Z" stroke="#00d4ff" stroke-width="3" fill="rgba(0,212,255,0.18)"/>
        <circle cx="50" cy="52" r="9" fill="#ffffff"/>
        <circle cx="50" cy="52" r="5" fill="#00d4ff"/>
      </svg>`
  },
  spiderman: {
    id: 'spiderman',
    name: 'Spider-Man',
    archiveLabel: 'QUEENS VAULT',
    protocol: 'WEB-SHOOTER OS',
    quote: '"With great power comes great responsibility." — Keep every unit, lab record & exam note locked in.',
    accent: '#e62429',
    accent2: '#3b82f6',
    accent3: '#60a5fa',
    particles: ['#e62429', '#3b82f6', '#93c5fd'],
    particleCount: 48,
    connectDist: 145,
    emblem: `
      <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="43" stroke="#e62429" stroke-width="3" opacity="0.8"/>
        <circle cx="50" cy="50" r="30" stroke="#3b82f6" stroke-width="1.6" opacity="0.55"/>
        <path d="M50 7V93M7 50H93M20 20L80 80M80 20L20 80" stroke="#60a5fa" stroke-width="1.4" opacity="0.45"/>
        <ellipse cx="50" cy="45" rx="9" ry="12" fill="#e62429"/>
        <ellipse cx="50" cy="63" rx="11" ry="14" fill="#e62429"/>
        <path d="M42 42 L26 28 L18 36 M41 48 L22 46 L16 58 M42 56 L24 66 L22 78 M44 64 L32 82" stroke="#f8fafc" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M58 42 L74 28 L82 36 M59 48 L78 46 L84 58 M58 56 L76 66 L78 78 M56 64 L68 82" stroke="#f8fafc" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`
  },
  captain: {
    id: 'captain',
    name: 'Captain America',
    archiveLabel: 'SHIELD CODEX',
    protocol: 'VIBRANIUM EDITION',
    quote: '"I can do this all day." — Built for late-night revision sprints and organized semester mastery.',
    accent: '#3b82f6',
    accent2: '#ef4444',
    accent3: '#e2e8f0',
    particles: ['#3b82f6', '#e2e8f0', '#ef4444'],
    particleCount: 44,
    connectDist: 105,
    emblem: `
      <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="45" fill="#dc2626"/>
        <circle cx="50" cy="50" r="35" fill="#f1f5f9"/>
        <circle cx="50" cy="50" r="26" fill="#dc2626"/>
        <circle cx="50" cy="50" r="18" fill="#1d4ed8"/>
        <path d="M50 34 L54.2 46.2 H67 L56.6 53.7 L60.5 66 L50 58.3 L39.5 66 L43.4 53.7 L33 46.2 H45.8 Z" fill="#f8fafc"/>
      </svg>`
  },
  panther: {
    id: 'panther',
    name: 'Black Panther',
    archiveLabel: 'WAKANDA LAB',
    protocol: 'KINETIC ARCHIVE',
    quote: '"In times of crisis, the wise build bridges." — Your high-tech Wakandan vault for college knowledge.',
    accent: '#a855f7',
    accent2: '#e879f9',
    accent3: '#94a3b8',
    particles: ['#a855f7', '#e879f9', '#c084fc'],
    particleCount: 54,
    connectDist: 120,
    emblem: `
      <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <polygon points="50,8 84,26 84,68 50,92 16,68 16,26" stroke="#a855f7" stroke-width="3" fill="rgba(168,85,247,0.16)"/>
        <path d="M26 30 L50 48 L74 30" stroke="#e879f9" stroke-width="3" stroke-linecap="round"/>
        <path d="M22 44 L50 64 L78 44" stroke="#c084fc" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M28 58 L50 76 L72 58" stroke="#a855f7" stroke-width="2.5" stroke-linecap="round"/>
        <polygon points="36,36 45,42 38,46" fill="#f5d0fe"/>
        <polygon points="64,36 55,42 62,46" fill="#f5d0fe"/>
      </svg>`
  },
  strange: {
    id: 'strange',
    name: 'Doctor Strange',
    archiveLabel: 'SANCTUM LIBRARY',
    protocol: 'ELDRITCH CODEX',
    quote: '"Study and practice. Years of it." — Mystic portals to every lecture deck, formula & past paper.',
    accent: '#f59e0b',
    accent2: '#ea580c',
    accent3: '#fde047',
    particles: ['#f59e0b', '#fde047', '#ea580c'],
    particleCount: 56,
    connectDist: 110,
    emblem: `
      <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="43" stroke="#f59e0b" stroke-width="2.8"/>
        <circle cx="50" cy="50" r="34" stroke="#fde047" stroke-width="1.6" stroke-dasharray="5 5"/>
        <rect x="27" y="27" width="46" height="46" stroke="#ea580c" stroke-width="2.4" fill="rgba(245,158,11,0.1)"/>
        <rect x="27" y="27" width="46" height="46" stroke="#f59e0b" stroke-width="2.4" transform="rotate(45 50 50)" fill="rgba(253,224,71,0.08)"/>
        <circle cx="50" cy="50" r="14" stroke="#fde047" stroke-width="2.4" fill="rgba(245,158,11,0.2)"/>
        <circle cx="50" cy="50" r="6" fill="#fde047"/>
      </svg>`
  },
  thor: {
    id: 'thor',
    name: 'Thor',
    archiveLabel: 'ASGARD RECORDS',
    protocol: 'BIFROST PROTOCOL',
    quote: '"Whosoever holds this vault, if they be worthy, shall ace every exam." — Powered by storm energy.',
    accent: '#38bdf8',
    accent2: '#818cf8',
    accent3: '#e2e8f0',
    particles: ['#38bdf8', '#e0f2fe', '#818cf8'],
    particleCount: 50,
    connectDist: 118,
    emblem: `
      <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="43" stroke="#38bdf8" stroke-width="2.6" stroke-dasharray="14 6"/>
        <path d="M56 10 L32 52 H49 L42 90 L70 46 H53 Z" fill="rgba(56,189,248,0.28)" stroke="#e0f2fe" stroke-width="3" stroke-linejoin="round"/>
        <path d="M56 10 L32 52 H49 L42 90" stroke="#38bdf8" stroke-width="1.8" opacity="0.9"/>
      </svg>`
  }
};

/* =========================================================
   AMBIENT INTERACTIVE PARTICLE ENGINE (60fps Canvas)
   ========================================================= */
class HeroParticleEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.enabled = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.mouse = { x: -9999, y: -9999 };
    this.theme = window.MARVEL_THEMES.ironman;
    this.rafId = null;

    this.resize = this.resize.bind(this);
    this.loop = this.loop.bind(this);

    window.addEventListener('resize', this.resize);
    window.addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    }, { passive: true });
    window.addEventListener('mouseleave', () => {
      this.mouse.x = -9999;
      this.mouse.y = -9999;
    });

    this.resize();
    this.seed();
    if (this.enabled) this.start();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.floor(this.w * dpr);
    this.canvas.height = Math.floor(this.h * dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setTheme(themeObj) {
    this.theme = themeObj;
    const colors = themeObj.particles;
    this.particles.forEach((p, idx) => {
      p.color = colors[idx % colors.length];
    });
    if (this.particles.length !== themeObj.particleCount) {
      this.seed();
    }
  }

  setEnabled(flag) {
    this.enabled = flag;
    if (flag) {
      this.start();
    } else {
      this.stop();
      this.ctx.clearRect(0, 0, this.w, this.h);
    }
  }

  seed() {
    const count = this.theme.particleCount || 46;
    const colors = this.theme.particles;
    this.particles = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * this.w,
      y: Math.random() * this.h,
      vx: (Math.random() - 0.5) * 0.48,
      vy: (Math.random() - 0.5) * 0.48,
      r: Math.random() * 2.1 + 0.9,
      alpha: Math.random() * 0.55 + 0.25,
      color: colors[i % colors.length]
    }));
  }

  start() {
    if (this.rafId) return;
    this.rafId = requestAnimationFrame(this.loop);
  }

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  loop() {
    if (!this.enabled) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);

    const pts = this.particles;
    const maxDist = this.theme.connectDist || 115;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      p.x += p.vx;
      p.y += p.vy;

      // Subtle wrap
      if (p.x < -10) p.x = this.w + 10;
      if (p.x > this.w + 10) p.x = -10;
      if (p.y < -10) p.y = this.h + 10;
      if (p.y > this.h + 10) p.y = -10;

      // Gentle cursor repulsion
      const dxm = p.x - this.mouse.x;
      const dym = p.y - this.mouse.y;
      const dm = Math.hypot(dxm, dym);
      if (dm < 120 && dm > 1) {
        const push = (120 - dm) / 120 * 0.65;
        p.x += (dxm / dm) * push;
        p.y += (dym / dm) * push;
      }

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.alpha;
      ctx.fill();

      // Connect nearby particles (web/constellation effect)
      for (let j = i + 1; j < pts.length; j++) {
        const q = pts[j];
        const dx = p.x - q.x;
        const dy = p.y - q.y;
        const dist = Math.hypot(dx, dy);
        if (dist < maxDist) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = (1 - dist / maxDist) * 0.16;
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    this.rafId = requestAnimationFrame(this.loop);
  }
}

window.HeroParticleEngine = HeroParticleEngine;
