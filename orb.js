import { ORB_MOODS, getMood } from './templates.js';

/**
 * 互動式漂浮光球畫布引擎
 * 支援狀態：idle | thinking | streaming | error
 */
export class LightballEngine {
  constructor(canvas, hitboxEl) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.hitboxEl = hitboxEl;

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.state = 'idle'; // idle | thinking | streaming | error
    this.energy = 0; // 由串流字元或點擊觸發的瞬時光能
    this.hoverAmount = 0;
    this.isHovering = false;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    this.pointer = { x: this.width * 0.35, y: this.height * 0.46, active: false };
    this.currentCenter = { x: this.width * 0.35, y: this.height * 0.46 };
    this.targetCenter = { x: this.width * 0.35, y: this.height * 0.46 };
    this.baseRadius = 86;

    const initialMood = ORB_MOODS.amber;
    this.color = {
      core: [...initialMood.core],
      mid: [...initialMood.mid],
      outer: [...initialMood.outer],
      halo: [...initialMood.halo]
    };
    this.targetMood = initialMood;
    this.errorBlend = 0;

    this.ripples = [];
    this.motes = this.createMotes(34);
    this.filaments = this.createFilaments(5);

    this.rafId = null;
    this.lastTime = performance.now();
    this.elapsed = 0;

    this.handleResize = this.handleResize.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerLeave = this.handlePointerLeave.bind(this);
    this.tick = this.tick.bind(this);

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', this.handlePointerLeave);

    if (this.hitboxEl) {
      this.hitboxEl.addEventListener('pointerenter', () => { this.isHovering = true; });
      this.hitboxEl.addEventListener('pointerleave', () => { this.isHovering = false; });
    }

    this.handleResize();
    this.start();
  }

  createMotes(count) {
    return Array.from({ length: count }, () => ({
      angle: Math.random() * Math.PI * 2,
      distFactor: 0.72 + Math.random() * 1.45,
      size: 0.9 + Math.random() * 2.1,
      speed: (0.08 + Math.random() * 0.22) * (Math.random() > 0.5 ? 1 : -1),
      bobPhase: Math.random() * Math.PI * 2,
      bobAmp: 4 + Math.random() * 12,
      alpha: 0.16 + Math.random() * 0.44
    }));
  }

  createFilaments(count) {
    return Array.from({ length: count }, (_, i) => ({
      angle: (i / count) * Math.PI * 2,
      speed: 0.25 + Math.random() * 0.35,
      offset: Math.random() * Math.PI * 2,
      scale: 0.35 + Math.random() * 0.28
    }));
  }

  handleResize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.updateAnchor();
  }

  updateAnchor() {
    if (!this.hitboxEl) {
      this.targetCenter.x = this.width * 0.5;
      this.targetCenter.y = this.height * 0.46;
      this.baseRadius = Math.min(this.width, this.height) * 0.14;
      return;
    }
    const rect = this.hitboxEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.targetCenter.x = rect.left + rect.width / 2;
      this.targetCenter.y = rect.top + rect.height / 2;
      const isMobile = this.width <= 900;
      const minDim = Math.min(this.width, this.height);
      this.baseRadius = isMobile
        ? Math.max(40, Math.min(54, minDim * 0.115))
        : Math.max(66, Math.min(104, minDim * 0.125));
    }
  }

  handlePointerMove(e) {
    this.pointer.x = e.clientX;
    this.pointer.y = e.clientY;
    this.pointer.active = true;
  }

  handlePointerLeave() {
    this.pointer.active = false;
    this.isHovering = false;
  }

  setMood(moodId) {
    this.targetMood = getMood(moodId);
  }

  setState(nextState) {
    if (this.state !== nextState) {
      this.state = nextState;
      if (nextState === 'thinking' || nextState === 'error') {
        this.pulse(nextState === 'error' ? 0.55 : 0.45);
      }
    }
  }

  pulse(strength = 0.7) {
    this.energy = Math.min(1.4, this.energy + strength);
    this.ripples.push({
      radius: this.baseRadius * 0.85,
      maxRadius: this.baseRadius * (2.6 + strength * 0.7),
      alpha: Math.min(0.65, 0.35 + strength * 0.25),
      lineWidth: 1.8
    });
    if (this.ripples.length > 6) {
      this.ripples.shift();
    }
  }

  impulseFromToken() {
    this.energy = Math.min(1.35, this.energy + 0.16);
    if (Math.random() < 0.24 && this.ripples.length < 5) {
      this.ripples.push({
        radius: this.baseRadius * 0.92,
        maxRadius: this.baseRadius * 2.25,
        alpha: 0.22,
        lineWidth: 1.1
      });
    }
  }

  start() {
    if (!this.rafId) {
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerleave', this.handlePointerLeave);
  }

  lerpColor(current, target, factor) {
    for (let i = 0; i < 3; i++) {
      current[i] += (target[i] - current[i]) * factor;
    }
  }

  rgba(rgb, alpha) {
    return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${Math.max(0, Math.min(1, alpha)).toFixed(4)})`;
  }

  tick(now) {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    this.updateAnchor();

    // 平滑色系與狀態過渡
    const colorSpeed = 1 - Math.exp(-dt * 3.2);
    this.lerpColor(this.color.core, this.targetMood.core, colorSpeed);
    this.lerpColor(this.color.mid, this.targetMood.mid, colorSpeed);
    this.lerpColor(this.color.outer, this.targetMood.outer, colorSpeed);
    this.lerpColor(this.color.halo, this.targetMood.halo, colorSpeed);

    const errTarget = this.state === 'error' ? 1 : 0;
    this.errorBlend += (errTarget - this.errorBlend) * (1 - Math.exp(-dt * 4));

    const hoverTarget = this.isHovering ? 1 : 0;
    this.hoverAmount += (hoverTarget - this.hoverAmount) * (1 - Math.exp(-dt * 6));

    // 光能自然衰減
    this.energy *= Math.exp(-dt * 3.4);

    // 漂浮座標與滑鼠微幅磁吸
    const t = this.reducedMotion ? 0 : this.elapsed;
    const isThinking = this.state === 'thinking';
    const isStreaming = this.state === 'streaming';

    const floatFreq = isThinking ? 1.55 : isStreaming ? 1.2 : 0.65;
    const floatX = Math.sin(t * floatFreq * 0.85) * 11 + Math.sin(t * 0.37) * 5;
    const floatY = Math.cos(t * floatFreq) * 14 + Math.sin(t * 0.53) * 4;

    let parallaxX = 0;
    let parallaxY = 0;
    if (this.pointer.active && !this.reducedMotion) {
      const dx = this.pointer.x - this.targetCenter.x;
      const dy = this.pointer.y - this.targetCenter.y;
      const dist = Math.hypot(dx, dy) || 1;
      const pull = Math.min(26, dist * 0.045);
      parallaxX = (dx / dist) * pull;
      parallaxY = (dy / dist) * pull;
    }

    const posEase = 1 - Math.exp(-dt * 5.2);
    this.currentCenter.x += (this.targetCenter.x + floatX + parallaxX - this.currentCenter.x) * posEase;
    this.currentCenter.y += (this.targetCenter.y + floatY + parallaxY - this.currentCenter.y) * posEase;

    // 渲染
    this.render(dt, t);

    this.rafId = requestAnimationFrame(this.tick);
  }

  render(dt, t) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    const cx = this.currentCenter.x;
    const cy = this.currentCenter.y;

    // 若處於錯誤狀態，略微調和成溫柔的餘燼橘紅
    const errCore = [255, 224, 214];
    const errMid = [228, 122, 106];
    const errOuter = [148, 56, 48];
    const blend = (a, b) => [
      a[0] + (b[0] - a[0]) * this.errorBlend,
      a[1] + (b[1] - a[1]) * this.errorBlend,
      a[2] + (b[2] - a[2]) * this.errorBlend
    ];

    const cCore = blend(this.color.core, errCore);
    const cMid = blend(this.color.mid, errMid);
    const cOuter = blend(this.color.outer, errOuter);
    const cHalo = blend(this.color.halo, errOuter);

    const isThinking = this.state === 'thinking';
    const isStreaming = this.state === 'streaming';

    const breathFreq = isThinking ? 3.8 : isStreaming ? 2.6 : 1.15;
    const breathAmp = isThinking ? 0.065 : isStreaming ? 0.048 : 0.032;
    const radius =
      this.baseRadius *
      (1 + Math.sin(t * breathFreq) * breathAmp + this.energy * 0.095 + this.hoverAmount * 0.055);

    // 1. 大範圍環境反射光（讓整個深色空間被光球照亮）
    const roomRadius = Math.max(this.width, this.height) * 0.62;
    const roomGrad = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, roomRadius);
    const roomAlpha = 0.13 + this.energy * 0.06 + (isStreaming ? 0.04 : 0);
    roomGrad.addColorStop(0, this.rgba(cOuter, roomAlpha));
    roomGrad.addColorStop(0.32, this.rgba(cHalo, roomAlpha * 0.42));
    roomGrad.addColorStop(0.7, this.rgba(cHalo, roomAlpha * 0.09));
    roomGrad.addColorStop(1, 'rgba(12, 15, 19, 0)');
    ctx.fillStyle = roomGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. 光球外層柔和光暈
    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    const haloRadius = radius * (3.1 + this.energy * 0.45 + this.hoverAmount * 0.2);
    const haloGrad = ctx.createRadialGradient(cx, cy, radius * 0.4, cx, cy, haloRadius);
    haloGrad.addColorStop(0, this.rgba(cMid, 0.42 + this.energy * 0.18));
    haloGrad.addColorStop(0.35, this.rgba(cOuter, 0.18 + this.energy * 0.08));
    haloGrad.addColorStop(0.68, this.rgba(cHalo, 0.055));
    haloGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
    ctx.fill();

    // 3. 擴散漣漪（點擊或回覆脈動時出現）
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.radius += (r.maxRadius - r.radius) * (1 - Math.exp(-dt * 2.8)) + dt * 28;
      r.alpha -= dt * 0.42;
      if (r.alpha <= 0.008 || r.radius >= r.maxRadius) {
        this.ripples.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = this.rgba(cCore, r.alpha);
      ctx.lineWidth = r.lineWidth;
      ctx.beginPath();
      ctx.arc(cx, cy, r.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 4. 思考中的纖細軌道光環
    if (isThinking || isStreaming) {
      const orbitAlpha = isThinking ? 0.55 : 0.26 + this.energy * 0.2;
      const orbitSpeed = isThinking ? 2.4 : 1.1;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * orbitSpeed * 0.35);
      ctx.scale(1.38, 0.52);
      ctx.strokeStyle = this.rgba(cCore, orbitAlpha);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.12, t * orbitSpeed, t * orbitSpeed + Math.PI * 1.35);
      ctx.stroke();
      ctx.restore();
    }

    // 5. 微塵光點（自然圍繞飄移）
    const moteSpeedMul = isThinking ? 2.4 : isStreaming ? 1.65 : 1;
    for (const m of this.motes) {
      m.angle += m.speed * dt * moteSpeedMul;
      const dist = radius * m.distFactor + Math.sin(t * 0.9 + m.bobPhase) * m.bobAmp;
      const mx = cx + Math.cos(m.angle) * dist;
      const my = cy + Math.sin(m.angle) * dist * 0.88;
      const twinkle = 0.55 + 0.45 * Math.sin(t * 2.1 + m.bobPhase * 1.7);
      const ma = m.alpha * twinkle * (0.8 + this.energy * 0.4);

      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, m.size * 2.6);
      mg.addColorStop(0, this.rgba(cCore, ma));
      mg.addColorStop(1, this.rgba(cMid, 0));
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, m.size * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. 光球本體（柔和有機輪廓 + 內層輝光）
    ctx.save();
    ctx.beginPath();
    const steps = 64;
    const wobbleAmp = isThinking ? 0.042 : isStreaming ? 0.03 + this.energy * 0.025 : 0.015;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const wobble =
        Math.sin(a * 3 + t * (isThinking ? 4.2 : 1.7)) * wobbleAmp +
        Math.cos(a * 2 - t * (isStreaming ? 3.1 : 1.15)) * wobbleAmp * 0.7;
      const rr = radius * (1 + wobble);
      const px = cx + Math.cos(a) * rr;
      const py = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    // 球體主漸層（光心略微朝左上方與滑鼠微移，增加立體溫潤感）
    const offX = Math.cos(t * 0.8) * radius * 0.08 - (this.pointer.active ? (this.targetCenter.x - this.pointer.x) * 0.015 : 0);
    const offY = -radius * 0.16 + Math.sin(t * 0.7) * radius * 0.06;
    const bodyGrad = ctx.createRadialGradient(cx + offX, cy + offY, radius * 0.05, cx, cy, radius * 1.08);
    bodyGrad.addColorStop(0, this.rgba([255, 255, 250], 0.96));
    bodyGrad.addColorStop(0.28, this.rgba(cCore, 0.92));
    bodyGrad.addColorStop(0.58, this.rgba(cMid, 0.72));
    bodyGrad.addColorStop(0.88, this.rgba(cOuter, 0.34));
    bodyGrad.addColorStop(1, this.rgba(cOuter, 0.04));

    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // 內部流動光絲（讓光球像活著的發光體而非死板圓球）
    ctx.clip();
    const filSpeedMul = isThinking ? 2.6 : isStreaming ? 1.85 : 1;
    for (const f of this.filaments) {
      f.angle += f.speed * dt * filSpeedMul;
      const fx = cx + Math.cos(f.angle + Math.sin(t * 0.5 + f.offset) * 0.5) * radius * 0.36;
      const fy = cy + Math.sin(f.angle * 1.3 + f.offset) * radius * 0.34;
      const fr = radius * f.scale;
      const fg = ctx.createRadialGradient(fx, fy, 0, fx, fy, fr);
      fg.addColorStop(0, this.rgba([255, 254, 246], 0.28 + this.energy * 0.15));
      fg.addColorStop(0.6, this.rgba(cMid, 0.09));
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 7. 邊緣極細柔光暈邊
    ctx.strokeStyle = this.rgba(cCore, 0.08 + this.hoverAmount * 0.1 + this.energy * 0.1);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.99, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }
}
