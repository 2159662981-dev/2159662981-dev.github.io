/* 圣诞像素树 · 轻量雪花粒子（无依赖，场景坐标 420×560） */
(function (global) {
  "use strict";

  function hash(i, k, seed) {
    var h = (Math.imul(i + 1, 374761393) + Math.imul(k, 668265263) + Math.imul(seed, 2246822519)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function SnowField(count, opts) {
    opts = opts || {};
    var seed = opts.seed || 1;
    this.back = !!opts.back;
    this.t = 0;
    this.flakes = [];
    for (var i = 0; i < count; i++) {
      var h1 = hash(i, 1, seed), h2 = hash(i, 2, seed), h3 = hash(i, 3, seed), h4 = hash(i, 4, seed);
      this.flakes.push({
        x: h1 * 440 - 10,
        y: h2 * 580 - 10,
        r: this.back ? 0.6 + h3 * 0.9 : 1.0 + h3 * 1.5,
        vy: this.back ? 7 + h4 * 7 : 15 + h4 * 14,
        amp: 5 + h1 * 11,
        w: 0.35 + h2 * 0.65,
        phase: h3 * 6.2832,
        vx: (h4 > 0.5 ? 1 : -1) * (2 + h2 * 4),
        alpha: this.back ? 0.18 + h4 * 0.22 : 0.42 + h4 * 0.42
      });
    }
  }

  SnowField.prototype.update = function (dt) {
    this.t += dt;
    for (var i = 0; i < this.flakes.length; i++) {
      var f = this.flakes[i];
      f.y += f.vy * dt;
      f.x += f.vx * dt;
      if (f.y > 575) {
        f.y = -8;
        f.x = hash(i, 9, Math.floor(this.t) + 1) * 440 - 10;
      }
      if (f.x < -14) f.x += 448;
      else if (f.x > 434) f.x -= 448;
    }
  };

  SnowField.prototype.draw = function (ctx) {
    for (var i = 0; i < this.flakes.length; i++) {
      var f = this.flakes[i];
      var x = f.x + Math.sin(f.phase + this.t * f.w * 2) * f.amp;
      ctx.fillStyle = "rgba(240,245,255," + f.alpha.toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(x, f.y, f.r, 0, 6.2832);
      ctx.fill();
    }
  };

  global.SnowField = SnowField;
})(window);
