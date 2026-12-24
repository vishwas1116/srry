(() => {
  "use strict";

  /* Optional configuration for the final "Let's Talk" response.
     Leave empty to avoid hardcoded fake contact info.
     Example: whatsappNumber: "9198XXXXXXXX", instagramHandle: "yourhandle" */
  const CONTACT_CONFIG = {
    whatsappNumber: "",
    instagramHandle: ""
  };

  const TOTAL_STAGES = 15;
  const STORAGE_KEY = "kuhu_journey_state_v1";

  const REDUCED_MOTION =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ========================================================================
     StorageManager — safe localStorage wrapper
     ======================================================================== */
  class StorageManager {
    static load() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" ? parsed : null;
      } catch {
        return null;
      }
    }

    static save(data) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch {
        /* ignore quota / privacy errors */
      }
    }

    static clear() {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        /* ignore */
      }
    }
  }

  /* ========================================================================
     AudioManager — synthesized Web Audio API cues (zero external files)
     ======================================================================== */
  class AudioManager {
    constructor() {
      this.ctx = null;
      this.enabled = false;
      this.toggleBtn = document.getElementById("soundToggle");
      this.labelEl = document.getElementById("soundLabel");
    }

    initUI(onToggle) {
      if (!this.toggleBtn) return;
      this.toggleBtn.addEventListener("click", () => {
        this.enabled = !this.enabled;
        if (this.enabled) this.ensureContext();
        this.syncUI();
        if (this.enabled) this.playChime(660, 0.14);
        if (onToggle) onToggle(this.enabled);
      });
      this.syncUI();
    }

    syncUI() {
      if (!this.toggleBtn || !this.labelEl) return;
      this.toggleBtn.setAttribute("aria-pressed", String(this.enabled));
      this.labelEl.textContent = this.enabled ? "Sound On" : "Sound Off";
    }

    ensureContext() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
        return this.ctx;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch {
        this.ctx = null;
      }
      return this.ctx;
    }

    playTone(freq, duration = 0.18, type = "sine", volume = 0.05) {
      if (!this.enabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(volume, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + duration + 0.04);
      } catch {
        /* ignore audio failures */
      }
    }

    playClick() {
      this.playTone(420, 0.09, "triangle", 0.04);
    }

    playChime(base = 523.25, duration = 0.45) {
      this.playTone(base, duration, "sine", 0.045);
      setTimeout(() => this.playTone(base * 1.25, duration * 0.9, "sine", 0.03), 90);
    }

    playUnlock() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        setTimeout(() => this.playTone(f, 0.45, "sine", 0.045), i * 85);
      });
    }

    playHeartbeat() {
      this.playTone(72, 0.16, "sine", 0.08);
      setTimeout(() => this.playTone(62, 0.18, "sine", 0.06), 190);
    }
  }

  /* ========================================================================
     ParticleSystem — ambient bokeh/hearts, bursts, converge, rose petals
     ======================================================================== */
  class ParticleSystem {
    constructor(mainCanvasId, petalCanvasId) {
      this.canvas = document.getElementById(mainCanvasId);
      this.ctx = this.canvas ? this.canvas.getContext("2d") : null;
      this.petalCanvas = document.getElementById(petalCanvasId);
      this.petalCtx = this.petalCanvas ? this.petalCanvas.getContext("2d") : null;
      this.ambient = [];
      this.bursts = [];
      this.petals = [];
      this.petalsActive = false;
      this.rafId = null;
      this.paused = false;
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.init();
    }

    init() {
      if (!this.ctx || REDUCED_MOTION) return;
      this.resize();
      const count = this.width < 600 ? 22 : 40;
      for (let i = 0; i < count; i++) {
        this.ambient.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height,
          r: Math.random() * 2.2 + 0.8,
          vx: (Math.random() - 0.5) * 0.28,
          vy: -Math.random() * 0.35 - 0.08,
          alpha: Math.random() * 0.45 + 0.12,
          gold: Math.random() > 0.55
        });
      }
      window.addEventListener("resize", () => this.resize());
      document.addEventListener("visibilitychange", () => {
        this.paused = document.hidden;
      });
      this.loop();
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      if (this.canvas && this.ctx) {
        this.canvas.width = Math.floor(this.width * dpr);
        this.canvas.height = Math.floor(this.height * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      if (this.petalCanvas && this.petalCtx) {
        this.petalCanvas.width = Math.floor(this.width * dpr);
        this.petalCanvas.height = Math.floor(this.height * dpr);
        this.petalCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }

    burst(x = this.width / 2, y = this.height / 2, count = 28, palette = ["#f0cf8e", "#f6c7d2", "#d94f6e"]) {
      if (REDUCED_MOTION) return;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const speed = Math.random() * 3.8 + 1.4;
        this.bursts.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 1,
          decay: Math.random() * 0.015 + 0.012,
          size: Math.random() * 4 + 2.5,
          color: palette[i % palette.length],
          isHeart: i % 3 === 0
        });
      }
    }

    convergeToCenter() {
      const cx = this.width / 2;
      const cy = this.height / 2;
      this.ambient.forEach((p) => {
        p.vx = (cx - p.x) * 0.018;
        p.vy = (cy - p.y) * 0.018;
      });
    }

    setPetals(active) {
      this.petalsActive = active;
      if (active && this.petals.length === 0 && !REDUCED_MOTION) {
        const count = this.width < 600 ? 14 : 24;
        for (let i = 0; i < count; i++) {
          this.petals.push({
            x: Math.random() * this.width,
            y: Math.random() * -this.height,
            r: Math.random() * 6 + 5,
            vy: Math.random() * 0.8 + 0.45,
            vx: Math.random() * 0.4 - 0.2,
            rot: Math.random() * Math.PI * 2,
            vr: (Math.random() - 0.5) * 0.025
          });
        }
      }
    }

    drawMiniHeart(ctx, x, y, size, color, alpha) {
      ctx.save();
      ctx.translate(x, y);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      const s = size * 0.5;
      ctx.moveTo(0, s);
      ctx.bezierCurveTo(-s * 1.4, 0, -s * 1.4, -s * 1.1, 0, -s * 0.3);
      ctx.bezierCurveTo(s * 1.4, -s * 1.1, s * 1.4, 0, 0, s);
      ctx.fill();
      ctx.restore();
    }

    loop() {
      this.rafId = requestAnimationFrame(() => this.loop());
      if (this.paused || !this.ctx) return;

      this.ctx.clearRect(0, 0, this.width, this.height);

      for (const p of this.ambient) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -10) { p.y = this.height + 10; p.x = Math.random() * this.width; }
        if (p.x < -10) p.x = this.width + 10;
        if (p.x > this.width + 10) p.x = -10;
        p.vx *= 0.996;
        if (Math.abs(p.vy) < 0.08) p.vy = -0.2;

        this.ctx.beginPath();
        this.ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        this.ctx.fillStyle = p.gold
          ? `rgba(240, 207, 142, ${p.alpha})`
          : `rgba(246, 199, 210, ${p.alpha})`;
        this.ctx.fill();
      }

      for (let i = this.bursts.length - 1; i >= 0; i--) {
        const b = this.bursts[i];
        b.x += b.vx;
        b.y += b.vy;
        b.vx *= 0.97;
        b.vy *= 0.97;
        b.vy += 0.025;
        b.life -= b.decay;
        if (b.life <= 0) {
          this.bursts.splice(i, 1);
          continue;
        }
        if (b.isHeart) {
          this.drawMiniHeart(this.ctx, b.x, b.y, b.size * 2, b.color, b.life);
        } else {
          this.ctx.beginPath();
          this.ctx.arc(b.x, b.y, b.size * 0.55, 0, Math.PI * 2);
          this.ctx.fillStyle = b.color;
          this.ctx.globalAlpha = b.life;
          this.ctx.fill();
          this.ctx.globalAlpha = 1;
        }
      }

      if (this.petalCtx) {
        this.petalCtx.clearRect(0, 0, this.width, this.height);
        if (this.petalsActive) {
          for (const pt of this.petals) {
            pt.y += pt.vy;
            pt.x += pt.vx + Math.sin(pt.rot) * 0.28;
            pt.rot += pt.vr;
            if (pt.y > this.height + 20) {
              pt.y = -20;
              pt.x = Math.random() * this.width;
            }
            this.petalCtx.save();
            this.petalCtx.translate(pt.x, pt.y);
            this.petalCtx.rotate(pt.rot);
            this.petalCtx.fillStyle = "rgba(184, 41, 66, 0.36)";
            this.petalCtx.beginPath();
            this.petalCtx.ellipse(0, 0, pt.r, pt.r * 0.55, 0, 0, Math.PI * 2);
            this.petalCtx.fill();
            this.petalCtx.restore();
          }
        }
      }
    }
  }

  /* ========================================================================
     TransitionManager — distinct stage transitions without double-clicks
     ======================================================================== */
  class TransitionManager {
    constructor() {
      this.busy = false;
      this.overlay = document.getElementById("transitionOverlay");
      this.enterClasses = [
        "enter-fade", "enter-blur", "enter-zoom", "enter-slide",
        "enter-circle", "enter-curtain", "exit-soft"
      ];
    }

    run(fromEl, toEl, style = "fade", onDone) {
      if (this.busy || !toEl) return false;
      this.busy = true;

      const enterClassMap = {
        fade: "enter-fade",
        blur: "enter-blur",
        zoom: "enter-zoom",
        slide: "enter-slide",
        circle: "enter-circle",
        curtain: "enter-curtain",
        flash: "enter-zoom",
        sweep: "enter-blur"
      };

      if (style === "flash" && this.overlay) {
        this.overlay.classList.remove("is-flash", "is-sweep");
        void this.overlay.offsetWidth;
        this.overlay.classList.add("is-flash");
      } else if (style === "sweep" && this.overlay) {
        this.overlay.classList.remove("is-flash", "is-sweep");
        void this.overlay.offsetWidth;
        this.overlay.classList.add("is-sweep");
      }

      const showNext = () => {
        if (fromEl) {
          fromEl.classList.remove("is-active", ...this.enterClasses);
        }
        toEl.classList.remove(...this.enterClasses);
        toEl.classList.add("is-active", enterClassMap[style] || "enter-fade");
        window.scrollTo({ top: 0, behavior: "instant" });
        setTimeout(() => {
          this.busy = false;
          if (onDone) onDone();
        }, 420);
      };

      if (fromEl && !REDUCED_MOTION) {
        fromEl.classList.add("exit-soft");
        setTimeout(showNext, 340);
      } else {
        showNext();
      }
      return true;
    }
  }

  /* ========================================================================
     InteractionManager — button ripples, desktop glow cursor, touch ripples
     ======================================================================== */
  class InteractionManager {
    constructor() {
      this.cursor = document.getElementById("cursorGlow");
    }

    init() {
      document.addEventListener("click", (e) => {
        const btn = e.target.closest(".btn");
        if (btn && !REDUCED_MOTION) {
          const rect = btn.getBoundingClientRect();
          const ripple = document.createElement("span");
          ripple.className = "ripple";
          const size = Math.max(rect.width, rect.height);
          ripple.style.width = ripple.style.height = `${size}px`;
          ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
          ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
          btn.appendChild(ripple);
          setTimeout(() => ripple.remove(), 680);
        }
      });

      if (window.matchMedia && window.matchMedia("(pointer: fine)").matches && this.cursor) {
        window.addEventListener("mousemove", (e) => {
          this.cursor.style.left = `${e.clientX}px`;
          this.cursor.style.top = `${e.clientY}px`;
        }, { passive: true });
      } else {
        window.addEventListener("touchstart", (e) => {
          if (REDUCED_MOTION || !e.touches.length) return;
          const t = e.touches[0];
          const ring = document.createElement("span");
          ring.className = "touch-ripple";
          ring.style.left = `${t.clientX}px`;
          ring.style.top = `${t.clientY}px`;
          document.body.appendChild(ring);
          setTimeout(() => ring.remove(), 680);
        }, { passive: true });
      }
    }
  }

  /* ========================================================================
     HeartGame (Stage 4)
     ======================================================================== */
  class HeartGame {
    constructor(particles, audio, onComplete) {
      this.particles = particles;
      this.audio = audio;
      this.onComplete = onComplete;
      this.arena = document.getElementById("heartArena");
      this.scoreEl = document.getElementById("heartScore");
      this.msgWrap = document.getElementById("heartMessages");
      this.overlay = document.getElementById("heartArenaOverlay");
      this.assistBtn = document.getElementById("heartAssistBtn");
      this.nextBtn = document.getElementById("heartNextBtn");
      this.messages = [
        "I care about you.",
        "Your feelings matter.",
        "I want to understand you better.",
        "I want to make things right.",
        "I'm truly sorry."
      ];
      this.hearts = [];
      this.caught = 0;
      this.rafId = null;
      this.running = false;
      this.assistBtn.addEventListener("click", () => this.catchNext());
    }

    start() {
      this.stop();
      this.caught = 0;
      this.scoreEl.textContent = "0 / 5";
      this.msgWrap.innerHTML = "";
      this.overlay.classList.add("is-hidden");
      this.nextBtn.classList.add("is-hidden");
      this.assistBtn.classList.remove("is-hidden");

      this.arena.querySelectorAll(".game-heart").forEach((el) => el.remove());
      this.hearts = [];

      const rect = this.arena.getBoundingClientRect();
      const w = Math.max(rect.width, 280);
      const h = Math.max(rect.height, 260);

      for (let i = 0; i < 5; i++) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "game-heart";
        btn.setAttribute("aria-label", `Catch heart ${i + 1}`);
        btn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>';
        const x = 30 + Math.random() * Math.max(40, w - 100);
        const y = 30 + Math.random() * Math.max(40, h - 100);
        const speed = 0.7 + Math.random() * 0.55;
        const item = {
          el: btn,
          x,
          y,
          vx: (Math.random() > 0.5 ? 1 : -1) * speed,
          vy: (Math.random() > 0.5 ? 1 : -1) * speed,
          caught: false
        };
        btn.style.transform = `translate(${x}px, ${y}px)`;
        btn.addEventListener("click", () => this.catchItem(item));
        this.arena.appendChild(btn);
        this.hearts.push(item);
      }

      this.running = true;
      if (!REDUCED_MOTION) this.tick();
    }

    tick() {
      if (!this.running) return;
      const rect = this.arena.getBoundingClientRect();
      const maxX = Math.max(40, rect.width - 58);
      const maxY = Math.max(40, rect.height - 58);

      for (const h of this.hearts) {
        if (h.caught) continue;
        h.x += h.vx;
        h.y += h.vy;
        if (h.x <= 4 || h.x >= maxX) h.vx *= -1;
        if (h.y <= 4 || h.y >= maxY) h.vy *= -1;
        h.x = Math.min(Math.max(4, h.x), maxX);
        h.y = Math.min(Math.max(4, h.y), maxY);
        h.el.style.transform = `translate(${h.x}px, ${h.y}px)`;
      }
      this.rafId = requestAnimationFrame(() => this.tick());
    }

    catchItem(item) {
      if (item.caught) return;
      item.caught = true;
      item.el.classList.add("is-caught");
      const r = item.el.getBoundingClientRect();
      this.particles.burst(r.left + r.width / 2, r.top + r.height / 2, 16);
      this.audio.playChime(520 + this.caught * 65, 0.25);

      const chip = document.createElement("span");
      chip.className = "msg-chip";
      chip.textContent = this.messages[this.caught];
      this.msgWrap.appendChild(chip);

      this.caught += 1;
      this.scoreEl.textContent = `${this.caught} / 5`;

      if (this.caught >= 5) {
        this.running = false;
        this.overlay.classList.remove("is-hidden");
        this.assistBtn.classList.add("is-hidden");
        this.nextBtn.classList.remove("is-hidden");
        this.audio.playUnlock();
        if (this.onComplete) this.onComplete();
      }
    }

    catchNext() {
      const next = this.hearts.find((h) => !h.caught);
      if (next) this.catchItem(next);
    }

    stop() {
      this.running = false;
      if (this.rafId) cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /* ========================================================================
     PuzzleGame (Stage 8) — Tap-to-place + Pointer drag support
     ======================================================================== */
  class PuzzleGame {
    constructor(particles, audio, onComplete) {
      this.particles = particles;
      this.audio = audio;
      this.onComplete = onComplete;
      this.labels = ["Understanding", "Respect", "Honesty", "Patience", "Care", "Trust"];
      this.tray = document.getElementById("puzzleTray");
      this.scoreEl = document.getElementById("puzzleScore");
      this.msgEl = document.getElementById("puzzleMessage");
      this.glow = document.getElementById("puzzleCompleteGlow");
      this.assistBtn = document.getElementById("puzzleAssistBtn");
      this.nextBtn = document.getElementById("puzzleNextBtn");
      this.slots = Array.from(document.querySelectorAll(".puzzle-slot"));
      this.selectedIdx = null;
      this.placed = new Set();

      this.slots.forEach((slot) => {
        slot.addEventListener("click", () => {
          const idx = Number(slot.dataset.slot);
          if (this.selectedIdx !== null) {
            this.tryPlace(this.selectedIdx, idx);
          }
        });
      });

      this.assistBtn.addEventListener("click", () => this.placeNext());
    }

    reset() {
      this.placed.clear();
      this.selectedIdx = null;
      this.scoreEl.textContent = "0 / 6";
      this.msgEl.textContent = "";
      this.glow.classList.add("is-hidden");
      this.nextBtn.classList.add("is-hidden");
      this.assistBtn.classList.remove("is-hidden");
      this.tray.innerHTML = "";

      this.slots.forEach((s, i) => {
        s.classList.remove("is-filled", "is-drop-target");
        s.textContent = String(i + 1);
      });

      const order = [3, 0, 5, 2, 4, 1];
      order.forEach((idx) => {
        const piece = document.createElement("button");
        piece.type = "button";
        piece.className = "puzzle-piece";
        piece.dataset.piece = String(idx);
        piece.draggable = true;
        piece.textContent = this.labels[idx];

        piece.addEventListener("click", () => {
          if (this.placed.has(idx)) return;
          this.tray.querySelectorAll(".puzzle-piece").forEach((p) => p.classList.remove("is-selected"));
          this.selectedIdx = idx;
          piece.classList.add("is-selected");
          this.slots.forEach((s) => s.classList.toggle("is-drop-target", Number(s.dataset.slot) === idx));
          this.audio.playClick();
        });

        piece.addEventListener("dragstart", (e) => {
          this.selectedIdx = idx;
          if (e.dataTransfer) e.dataTransfer.setData("text/plain", String(idx));
        });

        this.tray.appendChild(piece);
      });

      this.slots.forEach((slot) => {
        slot.ondragover = (e) => {
          e.preventDefault();
          slot.classList.add("is-drop-target");
        };
        slot.ondragleave = () => slot.classList.remove("is-drop-target");
        slot.ondrop = (e) => {
          e.preventDefault();
          slot.classList.remove("is-drop-target");
          const raw = e.dataTransfer ? e.dataTransfer.getData("text/plain") : "";
          const pieceIdx = raw !== "" ? Number(raw) : this.selectedIdx;
          if (pieceIdx !== null) this.tryPlace(pieceIdx, Number(slot.dataset.slot));
        };
      });
    }

    tryPlace(pieceIdx, slotIdx) {
      if (this.placed.has(pieceIdx)) return;
      if (pieceIdx !== slotIdx) {
        this.msgEl.textContent = `Try placing “${this.labels[pieceIdx]}” in slot ${pieceIdx + 1}.`;
        this.audio.playTone(220, 0.14, "triangle", 0.03);
        return;
      }

      this.placed.add(pieceIdx);
      const slot = this.slots[slotIdx];
      slot.classList.remove("is-drop-target");
      slot.classList.add("is-filled");
      slot.textContent = this.labels[pieceIdx];

      const piece = this.tray.querySelector(`[data-piece="${pieceIdx}"]`);
      if (piece) piece.classList.add("is-placed");
      this.selectedIdx = null;
      this.slots.forEach((s) => s.classList.remove("is-drop-target"));

      const r = slot.getBoundingClientRect();
      this.particles.burst(r.left + r.width / 2, r.top + r.height / 2, 14);
      this.audio.playChime(440 + this.placed.size * 52, 0.25);

      this.scoreEl.textContent = `${this.placed.size} / 6`;
      this.msgEl.textContent = `${this.labels[pieceIdx]} placed.`;

      if (this.placed.size >= 6) {
        this.glow.classList.remove("is-hidden");
        this.assistBtn.classList.add("is-hidden");
        this.nextBtn.classList.remove("is-hidden");
        this.msgEl.textContent = "“Beautiful things are built with patience, care and effort.”";
        this.audio.playUnlock();
        if (this.onComplete) this.onComplete();
      }
    }

    placeNext() {
      for (let i = 0; i < 6; i++) {
        if (!this.placed.has(i)) {
          this.tryPlace(i, i);
          break;
        }
      }
    }
  }

  /* ========================================================================
     VaultController (Stage 10)
     ======================================================================== */
  class VaultController {
    constructor(particles, audio, onUnlock) {
      this.particles = particles;
      this.audio = audio;
      this.onUnlock = onUnlock;
      this.answer = "KUHU";
      this.clues = [
        "Clue 1: The person this website is made for.",
        "Clue 2: The person I want to see smiling.",
        "Clue 3: The person whose name is written all over my heart."
      ];
      this.input = document.getElementById("vaultInput");
      this.form = document.getElementById("vaultForm");
      this.slots = Array.from(document.querySelectorAll(".vault-slot"));
      this.feedback = document.getElementById("vaultFeedback");
      this.nextBtn = document.getElementById("vaultNextBtn");
      this.value = "";

      document.querySelectorAll(".clue-chip").forEach((chip) => {
        chip.addEventListener("click", () => {
          const idx = Number(chip.dataset.clue);
          chip.textContent = this.clues[idx];
          chip.classList.add("is-revealed");
          this.audio.playClick();
        });
      });

      document.querySelectorAll(".v-key").forEach((key) => {
        key.addEventListener("click", () => {
          const k = key.dataset.key;
          if (k === "CLR") {
            this.value = this.value.slice(0, -1);
          } else if (this.value.length < 4) {
            this.value += k;
          }
          this.syncDisplay();
          this.audio.playClick();
          if (this.value.length === 4) this.check();
        });
      });

      this.input.addEventListener("input", () => {
        this.value = this.input.value.replace(/[^a-zA-Z]/g, "").toUpperCase().slice(0, 4);
        this.syncDisplay();
      });

      this.form.addEventListener("submit", (e) => {
        e.preventDefault();
        this.check();
      });
    }

    syncDisplay() {
      this.input.value = this.value;
      this.slots.forEach((s, i) => {
        s.textContent = this.value[i] || "_";
      });
    }

    check() {
      if (this.value === this.answer) {
        this.feedback.textContent = "Access granted. Welcome to the most special part of my little world, Kuhu.";
        this.nextBtn.classList.remove("is-hidden");
        this.particles.burst(window.innerWidth / 2, window.innerHeight / 2, 34);
        this.audio.playUnlock();
        if (this.onUnlock) this.onUnlock();
      } else {
        this.feedback.textContent = "Not quite — check the clues above.";
        this.audio.playTone(210, 0.16, "triangle", 0.04);
      }
    }

    reset() {
      this.value = "";
      this.syncDisplay();
      this.feedback.textContent = "";
      this.nextBtn.classList.add("is-hidden");
      document.querySelectorAll(".clue-chip").forEach((c, i) => {
        c.classList.remove("is-revealed");
        c.textContent = `Clue ${i + 1}: Tap to reveal`;
      });
    }
  }

  /* ========================================================================
     StarExperience (Stage 11)
     ======================================================================== */
  class StarExperience {
    constructor(particles, audio, onComplete) {
      this.particles = particles;
      this.audio = audio;
      this.onComplete = onComplete;
      this.canvas = document.getElementById("starCanvas");
      this.ctx = this.canvas ? this.canvas.getContext("2d") : null;
      this.field = document.getElementById("starField");
      this.svg = document.getElementById("constellationSvg");
      this.msgEl = document.getElementById("starMessageText");
      this.countEl = document.getElementById("starCount");
      this.nextBtn = document.getElementById("skyNextBtn");
      this.stars = [
        { x: 22, y: 46, msg: "You deserve to be heard." },
        { x: 35, y: 24, msg: "You deserve respect." },
        { x: 50, y: 38, msg: "Your happiness matters." },
        { x: 65, y: 24, msg: "I want to understand you better." },
        { x: 78, y: 46, msg: "I am grateful to have you in my life." }
      ];
      this.discovered = new Set();
      this.bgDrawn = false;
    }

    init() {
      this.drawBackgroundStars();
      this.reset();
    }

    drawBackgroundStars() {
      if (!this.canvas || !this.ctx || this.bgDrawn) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.ctx.clearRect(0, 0, w, h);

      const count = w < 600 ? 110 : 200;
      for (let i = 0; i < count; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        const r = Math.random() * 1.4 + 0.3;
        const a = Math.random() * 0.65 + 0.15;
        this.ctx.beginPath();
        this.ctx.arc(x, y, r, 0, Math.PI * 2);
        this.ctx.fillStyle = `rgba(255, 245, 228, ${a})`;
        this.ctx.fill();
      }
      this.bgDrawn = true;
    }

    reset() {
      this.discovered.clear();
      this.svg.classList.remove("is-connected");
      this.msgEl.textContent = "Tap a glowing star above…";
      this.countEl.textContent = "0 / 5 stars discovered";
      this.nextBtn.classList.add("is-hidden");
      this.field.querySelectorAll(".star-node").forEach((n) => n.remove());

      this.stars.forEach((st, i) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "star-node";
        btn.style.left = `${st.x}%`;
        btn.style.top = `${st.y}%`;
        btn.setAttribute("aria-label", `Glowing star ${i + 1}`);
        btn.addEventListener("click", () => this.discover(i, btn));
        this.field.appendChild(btn);
      });
    }

    discover(index, btn) {
      btn.classList.add("is-discovered");
      this.discovered.add(index);
      this.msgEl.textContent = `“${this.stars[index].msg}”`;
      this.countEl.textContent = `${this.discovered.size} / 5 stars discovered`;
      const r = btn.getBoundingClientRect();
      this.particles.burst(r.left + r.width / 2, r.top + r.height / 2, 12, ["#fff6df", "#f0cf8e"]);
      this.audio.playChime(580 + index * 55, 0.28);

      if (this.discovered.size >= 5) {
        this.svg.classList.add("is-connected");
        this.msgEl.textContent = "“Even in a sky full of stars, I wanted to make something just for you.”";
        this.nextBtn.classList.remove("is-hidden");
        this.audio.playUnlock();
        if (this.onComplete) this.onComplete();
      }
    }
  }

  /* ========================================================================
     LetterController (Stage 13)
     ======================================================================== */
  class LetterController {
    constructor(audio, particles, onComplete) {
      this.audio = audio;
      this.particles = particles;
      this.onComplete = onComplete;
      this.envelopeStage = document.getElementById("letterEnvelopeStage");
      this.bigEnv = document.getElementById("finalEnvelopeBtn");
      this.openBtn = document.getElementById("openLetterBtn");
      this.sheet = document.getElementById("letterSheet");
      this.wrap = document.getElementById("letterParagraphs");
      this.signoff = document.getElementById("letterSignoff");
      this.revealBtn = document.getElementById("letterRevealBtn");
      this.skipBtn = document.getElementById("letterSkipAllBtn");
      this.nextBtn = document.getElementById("toApologyBtn");

      this.paragraphs = [
        "Agar aap yahan tak aayi ho, toh thank you for giving a little time to something I made from my heart.",
        "Mujhe pata hai ki maine aapko naraz kiya hai, aur main apni galti ko ignore ya justify nahi karna chahta.",
        "Main genuinely sorry hoon.",
        "Abse main galti nahi karunga, aur main apni taraf se poori koshish karunga ki aapko dobara meri wajah se aisa feel na ho.",
        "Main aapki saari baat dhyan se sununga, aapki feelings ko samajhunga aur aapki respect karunga.",
        "Main perfect hone ka claim nahi karta, lekin main better zaroor banna chahta hoon.",
        "Sirf aapko manane ke liye nahi, balki isliye kyunki aap mere liye sach mein important ho.",
        "Main chahta hoon ki aap meri apology sirf mere words mein nahi, balki mere aane wale actions mein bhi dekhein.",
        "Aap jab comfortable ho, tab mujhse baat kar lena.",
        "Aur haan... aapki smile bahut special hai.",
        "I'm truly sorry, Kuhu."
      ];
      this.idx = 0;

      const openHandler = () => this.openEnvelope();
      this.bigEnv.addEventListener("click", openHandler);
      this.openBtn.addEventListener("click", openHandler);
      this.revealBtn.addEventListener("click", () => this.revealNext());
      this.skipBtn.addEventListener("click", () => this.revealAll());
    }

    openEnvelope() {
      if (this.bigEnv.classList.contains("is-opening")) return;
      this.bigEnv.classList.add("is-opening");
      this.particles.setPetals(true);
      this.audio.playUnlock();
      setTimeout(() => {
        this.envelopeStage.classList.add("is-hidden");
        this.sheet.classList.remove("is-hidden");
        this.revealBtn.classList.remove("is-hidden");
        this.skipBtn.classList.remove("is-hidden");
        this.revealNext();
      }, 720);
    }

    revealNext() {
      if (this.idx >= this.paragraphs.length) return;
      const p = document.createElement("p");
      p.className = "letter-p";
      p.textContent = this.paragraphs[this.idx];
      this.wrap.appendChild(p);
      this.idx += 1;
      this.sheet.scrollTop = this.sheet.scrollHeight;
      this.audio.playClick();

      if (this.idx >= this.paragraphs.length) {
        this.finish();
      }
    }

    revealAll() {
      while (this.idx < this.paragraphs.length) {
        const p = document.createElement("p");
        p.className = "letter-p";
        p.textContent = this.paragraphs[this.idx];
        this.wrap.appendChild(p);
        this.idx += 1;
      }
      this.finish();
    }

    finish() {
      this.signoff.classList.remove("is-hidden");
      this.revealBtn.classList.add("is-hidden");
      this.skipBtn.classList.add("is-hidden");
      this.nextBtn.classList.remove("is-hidden");
      this.sheet.scrollTop = this.sheet.scrollHeight;
      if (this.onComplete) this.onComplete();
    }

    reset() {
      this.idx = 0;
      this.bigEnv.classList.remove("is-opening");
      this.envelopeStage.classList.remove("is-hidden");
      this.sheet.classList.add("is-hidden");
      this.wrap.innerHTML = "";
      this.signoff.classList.add("is-hidden");
      this.revealBtn.classList.add("is-hidden");
      this.skipBtn.classList.add("is-hidden");
      this.nextBtn.classList.add("is-hidden");
    }
  }

  /* ========================================================================
     ExperienceController — master state machine tying all 16 stages together
     ======================================================================== */
  class ExperienceController {
    constructor() {
      this.state = {
        stage: 0,
        secretTaps: 0,
        secretUnlocked: false,
        lockTaps: 0,
        memoriesOpened: new Set(),
        promisesUnlocked: new Set(),
        wishText: ""
      };
      this.timers = [];
      this.toastTimer = null;

      this.audio = new AudioManager();
      this.particles = new ParticleSystem("particleCanvas", "petalCanvas");
      this.transitions = new TransitionManager();
      this.interactions = new InteractionManager();

      this.heartGame = new HeartGame(this.particles, this.audio);
      this.puzzleGame = new PuzzleGame(this.particles, this.audio);
      this.vault = new VaultController(this.particles, this.audio);
      this.stars = new StarExperience(this.particles, this.audio);
      this.letter = new LetterController(this.audio, this.particles);

      this.hud = document.getElementById("hud");
      this.progressText = document.getElementById("progressText");
      this.progressFill = document.getElementById("progressFill");
      this.toastEl = document.getElementById("toast");

      this.init();
    }

    init() {
      this.audio.initUI();
      this.interactions.init();
      this.setGreeting();
      this.bindGlobalSecrets();
      this.bindStage1();
      this.bindStage2();
      this.bindStage3();
      this.bindStage4();
      this.bindStage5();
      this.bindStage6();
      this.bindStage7();
      this.bindStage8();
      this.bindStage9();
      this.bindStage10();
      this.bindStage11();
      this.bindStage12();
      this.bindStage13();
      this.bindStage14();
      this.bindStage15();

      this.runLoader();
    }

    toast(msg) {
      if (!this.toastEl) return;
      this.toastEl.textContent = msg;
      this.toastEl.classList.add("is-visible");
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => {
        this.toastEl.classList.remove("is-visible");
      }, 2800);
    }

    setGreeting() {
      const hour = new Date().getHours();
      let g = "Good evening, Kuhu.";
      if (hour >= 5 && hour < 12) g = "Good morning, Kuhu.";
      else if (hour >= 12 && hour < 17) g = "Good afternoon, Kuhu.";
      else if (hour >= 23 || hour < 5) g = "Still awake, Kuhu?";

      const chip = document.getElementById("greetingChip");
      const ent = document.getElementById("entranceGreeting");
      if (chip) chip.textContent = g;
      if (ent) ent.textContent = g.toUpperCase();
    }

    saveProgress() {
      if (this.state.stage >= 1 && this.state.stage <= TOTAL_STAGES) {
        StorageManager.save({ stage: this.state.stage });
      }
    }

    goToStage(nextStage, transitionStyle = "blur") {
      if (nextStage < 0 || nextStage > TOTAL_STAGES) return;
      const fromEl = document.getElementById(`stage-${this.state.stage}`);
      const toEl = document.getElementById(`stage-${nextStage}`);
      if (!toEl) return;

      this.heartGame.stop();

      const ok = this.transitions.run(fromEl, toEl, transitionStyle, () => {
        this.state.stage = nextStage;
        this.updateHUD();
        this.saveProgress();
        this.onEnterStage(nextStage);
      });
      if (!ok) return;
    }

    updateHUD() {
      if (this.state.stage === 0) {
        this.hud.classList.add("is-hidden");
        return;
      }
      this.hud.classList.remove("is-hidden");
      const num = String(this.state.stage).padStart(2, "0");
      this.progressText.textContent = `${num} / ${TOTAL_STAGES}`;
      this.progressFill.style.width = `${(this.state.stage / TOTAL_STAGES) * 100}%`;
    }

    onEnterStage(stage) {
      if (stage === 3) this.startConfession();
      if (stage === 4) this.heartGame.start();
      if (stage === 6) this.playChatSequence();
      if (stage === 8) this.puzzleGame.reset();
      if (stage === 11) this.stars.init();
      if (stage === 13) this.particles.setPetals(true);
      if (stage === 14) this.playFinaleSequence();
    }

    /* Stage 0: Loader */
    runLoader() {
      const msgEl = document.getElementById("loaderMessage");
      const barEl = document.getElementById("loaderBar");
      const pctEl = document.getElementById("loaderPercent");

      const phrases = [
        { at: 0, text: "Preparing something special..." },
        { at: 42, text: "Made for one special person." },
        { at: 78, text: "KUHU." }
      ];

      let pct = 0;
      const step = () => {
        pct = Math.min(100, pct + (REDUCED_MOTION ? 25 : 2));
        barEl.style.width = `${pct}%`;
        pctEl.textContent = `${pct}%`;
        for (const p of phrases) {
          if (pct >= p.at) msgEl.textContent = p.text;
        }
        if (pct < 100) {
          const t = setTimeout(step, REDUCED_MOTION ? 20 : 48);
          this.timers.push(t);
        } else {
          setTimeout(() => this.finishLoader(), 380);
        }
      };
      step();
    }

    finishLoader() {
      const saved = StorageManager.load();
      this.goToStage(1, "circle");
      if (saved && saved.stage && saved.stage > 1 && saved.stage <= TOTAL_STAGES) {
        const modal = document.getElementById("resumeModal");
        modal.classList.remove("is-hidden");
        document.getElementById("resumeContinueBtn").onclick = () => {
          modal.classList.add("is-hidden");
          this.goToStage(saved.stage, "blur");
        };
        document.getElementById("resumeRestartBtn").onclick = () => {
          modal.classList.add("is-hidden");
          StorageManager.clear();
        };
      }
    }

    /* Global secret floating heart */
    bindGlobalSecrets() {
      const btn = document.getElementById("secretHeartBtn");
      const modal = document.getElementById("secretModal");
      const closeBtn = document.getElementById("closeSecretBtn");

      btn.addEventListener("click", () => {
        this.state.secretTaps += 1;
        this.audio.playChime(660 + this.state.secretTaps * 40, 0.2);
        if (this.state.secretTaps >= 5) {
          this.state.secretTaps = 0;
          this.state.secretUnlocked = true;
          modal.classList.remove("is-hidden");
          this.particles.burst(window.innerWidth / 2, window.innerHeight / 2, 36, ["#f0cf8e", "#fff4d6"]);
          this.audio.playUnlock();
        }
      });

      closeBtn.addEventListener("click", () => modal.classList.add("is-hidden"));
    }

    /* Stage 1: Entrance */
    bindStage1() {
      const beginBtn = document.getElementById("beginBtn");
      const heartBtn = document.getElementById("centralHeartBtn");
      const secretText = document.getElementById("holdSecretText");

      beginBtn.addEventListener("click", () => {
        this.audio.playChime(523.25, 0.35);
        const r = beginBtn.getBoundingClientRect();
        this.particles.burst(r.left + r.width / 2, r.top + r.height / 2, 26);
        this.goToStage(2, "flash");
      });

      let holdTimer = null;
      const startHold = () => {
        heartBtn.classList.add("is-holding");
        holdTimer = setTimeout(() => {
          secretText.textContent = "“Some things are better felt than explained.”";
          this.audio.playHeartbeat();
          const r = heartBtn.getBoundingClientRect();
          this.particles.burst(r.left + r.width / 2, r.top + r.height / 2, 22);
        }, 700);
      };
      const endHold = () => {
        heartBtn.classList.remove("is-holding");
        clearTimeout(holdTimer);
      };

      heartBtn.addEventListener("pointerdown", startHold);
      heartBtn.addEventListener("pointerup", endHold);
      heartBtn.addEventListener("pointerleave", endHold);
      heartBtn.addEventListener("pointercancel", endHold);
    }

    /* Stage 2: Locked Heart */
    bindStage2() {
      const lockBtn = document.getElementById("heartLockBtn");
      const hintBtn = document.getElementById("lockActionHint");
      const status = document.getElementById("lockStatusText");
      const dots = Array.from(document.querySelectorAll(".tap-dot"));

      const messages = [
        "There's something I wanted to say...",
        "Something I should have said properly...",
        "Something straight from my heart."
      ];

      const handleTap = () => {
        if (this.state.lockTaps >= 3) return;
        this.state.lockTaps += 1;
        dots[this.state.lockTaps - 1]?.classList.add("is-filled");
        status.textContent = messages[this.state.lockTaps - 1];
        lockBtn.classList.remove("is-shake");
        void lockBtn.offsetWidth;
        lockBtn.classList.add("is-shake");
        this.audio.playChime(440 + this.state.lockTaps * 95, 0.25);

        if (this.state.lockTaps === 3) {
          lockBtn.classList.add("is-unlocked");
          hintBtn.classList.add("is-hidden");
          const r = lockBtn.getBoundingClientRect();
          this.particles.burst(r.left + r.width / 2, r.top + r.height / 2, 34);
          this.audio.playUnlock();
          setTimeout(() => this.goToStage(3, "blur"), 1150);
        }
      };

      lockBtn.addEventListener("click", handleTap);
      hintBtn.addEventListener("click", handleTap);
    }

    /* Stage 3: Confession Typewriter */
    bindStage3() {
      this.confessionData = [
        "Kuhu...",
        "Mujhe pata hai aap mujhse naraz ho.",
        "Aur sach kahun toh...",
        "Aapki narazgi ne mujhe apni galti ke baare mein sochne par majboor kar diya.",
        "Main bas ek normal sa sorry bolkar baat khatam nahi karna chahta.",
        "Isliye maine aapke liye kuch alag banaya hai."
      ];
      this.confessionIdx = 0;
      this.typingTimer = null;

      document.getElementById("confessionTapBtn").addEventListener("click", () => {
        this.advanceConfession();
      });
      document.getElementById("confessionNextBtn").addEventListener("click", () => {
        this.audio.playClick();
        this.goToStage(4, "slide");
      });
    }

    startConfession() {
      this.confessionIdx = 0;
      document.getElementById("confessionLines").innerHTML = "";
      document.getElementById("typewriterText").textContent = "";
      document.getElementById("confessionTapBtn").classList.remove("is-hidden");
      document.getElementById("confessionNextBtn").classList.add("is-hidden");
      this.typeLine(this.confessionData[0]);
      document.getElementById("confessionCount").textContent = `1 / ${this.confessionData.length}`;
    }

    typeLine(text) {
      clearTimeout(this.typingTimer);
      const out = document.getElementById("typewriterText");
      out.textContent = "";
      let i = 0;
      const tick = () => {
        if (i < text.length) {
          out.textContent += text[i++];
          this.typingTimer = setTimeout(tick, REDUCED_MOTION ? 0 : 28);
        }
      };
      tick();
    }

    advanceConfession() {
      const currentOut = document.getElementById("typewriterText");
      const currentText = this.confessionData[this.confessionIdx];
      clearTimeout(this.typingTimer);

      const pastWrap = document.getElementById("confessionLines");
      const p = document.createElement("p");
      p.className = "confession-past-line";
      p.textContent = currentText;
      pastWrap.appendChild(p);
      currentOut.textContent = "";

      this.confessionIdx += 1;
      this.audio.playClick();

      if (this.confessionIdx < this.confessionData.length) {
        this.typeLine(this.confessionData[this.confessionIdx]);
        document.getElementById("confessionCount").textContent = `${this.confessionIdx + 1} / ${this.confessionData.length}`;
      } else {
        document.getElementById("confessionTapBtn").classList.add("is-hidden");
        document.getElementById("confessionNextBtn").classList.remove("is-hidden");
      }
    }

    /* Stage 4 */
    bindStage4() {
      document.getElementById("heartNextBtn").addEventListener("click", () => {
        this.audio.playClick();
        this.goToStage(5, "zoom");
      });
    }

    /* Stage 5: Memory Gallery */
    bindStage5() {
      const cards = Array.from(document.querySelectorAll(".memory-card"));
      const nextBtn = document.getElementById("memoryNextBtn");
      cards.forEach((card) => {
        card.addEventListener("click", () => {
          const id = card.dataset.memory;
          card.classList.toggle("is-flipped");
          card.setAttribute("aria-pressed", String(card.classList.contains("is-flipped")));
          this.state.memoriesOpened.add(id);
          this.audio.playChime(520 + this.state.memoriesOpened.size * 70, 0.25);
          if (this.state.memoriesOpened.size >= 3) {
            nextBtn.classList.remove("is-hidden");
          }
        });
      });

      nextBtn.addEventListener("click", () => {
        this.audio.playClick();
        this.goToStage(6, "curtain");
      });
    }

    /* Stage 6: Unsent Messages */
    bindStage6() {
      this.chatMessages = [
        "Mujhe aapse baat karna pasand hai.",
        "Mujhe aapki chhoti chhoti baatein bhi yaad rehti hain.",
        "Kabhi kabhi main apni feelings sahi tarah express nahi kar pata.",
        "Lekin iska matlab ye nahi ki mujhe farak nahi padta.",
        "Aap important ho, Kuhu."
      ];
      document.getElementById("chatNextBtn").addEventListener("click", () => {
        this.audio.playClick();
        this.goToStage(7, "fade");
      });
    }

    playChatSequence() {
      const stream = document.getElementById("chatStream");
      const typing = document.getElementById("typingIndicator");
      const nextBtn = document.getElementById("chatNextBtn");
      stream.innerHTML = "";
      nextBtn.classList.add("is-hidden");

      let i = 0;
      const showNext = () => {
        if (this.state.stage !== 6) return;
        if (i >= this.chatMessages.length) {
          typing.classList.add("is-hidden");
          nextBtn.classList.remove("is-hidden");
          return;
        }
        typing.classList.remove("is-hidden");
        setTimeout(() => {
          if (this.state.stage !== 6) return;
          typing.classList.add("is-hidden");
          const bubble = document.createElement("div");
          bubble.className = `chat-bubble${i === this.chatMessages.length - 1 ? " is-final" : ""}`;
          bubble.textContent = this.chatMessages[i];
          stream.appendChild(bubble);
          this.audio.playTone(540 + i * 35, 0.14, "sine", 0.03);
          i += 1;
          setTimeout(showNext, REDUCED_MOTION ? 120 : 620);
        }, REDUCED_MOTION ? 80 : 880);
      };
      showNext();
    }

    /* Stage 7: Truth Envelope */
    bindStage7() {
      const env = document.getElementById("truthEnvelopeBtn");
      const hint = document.getElementById("truthTapHint");
      const next = document.getElementById("truthNextBtn");

      const openTruth = () => {
        env.classList.add("is-open");
        hint.classList.add("is-hidden");
        next.classList.remove("is-hidden");
        this.audio.playChime(392, 0.5);
      };

      env.addEventListener("click", openTruth);
      hint.addEventListener("click", openTruth);
      next.addEventListener("click", () => {
        this.audio.playClick();
        this.goToStage(8, "sweep");
      });
    }

    /* Stage 8 */
    bindStage8() {
      document.getElementById("puzzleNextBtn").addEventListener("click", () => {
        this.audio.playClick();
        this.goToStage(9, "blur");
      });
    }

    /* Stage 9: Promises */
    bindStage9() {
      this.promises = [
        "Abse main galti nahi karunga. Aur agar kabhi galti ho bhi jaaye, toh use accept karke sudharne ki responsibility meri hogi.",
        "Main aapki saari baat dhyan se sununga aur samajhne ki koshish karunga.",
        "Main aapki feelings, boundaries aur decisions ki respect karunga.",
        "Main arguments jeetne se zyada aapko samajhne ko importance dunga.",
        "Main sirf words se nahi, apne actions se bhi care dikhana chahta hoon."
      ];
      this.renderPromises();

      document.getElementById("promisesNextBtn").addEventListener("click", () => {
        this.audio.playClick();
        this.goToStage(10, "zoom");
      });
    }

    renderPromises() {
      const grid = document.getElementById("promisesGrid");
      const score = document.getElementById("promiseScore");
      const complete = document.getElementById("promisesCompleteText");
      const nextBtn = document.getElementById("promisesNextBtn");
      grid.innerHTML = "";
      score.textContent = "0 / 5";
      complete.classList.add("is-hidden");
      nextBtn.classList.add("is-hidden");

      this.promises.forEach((text, idx) => {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "promise-card";
        card.innerHTML = `<span class="promise-top"><span>Promise 0${idx + 1}</span><span>Tap to unlock</span></span><span class="promise-body"></span>`;
        card.querySelector(".promise-body").textContent = text;
        card.addEventListener("click", () => {
          if (this.state.promisesUnlocked.has(idx)) return;
          this.state.promisesUnlocked.add(idx);
          card.classList.add("is-unlocked");
          card.querySelector(".promise-top span:last-child").textContent = "Kept Close";
          score.textContent = `${this.state.promisesUnlocked.size} / 5`;
          const r = card.getBoundingClientRect();
          this.particles.burst(r.left + r.width / 2, r.top + r.height / 2, 12, ["#f0cf8e"]);
          this.audio.playChime(460 + idx * 55, 0.25);

          if (this.state.promisesUnlocked.size >= 5) {
            complete.classList.remove("is-hidden");
            nextBtn.classList.remove("is-hidden");
            this.audio.playUnlock();
          }
        });
        grid.appendChild(card);
      });
    }

    /* Stage 10 */
    bindStage10() {
      document.getElementById("vaultNextBtn").addEventListener("click", () => {
        this.audio.playClick();
        this.goToStage(11, "flash");
      });
    }

    /* Stage 11 */
    bindStage11() {
      document.getElementById("skyNextBtn").addEventListener("click", () => {
        this.audio.playClick();
        this.goToStage(12, "blur");
      });
    }

    /* Stage 12: Make a Wish */
    bindStage12() {
      const input = document.getElementById("wishInput");
      const count = document.getElementById("wishCharCount");
      const submit = document.getElementById("wishSubmitBtn");
      const skip = document.getElementById("wishSkipBtn");
      const doneBox = document.getElementById("wishDoneBox");
      const shareBtn = document.getElementById("wishShareBtn");
      const nextBtn = document.getElementById("wishNextBtn");

      input.addEventListener("input", () => {
        count.textContent = `${input.value.length} / 600`;
      });

      submit.addEventListener("click", () => {
        this.state.wishText = input.value.trim();
        if (!this.state.wishText) {
          this.toast("Write a little note, or tap Skip for Now.");
          return;
        }
        doneBox.classList.remove("is-hidden");
        nextBtn.classList.remove("is-hidden");
        this.particles.burst(window.innerWidth / 2, window.innerHeight / 2, 20, ["#f0cf8e", "#fff4dc"]);
        this.audio.playChime(600, 0.35);
      });

      skip.addEventListener("click", () => {
        nextBtn.classList.remove("is-hidden");
        this.audio.playClick();
      });

      shareBtn.addEventListener("click", async () => {
        const text = this.state.wishText || input.value.trim();
        if (!text) return;
        if (navigator.share) {
          try {
            await navigator.share({ title: "A note from Kuhu", text });
            this.toast("Shared.");
            return;
          } catch {
            /* user cancelled or unsupported fallback */
          }
        }
        try {
          await navigator.clipboard.writeText(text);
          this.toast("Copied to clipboard so you can share it whenever you want.");
        } catch {
          this.toast("Please copy your note manually from the box above.");
        }
      });

      nextBtn.addEventListener("click", () => {
        this.audio.playClick();
        this.goToStage(13, "curtain");
      });
    }

    /* Stage 13 */
    bindStage13() {
      document.getElementById("toApologyBtn").addEventListener("click", () => {
        this.audio.playHeartbeat();
        this.goToStage(14, "flash");
      });
    }

    /* Stage 14: Grand Finale */
    bindStage14() {
      document.getElementById("toResponseBtn").addEventListener("click", () => {
        this.audio.playClick();
        this.goToStage(15, "blur");
      });
    }

    playFinaleSequence() {
      const copy = document.getElementById("finaleCopy");
      const next = document.getElementById("toResponseBtn");
      copy.classList.remove("is-visible");
      next.classList.add("is-hidden");

      this.particles.convergeToCenter();
      this.audio.playHeartbeat();

      setTimeout(() => {
        this.particles.burst(window.innerWidth / 2, window.innerHeight / 2, 54, ["#f0cf8e", "#f6c7d2", "#d43f60", "#faf3eb"]);
        this.audio.playUnlock();
        copy.classList.add("is-visible");
      }, 900);

      setTimeout(() => {
        next.classList.remove("is-hidden");
      }, 2800);
    }

    /* Stage 15: Final Response + Coupon + Replay */
    bindStage15() {
      const respBtns = Array.from(document.querySelectorAll(".response-btn"));
      const resultBox = document.getElementById("responseResult");
      const msgEl = document.getElementById("responseMessage");
      const actionsEl = document.getElementById("responseActions");

      respBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          respBtns.forEach((b) => b.classList.remove("is-selected"));
          btn.classList.add("is-selected");
          const kind = btn.dataset.response;
          actionsEl.innerHTML = "";
          resultBox.classList.remove("is-hidden");
          this.audio.playChime(523.25, 0.35);

          if (kind === "talk") {
            msgEl.textContent = "“Thank you, Kuhu. Whenever you're comfortable, I'd love to listen.”";
            if (CONTACT_CONFIG.whatsappNumber) {
              const a = document.createElement("a");
              a.className = "btn btn-gold btn-sm";
              a.href = `https://wa.me/${encodeURIComponent(CONTACT_CONFIG.whatsappNumber)}?text=${encodeURIComponent("Hey, I read the website you made for me.")}`;
              a.target = "_blank";
              a.rel = "noopener noreferrer";
              a.textContent = "Open WhatsApp";
              actionsEl.appendChild(a);
            }
            if (CONTACT_CONFIG.instagramHandle) {
              const ig = document.createElement("a");
              ig.className = "btn btn-outline btn-sm";
              ig.href = `https://instagram.com/${encodeURIComponent(CONTACT_CONFIG.instagramHandle)}`;
              ig.target = "_blank";
              ig.rel = "noopener noreferrer";
              ig.textContent = "Open Instagram";
              actionsEl.appendChild(ig);
            }
            if (!CONTACT_CONFIG.whatsappNumber && !CONTACT_CONFIG.instagramHandle) {
              const shareBtn = document.createElement("button");
              shareBtn.type = "button";
              shareBtn.className = "btn btn-gold btn-sm";
              shareBtn.textContent = "Share a Reply";
              shareBtn.addEventListener("click", async () => {
                const text = "Hey, I read everything you made for me. Let's talk whenever we're both free.";
                if (navigator.share) {
                  try { await navigator.share({ text }); return; } catch {}
                }
                try {
                  await navigator.clipboard.writeText(text);
                  this.toast("Reply copied to clipboard.");
                } catch {
                  this.toast("You can message directly whenever you're ready.");
                }
              });
              actionsEl.appendChild(shareBtn);
            }
            this.particles.burst(window.innerWidth / 2, window.innerHeight / 2, 26);
          } else if (kind === "time") {
            msgEl.textContent = "“Of course, Kuhu. Take all the time you need. I'll respect your space.”";
          } else {
            msgEl.textContent = "“Thank you for reading what I wanted to say. It genuinely means a lot.”";
          }
        });
      });

      const giftBtn = document.getElementById("giftBoxBtn");
      const coupon = document.getElementById("couponCard");
      const giftHint = document.getElementById("giftHint");
      giftBtn.addEventListener("click", () => {
        giftBtn.classList.add("is-open");
        giftHint.textContent = "Unwrapped with care.";
        coupon.classList.remove("is-hidden");
        const r = giftBtn.getBoundingClientRect();
        this.particles.burst(r.left + r.width / 2, r.top + r.height / 2, 30, ["#f0cf8e", "#f6c7d2"]);
        this.audio.playUnlock();
      });

      document.getElementById("downloadCouponBtn").addEventListener("click", () => this.downloadCouponPNG());
      document.getElementById("replayBtn").addEventListener("click", () => this.replayAll());
    }

    downloadCouponPNG() {
      const c = document.createElement("canvas");
      c.width = 960;
      c.height = 520;
      const ctx = c.getContext("2d");

      const grad = ctx.createLinearGradient(0, 0, 960, 520);
      grad.addColorStop(0, "#3b0b1a");
      grad.addColorStop(0.55, "#19050c");
      grad.addColorStop(1, "#2a0814");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 960, 520);

      ctx.strokeStyle = "rgba(240, 207, 142, 0.85)";
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(36, 36, 888, 448);
      ctx.setLineDash([]);

      ctx.textAlign = "center";
      ctx.fillStyle = "#f0cf8e";
      ctx.font = "600 18px sans-serif";
      ctx.fillText("COMPLIMENTARY  ·  NO EXPIRY", 480, 128);

      ctx.fillStyle = "#faf3eb";
      ctx.font = "500 68px Georgia, serif";
      ctx.fillText("ONE FREE HUG", 480, 240);

      ctx.fillStyle = "#f0cf8e";
      ctx.font = "italic 38px Georgia, serif";
      ctx.fillText("From Me to Kuhu", 480, 316);

      ctx.fillStyle = "rgba(250, 243, 235, 0.78)";
      ctx.font = "400 22px sans-serif";
      ctx.fillText("Redeem whenever you're comfortable.", 480, 392);

      const link = document.createElement("a");
      link.download = "One-Free-Hug-For-Kuhu.png";
      link.href = c.toDataURL("image/png");
      link.click();
      this.toast("Coupon saved as PNG.");
    }

    replayAll() {
      StorageManager.clear();
      this.state.lockTaps = 0;
      this.state.memoriesOpened.clear();
      this.state.promisesUnlocked.clear();
      this.state.wishText = "";

      document.querySelectorAll(".tap-dot").forEach((d) => d.classList.remove("is-filled"));
      document.getElementById("heartLockBtn").classList.remove("is-unlocked");
      document.getElementById("lockActionHint").classList.remove("is-hidden");
      document.getElementById("lockStatusText").textContent = "Tap to unlock my heart (0 / 3)";
      document.getElementById("holdSecretText").textContent = "";

      document.querySelectorAll(".memory-card").forEach((c) => {
        c.classList.remove("is-flipped");
        c.setAttribute("aria-pressed", "false");
      });
      document.getElementById("memoryNextBtn").classList.add("is-hidden");

      document.getElementById("truthEnvelopeBtn").classList.remove("is-open");
      document.getElementById("truthTapHint").classList.remove("is-hidden");
      document.getElementById("truthNextBtn").classList.add("is-hidden");

      this.renderPromises();
      this.vault.reset();
      this.stars.reset();
      this.letter.reset();
      this.particles.setPetals(false);

      document.getElementById("wishInput").value = "";
      document.getElementById("wishCharCount").textContent = "0 / 600";
      document.getElementById("wishDoneBox").classList.add("is-hidden");
      document.getElementById("wishNextBtn").classList.add("is-hidden");

      document.getElementById("responseResult").classList.add("is-hidden");
      document.querySelectorAll(".response-btn").forEach((b) => b.classList.remove("is-selected"));
      document.getElementById("giftBoxBtn").classList.remove("is-open");
      document.getElementById("couponCard").classList.add("is-hidden");
      document.getElementById("giftHint").textContent = "Tap the box to unwrap";

      this.audio.playChime(523.25, 0.35);
      this.goToStage(1, "circle");
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    new ExperienceController();
  });
})();
