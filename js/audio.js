/* 圣诞像素树 · 八音盒 Jingle Bells + 点树音效（WebAudio 合成，无音频文件、无版权素材） */
(function (global) {
  "use strict";

  var STORE_KEY = "xmas-tree-muted";

  // 八音盒音色用的旋律（Jingle Bells 副歌，1857 年公有领域），[midi 音高, 拍数]
  var BEAT = 0.5;
  var MELODY = [
    [76, 1], [76, 1], [76, 1.5], [76, 1], [76, 1], [76, 1.5],
    [76, 1], [79, 1], [84, 1], [86, 1], [88, 3],
    [89, 1], [89, 1], [89, 1.5], [89, 1], [88, 1], [88, 1], [88, 1.5],
    [88, 1], [86, 1], [86, 1], [88, 1], [86, 1], [91, 3]
  ];
  var REST_BEATS = 1.5;
  var LOOP_SECONDS = (MELODY.reduce(function (s, n) { return s + n[1]; }, 0) + REST_BEATS) * BEAT;
  var PENTATONIC = [76, 79, 81, 84, 86, 88];

  function midiToHz(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  function XmasAudio() {
    this.ctx = null;
    this.master = null;
    this.muted = this._readMuted();
    this.playing = false;
    this.loopAt = 0;
    this._timer = null;
  }

  XmasAudio.prototype._readMuted = function () {
    try {
      return global.localStorage.getItem(STORE_KEY) === "1";
    } catch (e) {
      return false;
    }
  };

  XmasAudio.prototype.isMuted = function () {
    return this.muted;
  };

  /** 必须在用户手势（click / touch）里调用，浏览器才允许出声。可重复调用。 */
  XmasAudio.prototype.unlock = function () {
    if (this.ctx) {
      if (this.ctx.state === "suspended" && this.ctx.resume) this.ctx.resume().catch(function () {});
      return;
    }
    try {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.ctx.destination);
      if (this.ctx.state === "suspended" && this.ctx.resume) this.ctx.resume().catch(function () {});
      this._startMusic();
    } catch (e) {
      this.ctx = null;
      this.master = null;
    }
  };

  XmasAudio.prototype._bell = function (midi, when, dur, gain) {
    var ctx = this.ctx;
    if (!ctx) return;
    var f = midiToHz(midi);
    var decay = Math.max(0.85, Math.min(1.9, dur * 1.7));
    var g = ctx.createGain();
    g.connect(this.master);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(gain, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, when + decay);
    // 八音盒的“音齿”泛音：基频 + 2 倍 + 3 倍 + 4 倍（略微失谐，听起来更像金属片）
    var parts = [[1, 1, "sine"], [2.0, 0.26, "sine"], [3.01, 0.1, "sine"], [4.03, 0.05, "sine"]];
    for (var i = 0; i < parts.length; i++) {
      var o = ctx.createOscillator();
      var pg = ctx.createGain();
      o.type = parts[i][2];
      o.frequency.value = f * parts[i][0];
      pg.gain.value = parts[i][1];
      o.connect(pg);
      pg.connect(g);
      o.start(when);
      o.stop(when + decay + 0.05);
    }
  };

  XmasAudio.prototype._scheduleLoop = function (startAt) {
    var t = startAt;
    for (var i = 0; i < MELODY.length; i++) {
      var m = MELODY[i][0], beats = MELODY[i][1];
      this._bell(m, t, beats * BEAT, 0.062);
      t += beats * BEAT;
    }
  };

  XmasAudio.prototype._startMusic = function () {
    if (this.playing || !this.ctx) return;
    this.playing = true;
    this.loopAt = this.ctx.currentTime + 0.3;
    this._scheduleLoop(this.loopAt);
    var self = this;
    this._timer = global.setInterval(function () {
      if (!self.ctx) return;
      var now = self.ctx.currentTime;
      while (self.loopAt + LOOP_SECONDS - 0.3 <= now) {
        self.loopAt += LOOP_SECONDS;
        self._scheduleLoop(self.loopAt);
      }
    }, 400);
  };

  /** 点一下树：随机五声音阶的一声八音盒单音 */
  XmasAudio.prototype.chime = function () {
    if (!this.ctx || !this.master || this.muted) return;
    try {
      var m = PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)];
      this._bell(m, this.ctx.currentTime + 0.01, 0.5, 0.11);
    } catch (e) { /* 静默降级 */ }
  };

  XmasAudio.prototype.setMuted = function (muted) {
    this.muted = !!muted;
    try {
      global.localStorage.setItem(STORE_KEY, this.muted ? "1" : "0");
    } catch (e) { /* 无痕模式等 */ }
    if (this.master && this.ctx) {
      try {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.04);
      } catch (e) {
        this.master.gain.value = this.muted ? 0 : 1;
      }
    }
  };

  global.ChristmasAudio = XmasAudio;
})(window);
