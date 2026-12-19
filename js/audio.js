// Web Audio player for hitsounds, applause, fail sounds, and interactive canvas playback.
// Uses AudioContext + GainNode with fallback <audio> element for formats decodeAudioData rejects.

export class AudioPlayer {
  constructor() {
    this.ctx = null;
    this.gain = null;
    this.volume = 0.6;
    this.currentKey = null;
    this.currentSource = null;
    this.currentBuffer = null;
    this.currentAudioEl = null;
    this.currentUrl = null;
    this.startTime = 0;
    this.pauseOffset = 0;
    this.rafId = null;
    this.callbacks = {};
    this.bufferCache = new WeakMap();
    this.playToken = 0;
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.gain = this.ctx.createGain();
      this.gain.gain.value = this.volume;
      this.gain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.gain) {
      this.gain.gain.value = this.volume;
    }
    if (this.currentAudioEl) {
      this.currentAudioEl.volume = this.volume;
    }
  }

  async decodeBlob(blob) {
    if (this.bufferCache.has(blob)) {
      return this.bufferCache.get(blob);
    }
    const ctx = this.ensureContext();
    const ab = await blob.arrayBuffer();
    const buf = await ctx.decodeAudioData(ab.slice(0));
    this.bufferCache.set(blob, buf);
    return buf;
  }

  async playOneShot(blob) {
    if (!blob) return;
    try {
      const buf = await this.decodeBlob(blob);
      const ctx = this.ensureContext();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.gain);
      src.start(0);
    } catch {
      const url = URL.createObjectURL(blob);
      const el = new Audio(url);
      el.volume = this.volume;
      el.onended = () => URL.revokeObjectURL(url);
      el.play().catch(() => URL.revokeObjectURL(url));
    }
  }

  async playBlob(key, blob, callbacks = {}, opts = {}) {
    const restart = opts.restart !== false;
    if (!restart && this.currentKey === key && this.isPlaying()) {
      this.stop();
      return false;
    }
    this.stop();
    const token = ++this.playToken;
    this.currentKey = key;
    this.callbacks = callbacks;

    try {
      const buf = await this.decodeBlob(blob);
      if (token !== this.playToken) return false;
      this.currentBuffer = buf;
      this._startBufferAt(0);
      return true;
    } catch {
      if (token !== this.playToken) return false;
      // Fallback HTMLAudioElement
      const url = URL.createObjectURL(blob);
      const el = new Audio(url);
      el.volume = this.volume;
      this.currentUrl = url;
      this.currentAudioEl = el;
      el.ontimeupdate = () => {
        if (token === this.playToken && this.callbacks.onProgress && el.duration) {
          this.callbacks.onProgress(el.currentTime / el.duration, el.currentTime, el.duration);
        }
      };
      el.onended = () => {
        if (token === this.playToken) {
          const cb = this.callbacks.onEnded;
          this.stop();
          if (cb) cb();
        }
      };
      await el.play().catch(() => {});
      if (token !== this.playToken) {
        el.pause();
        if (this.currentAudioEl === el) {
          this.currentAudioEl = null;
        }
        if (this.currentUrl === url) {
          this.currentUrl = null;
        }
        URL.revokeObjectURL(url);
        return false;
      }
      return true;
    }
  }

  _startBufferAt(offsetSec) {
    const ctx = this.ensureContext();
    if (this.currentSource) {
      try { this.currentSource.stop(); } catch {}
      this.currentSource.disconnect();
    }
    const src = ctx.createBufferSource();
    src.buffer = this.currentBuffer;
    src.connect(this.gain);
    this.currentSource = src;
    this.startTime = ctx.currentTime - offsetSec;
    this.pauseOffset = offsetSec;

    const myKey = this.currentKey;
    const duration = this.currentBuffer.duration || 0.01;
    src.onended = () => {
      if (this.currentSource === src && this.currentKey === myKey) {
        const cb = this.callbacks.onEnded;
        this.stop();
        if (cb) cb();
      }
    };
    src.start(0, Math.max(0, Math.min(duration - 0.001, offsetSec)));

    const tick = () => {
      if (!this.currentSource || this.currentKey !== myKey) return;
      const elapsed = Math.min(duration, ctx.currentTime - this.startTime);
      if (this.callbacks.onProgress) {
        this.callbacks.onProgress(elapsed / duration, elapsed, duration);
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  seek(fraction) {
    const f = Math.max(0, Math.min(1, Number(fraction) || 0));
    if (this.currentBuffer && this.currentSource) {
      const target = f * this.currentBuffer.duration;
      this._startBufferAt(target);
    } else if (this.currentAudioEl && this.currentAudioEl.duration) {
      this.currentAudioEl.currentTime = f * this.currentAudioEl.duration;
    }
  }

  isPlaying() {
    return Boolean(this.currentSource || (this.currentAudioEl && !this.currentAudioEl.paused));
  }

  stop() {
    this.playToken++;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.currentSource) {
      const src = this.currentSource;
      this.currentSource = null;
      src.onended = null;
      try { src.stop(); } catch {}
      src.disconnect();
    }
    if (this.currentAudioEl) {
      this.currentAudioEl.pause();
      this.currentAudioEl.ontimeupdate = null;
      this.currentAudioEl.onended = null;
      this.currentAudioEl = null;
    }
    if (this.currentUrl) {
      URL.revokeObjectURL(this.currentUrl);
      this.currentUrl = null;
    }
    this.currentBuffer = null;
    this.currentKey = null;
    this.callbacks = {};
  }
}
