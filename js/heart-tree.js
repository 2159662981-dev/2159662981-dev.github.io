/* ============================================================
   圣诞爱心树 · 核心（无依赖，Canvas 2D 插画风）
   - 场景坐标 420×560；三层松枝 + 树干 + 雪地 + 星星 + 灯串 + 挂球
   - 头像原图裁成一颗爱心挂饰（红丝带蝴蝶结挂在树枝上，轻轻摇晃）
   - 三种氛围：暖金松 / 雪夜蓝 / 莓果红
   - 揭晓动画：树出现 → 爱心从上方落到树上 → 灯串逐颗点亮 → 星星亮起
   - Scene：逐帧舞台；renderPoster：1080×1440 海报
   ============================================================ */
(function (global) {
  "use strict";

  var SW = 420, SH = 560, CX = 210, TAU = Math.PI * 2;

  // ---------- 工具 ----------
  function hash(a, b, seed) {
    var h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(seed | 0, 2246822519)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function strHash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smoothstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function easeOutCubic(t) { t = 1 - t; return 1 - t * t * t; }
  function easeOutBack(t) { var c1 = 1.70158, c3 = c1 + 1; t -= 1; return 1 + c3 * t * t * t + c1 * t * t; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function rgbCss(c, a) {
    var r = c[0] | 0, g = c[1] | 0, b = c[2] | 0;
    return a === undefined ? "rgb(" + r + "," + g + "," + b + ")" : "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ---------- 三种氛围 ----------
  var MOODS = [
    {
      name: "暖金松",
      glow: [255, 178, 96],
      tree: { hi: "#40905c", light: "#2c7852", mid: "#1d5c3f", dark: "#13422e", deep: "#0c3022" },
      star: ["#fff3c0", "#ffd166", "#f0a53c"],
      bulb: [[255, 214, 128], [255, 242, 204], [255, 160, 96], [255, 214, 128], [255, 242, 204]],
      heartRim: ["#ffb7a0", "#ff7365", "#c93a3f", "#8e1f2a"],
      ribbon: ["#ffa294", "#ea4f52", "#a8242c"],
      heartGlow: [255, 136, 108],
      mound: ["#f7f2e5", "#ccd2df"],
      wire: "rgba(10,32,24,0.55)"
    },
    {
      name: "雪夜蓝",
      glow: [130, 178, 255],
      tree: { hi: "#3d93a0", light: "#257283", mid: "#175467", dark: "#0f3c4e", deep: "#0a2c3c" },
      star: ["#ffffff", "#e3efff", "#a9c8f5"],
      bulb: [[186, 228, 255], [242, 249, 255], [206, 210, 255], [186, 228, 255], [242, 249, 255]],
      heartRim: ["#ffffff", "#cddbf2", "#8c9fc4", "#5a6f97"],
      ribbon: ["#e6edf9", "#a9bcdf", "#6f84ad"],
      heartGlow: [150, 192, 255],
      mound: ["#f6f8fc", "#c4d1e8"],
      wire: "rgba(6,24,38,0.6)"
    },
    {
      name: "莓果红",
      glow: [255, 132, 148],
      tree: { hi: "#5e8e57", light: "#427249", mid: "#2e583a", dark: "#1e3f2b", deep: "#132b1e" },
      star: ["#fff1d0", "#ffd28f", "#f2a55c"],
      bulb: [[255, 180, 198], [255, 236, 205], [255, 122, 142], [255, 180, 198], [255, 236, 206]],
      heartRim: ["#ffe3a3", "#f2b95c", "#c9852e", "#8f5a1c"],
      ribbon: ["#ffb3be", "#f26c82", "#b93a52"],
      heartGlow: [255, 146, 154],
      mound: ["#f9f3f0", "#d6cbd8"],
      wire: "rgba(10,30,22,0.55)"
    }
  ];
  var MOOD_COUNT = MOODS.length;

  // 爱心挂饰的几何（场景坐标）：外接框 + 丝带挂点
  var HEART = { x: 117, y: 196, w: 186, h: 170.655, pivotX: 210, pivotY: 158, bowX: 210, bowY: 211 };
  var STAR = { x: CX, y: 96, R: 27, r: 12 };
  // 松枝四层：顶、底、半宽、扇贝数（从下往上画，上层压住下层）
  var TIERS = [
    { top: 122, bottom: 198, hw: 58, n: 5 },
    { top: 172, bottom: 252, hw: 92, n: 6 },
    { top: 226, bottom: 308, hw: 124, n: 7 },
    { top: 280, bottom: 362, hw: 148, n: 8 }
  ];
  var SCALLOP = 13;
  var SWAGS = [
    { x0: 96, x1: 324, y0: 342, sag: 18, n: 10 },
    { x0: 164, x1: 256, y0: 184, sag: 9, n: 4, ts: [0.07, 0.33, 0.67, 0.93] }
  ];
  var BAUBLES = [
    { x: 108, y: 300, r: 8, c: [226, 84, 80] },
    { x: 312, y: 298, r: 8, c: [246, 196, 96] },
    { x: 176, y: 160, r: 5.8, c: [250, 236, 206] },
    { x: 244, y: 160, r: 5.8, c: [226, 84, 80] }
  ];

  // ---------- 爱心路径（归一化到 100×100 的框）----------
  function heartSub(ctx) {
    ctx.moveTo(50, 95.875);
    ctx.lineTo(42.75, 89.275);
    ctx.bezierCurveTo(17, 65.925, 0, 50.525, 0, 31.625);
    ctx.bezierCurveTo(0, 16.225, 12.1, 4.125, 27.5, 4.125);
    ctx.bezierCurveTo(36.2, 4.125, 44.55, 8.175, 50, 14.575);
    ctx.bezierCurveTo(55.45, 8.175, 63.8, 4.125, 72.5, 4.125);
    ctx.bezierCurveTo(87.9, 4.125, 100, 16.225, 100, 31.625);
    ctx.bezierCurveTo(100, 50.525, 83, 65.925, 57.25, 89.275);
    ctx.closePath();
  }
  function heartPath(ctx, x, y, w, h) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w / 100, h / 100);
    ctx.beginPath();
    heartSub(ctx);
    ctx.restore();
  }

  // ---------- 数据来源 ----------
  /**
   * 把裁好的正方形头像缩到 512×512，并做一次温和的自动曝光（暗图提亮、过曝压一点），
   * 只做约 65% 的强度，保留原图的感觉。失败时返回 null，渲染时直接用原图。
   */
  function preparePhoto(img, rect) {
    try {
      var S = 512, i;
      var c = document.createElement("canvas");
      c.width = S; c.height = S;
      var x = c.getContext("2d");
      // 多步减半缩小，避免大图一步缩到 512 产生锯齿
      var cur = img, sx = rect.x, sy = rect.y, sw = rect.w, sh = rect.h, guard = 0;
      while (sw > S * 2 && guard < 8) {
        var nw = Math.ceil(sw / 2), nh = Math.ceil(sh / 2);
        var t = document.createElement("canvas");
        t.width = nw; t.height = nh;
        var tx = t.getContext("2d");
        tx.imageSmoothingEnabled = true; tx.imageSmoothingQuality = "high";
        tx.drawImage(cur, sx, sy, sw, sh, 0, 0, nw, nh);
        cur = t; sx = 0; sy = 0; sw = nw; sh = nh; guard++;
      }
      x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
      x.drawImage(cur, sx, sy, sw, sh, 0, 0, S, S);

      var id = x.getImageData(0, 0, S, S), d = id.data, n = d.length;
      var hist = new Uint32Array(256), lum;
      for (i = 0; i < n; i += 4) {
        lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) | 0;
        hist[lum]++;
      }
      var tail = (n / 4) * 0.02, acc = 0, lo = 0, hi = 255;
      for (i = 0; i < 256; i++) { acc += hist[i]; if (acc >= tail) { lo = i; break; } }
      acc = 0;
      for (i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= tail) { hi = i; break; } }
      if (hi - lo < 40) { lo = 0; hi = 255; }
      var kk = 0.65, tLo = 26, tHi = 230;
      var sFull = (tHi - tLo) / Math.max(1, hi - lo);
      var a = (1 - kk) + kk * sFull;
      var b = kk * (tLo - sFull * lo);
      var lut = new Uint8ClampedArray(256);
      for (i = 0; i < 256; i++) lut[i] = clamp(Math.round(a * i + b), 0, 255);
      for (i = 0; i < n; i += 4) {
        d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]];
      }
      x.putImageData(id, 0, 0);
      return c;
    } catch (e) {
      return null;
    }
  }

  /** 头像 → 爱心内容。rect 为正方形裁切区（图片像素坐标） */
  function sourceFromImage(img, rect) {
    var side = Math.min(rect.w, rect.h);
    var sq = { x: rect.x, y: rect.y, w: side, h: side };
    return { kind: "photo", img: img, rect: sq, prepared: preparePhoto(img, sq) };
  }
  /** 名字模式：用名字的哈希挑一组底色 + 名字前两个字 */
  function sourceFromName(name) {
    var s = String(name || "圣");
    return { kind: "name", name: s, seed: strHash(s) };
  }

  function swagY(sw, t) { return sw.y0 + sw.sag * 4 * t * (1 - t); }

  function buildBulbs(mood) {
    var list = [], i, t;
    for (i = 0; i < SWAGS[0].n; i++) {
      t = i / (SWAGS[0].n - 1);
      list.push({ x: SWAGS[0].x0 + (SWAGS[0].x1 - SWAGS[0].x0) * t, y: swagY(SWAGS[0], t) + 2 });
    }
    for (i = 0; i < SWAGS[1].n; i++) {
      t = SWAGS[1].ts[i];
      list.push({ x: SWAGS[1].x0 + (SWAGS[1].x1 - SWAGS[1].x0) * t, y: swagY(SWAGS[1], t) + 2 });
    }
    var order = list.slice().sort(function (a, b) {
      var da = Math.abs(a.x - CX) + (a.y > 300 ? 0 : 70);
      var db = Math.abs(b.x - CX) + (b.y > 300 ? 0 : 70);
      return da - db;
    });
    for (i = 0; i < order.length; i++) {
      order[i].order = i;
      order[i].phase = hash(i, 3, 11) * TAU;
      order[i].color = mood.bulb[i % mood.bulb.length];
    }
    return list;
  }

  function makeModel(source, mood) {
    mood = ((mood % MOOD_COUNT) + MOOD_COUNT) % MOOD_COUNT;
    return { source: source, mood: mood, bulbs: buildBulbs(MOODS[mood]) };
  }

  // ---------- 静态景物：雪地、灯线、树干、松枝、挂球 ----------
  function tierPath(ctx, cx, top, bottom, hw, n, depth) {
    var h = bottom - top;
    ctx.beginPath();
    ctx.moveTo(cx, top);
    ctx.bezierCurveTo(cx + hw * 0.26, top + h * 0.28, cx + hw * 0.84, top + h * 0.60, cx + hw, bottom);
    var step = (hw * 2) / n;
    for (var i = 0; i < n; i++) {
      var x0 = cx + hw - i * step, x1 = x0 - step;
      ctx.quadraticCurveTo((x0 + x1) / 2, bottom + depth * 2, x1, bottom);
    }
    ctx.bezierCurveTo(cx - hw * 0.84, top + h * 0.60, cx - hw * 0.26, top + h * 0.28, cx, top);
    ctx.closePath();
  }

  function drawMound(ctx, mood) {
    var mg = ctx.createLinearGradient(0, 400, 0, 458);
    mg.addColorStop(0, mood.mound[0]); mg.addColorStop(1, mood.mound[1]);
    ctx.fillStyle = mg;
    ctx.beginPath(); ctx.ellipse(CX, 430, 176, 27, 0, 0, TAU); ctx.fill();
    // 树在雪地上的影子
    var sg = ctx.createRadialGradient(CX, 430, 6, CX, 430, 128);
    sg.addColorStop(0, "rgba(8,22,30,0.30)"); sg.addColorStop(1, "rgba(8,22,30,0)");
    ctx.save(); ctx.translate(CX, 430); ctx.scale(1, 0.11);
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(0, 0, 128, 0, TAU); ctx.fill();
    ctx.restore();
    // 雪面反光
    ctx.fillStyle = "rgba(255,255,255,0.42)";
    ctx.beginPath(); ctx.ellipse(CX - 96, 418, 26, 4.5, -0.08, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(CX + 92, 420, 18, 3.4, 0.08, 0, TAU); ctx.fill();
  }

  function drawTrunk(ctx) {
    var tg = ctx.createLinearGradient(196, 0, 224, 0);
    tg.addColorStop(0, "#6b4226"); tg.addColorStop(0.45, "#8a5a34"); tg.addColorStop(1, "#553220");
    ctx.fillStyle = tg;
    roundRect(ctx, 196, 348, 28, 76, 9);
    ctx.fill();
    ctx.strokeStyle = "rgba(40,22,12,0.35)"; ctx.lineWidth = 2; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(206, 380); ctx.lineTo(205, 402); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(215, 376); ctx.lineTo(216, 396); ctx.stroke();
  }

  function drawTiers(ctx, mood) {
    for (var i = TIERS.length - 1; i >= 0; i--) {
      var T = TIERS[i], h = T.bottom - T.top;
      // 这一层投在下一层上的影子
      ctx.save(); ctx.translate(0, 9);
      tierPath(ctx, CX, T.top, T.bottom, T.hw, T.n, SCALLOP);
      ctx.fillStyle = "rgba(4,20,16,0.28)"; ctx.fill();
      ctx.restore();
      // 松枝本体
      var g = ctx.createLinearGradient(0, T.top, 0, T.bottom + SCALLOP + 4);
      g.addColorStop(0, mood.tree.hi);
      g.addColorStop(0.30, mood.tree.light);
      g.addColorStop(0.72, mood.tree.mid);
      g.addColorStop(1, mood.tree.dark);
      tierPath(ctx, CX, T.top, T.bottom, T.hw, T.n, SCALLOP);
      ctx.fillStyle = g; ctx.fill();
      // 左上受光
      var hl = ctx.createRadialGradient(CX - T.hw * 0.34, T.top + h * 0.44, 4, CX - T.hw * 0.34, T.top + h * 0.44, T.hw * 0.95);
      hl.addColorStop(0, "rgba(255,255,224,0.15)"); hl.addColorStop(1, "rgba(255,255,224,0)");
      tierPath(ctx, CX, T.top, T.bottom, T.hw, T.n, SCALLOP);
      ctx.fillStyle = hl; ctx.fill();
      // 枝头薄雪：沿松枝两侧边缘挂一道奶油色的雪线
      ctx.save();
      ctx.strokeStyle = "rgba(248,244,232,0.56)"; ctx.lineWidth = 4.2; ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(CX, T.top + 1);
      ctx.bezierCurveTo(CX + T.hw * 0.26, T.top + h * 0.28, CX + T.hw * 0.84, T.top + h * 0.60, CX + T.hw, T.bottom - 1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(CX, T.top + 1);
      ctx.bezierCurveTo(CX - T.hw * 0.26, T.top + h * 0.28, CX - T.hw * 0.84, T.top + h * 0.60, CX - T.hw, T.bottom - 1);
      ctx.stroke();
      ctx.restore();
      // 枝尖隔一个点一点小雪，避免和灯串混在一起
      var step = (T.hw * 2) / T.n;
      for (var k = 0; k < T.n; k += 2) {
        var tx = CX + T.hw - k * step - step / 2;
        ctx.fillStyle = "rgba(250,247,238,0.8)";
        ctx.beginPath(); ctx.arc(tx, T.bottom + SCALLOP * 0.62, 2.8, 0, TAU); ctx.fill();
      }
    }
    // 树顶尖：小积雪
    ctx.fillStyle = "rgba(250,247,238,0.9)";
    ctx.beginPath(); ctx.ellipse(CX, TIERS[0].top + 4, 11, 5, 0, 0, TAU); ctx.fill();
  }

  function drawSwags(ctx, mood) {
    for (var s = 0; s < SWAGS.length; s++) {
      var sw = SWAGS[s];
      ctx.save();
      ctx.strokeStyle = mood.wire; ctx.lineWidth = 2.1; ctx.lineCap = "round";
      ctx.beginPath();
      for (var i = 0; i <= 24; i++) {
        var t = i / 24, x = sw.x0 + (sw.x1 - sw.x0) * t, y = swagY(sw, t);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }
    // 丝带挂点的小金钩
    ctx.fillStyle = "rgba(255,214,130,0.95)";
    ctx.beginPath(); ctx.arc(HEART.pivotX, HEART.pivotY, 3.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = "rgba(120,70,20,0.5)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(HEART.pivotX, HEART.pivotY, 3.4, 0, TAU); ctx.stroke();
  }

  function drawBaubles(ctx) {
    for (var i = 0; i < BAUBLES.length; i++) {
      var B = BAUBLES[i];
      // 细绳 + 金帽
      ctx.strokeStyle = "rgba(255,222,150,0.5)"; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(B.x, B.y - B.r - 12); ctx.lineTo(B.x, B.y - B.r - 3); ctx.stroke();
      ctx.fillStyle = "#f2c56b";
      ctx.fillRect(B.x - 2.6, B.y - B.r - 4.5, 5.2, 4.2);
      // 球体
      var g = ctx.createRadialGradient(B.x - B.r * 0.35, B.y - B.r * 0.4, B.r * 0.1, B.x, B.y, B.r * 1.12);
      g.addColorStop(0, rgbCss(mix(B.c, [255, 255, 255], 0.6)));
      g.addColorStop(0.45, rgbCss(B.c));
      g.addColorStop(1, rgbCss(mix(B.c, [30, 10, 10], 0.48)));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(B.x, B.y, B.r, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.beginPath(); ctx.arc(B.x - B.r * 0.32, B.y - B.r * 0.36, B.r * 0.2, 0, TAU); ctx.fill();
    }
  }

  // ---------- 动态：灯串、星星 ----------
  function drawBulbs(ctx, model, opt) {
    var t = opt.t, reduced = opt.reduced, time = opt.time, bulbs = model.bulbs;
    for (var i = 0; i < bulbs.length; i++) {
      var b = bulbs[i];
      var ignite = 0.98 + b.order * 0.05;
      var on = reduced ? 1 : smoothstep(ignite, ignite + 0.22, t);
      if (on <= 0) continue;
      var tw = reduced ? 1 : 0.74 + 0.26 * Math.sin(time * 1.9 + b.phase);
      var v = on * tw;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      var gg = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 26);
      gg.addColorStop(0, rgbCss(b.color, (0.56 * v).toFixed(3)));
      gg.addColorStop(0.36, rgbCss(b.color, (0.19 * v).toFixed(3)));
      gg.addColorStop(1, rgbCss(b.color, 0));
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(b.x, b.y, 26, 0, TAU); ctx.fill();
      ctx.restore();
      // 灯头
      ctx.fillStyle = "rgba(16,38,28,0.8)";
      ctx.fillRect(b.x - 3.1, b.y - 8.4, 6.2, 4.6);
      // 灯泡
      var bg = ctx.createRadialGradient(b.x - 1.8, b.y - 1.4, 0.5, b.x, b.y + 1.4, 7.2);
      bg.addColorStop(0, rgbCss(mix(b.color, [255, 255, 255], 0.55), (0.68 + 0.32 * v).toFixed(3)));
      bg.addColorStop(1, rgbCss(b.color, (0.62 + 0.38 * v).toFixed(3)));
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse(b.x, b.y + 1.2, 5.1, 6.4, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(255,252,240," + (0.4 + 0.6 * v).toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(b.x - 1.6, b.y - 1.2, 1.5, 0, TAU); ctx.fill();
    }
  }

  function starPath(ctx, cx, cy, R, r) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var rad = i % 2 === 0 ? R : r, a = -Math.PI / 2 + i * Math.PI / 5;
      var x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawStar(ctx, mood, opt) {
    var t = opt.t, reduced = opt.reduced, time = opt.time;
    var p = reduced ? 1 : clamp((t - 1.05) / 0.34, 0, 1);
    if (p <= 0) return;
    var sc = easeOutBack(p);
    var tw = reduced ? 1 : 0.84 + 0.16 * Math.sin(time * 2.1);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    var gr = ctx.createRadialGradient(STAR.x, STAR.y, 0, STAR.x, STAR.y, 80);
    gr.addColorStop(0, rgbCss(mood.glow, (0.55 * p * tw).toFixed(3)));
    gr.addColorStop(0.45, rgbCss(mood.glow, (0.16 * p * tw).toFixed(3)));
    gr.addColorStop(1, rgbCss(mood.glow, 0));
    ctx.fillStyle = gr; ctx.fillRect(STAR.x - 86, STAR.y - 86, 172, 172);
    ctx.restore();
    ctx.save();
    ctx.translate(STAR.x, STAR.y);
    ctx.scale(sc, sc);
    ctx.rotate(reduced ? 0 : Math.sin(time * 0.7) * 0.06);
    var g = ctx.createLinearGradient(0, -STAR.R, 0, STAR.R);
    g.addColorStop(0, mood.star[0]); g.addColorStop(0.5, mood.star[1]); g.addColorStop(1, mood.star[2]);
    starPath(ctx, 0, 0, STAR.R, STAR.r);
    ctx.fillStyle = g; ctx.strokeStyle = g; ctx.lineWidth = 7; ctx.lineJoin = "round";
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath(); ctx.arc(-4, -5, 3.2, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // ---------- 动态：爱心挂饰 ----------
  var NAME_PALETTES = [
    ["#ff9a6b", "#e2453f", "#9c1c2c"],
    ["#ffe08a", "#f2a53c", "#b8701c"],
    ["#8fe0b0", "#2f9a6a", "#155c42"],
    ["#9cc0ff", "#5478e0", "#2a3f9c"]
  ];
  var SERIF = '"Songti SC","STSong","Noto Serif CJK SC","Source Han Serif SC","SimSun",serif';
  var SANS = '"PingFang SC","HarmonyOS Sans SC","MiSans","Noto Sans CJK SC","Microsoft YaHei",sans-serif';

  function charsOf(s) {
    return Array.from ? Array.from(s) : s.split("");
  }

  function drawNameContent(ctx, name, seed) {
    var pal = NAME_PALETTES[seed % NAME_PALETTES.length];
    var g = ctx.createLinearGradient(HEART.x, HEART.y, HEART.x + HEART.w, HEART.y + HEART.h);
    g.addColorStop(0, pal[0]); g.addColorStop(0.55, pal[1]); g.addColorStop(1, pal[2]);
    ctx.fillStyle = g;
    ctx.fillRect(HEART.x, HEART.y - 14, HEART.w, HEART.h + 28);
    // 斜向浅色条纹
    ctx.save();
    ctx.translate(HEART.x + HEART.w / 2, HEART.y + HEART.h / 2);
    ctx.rotate(-0.5);
    ctx.fillStyle = "rgba(255,255,255,0.09)";
    for (var x = -170; x < 170; x += 34) ctx.fillRect(x, -150, 13, 300);
    ctx.restore();
    // 小星点
    for (var i = 0; i < 10; i++) {
      var px = HEART.x + 22 + hash(i, 1, seed) * (HEART.w - 44);
      var py = HEART.y + 24 + hash(i, 2, seed) * (HEART.h - 58);
      ctx.fillStyle = "rgba(255,255,255," + (0.22 + hash(i, 3, seed) * 0.34).toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(px, py, 1.3 + hash(i, 4, seed) * 1.7, 0, TAU); ctx.fill();
    }
    // 名字前两个字
    var cs = charsOf(String(name)).slice(0, 2);
    var txt = cs.join("");
    var fs = cs.length <= 1 ? 96 : 64;
    ctx.font = "700 " + fs + "px " + SERIF;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(40,10,12,0.3)";
    ctx.fillText(txt, HEART.x + HEART.w / 2 + 2, HEART.y + HEART.h / 2 + 8);
    ctx.fillStyle = "#fff7e6";
    ctx.fillText(txt, HEART.x + HEART.w / 2, HEART.y + HEART.h / 2 + 5);
  }

  function drawHeartContent(ctx, src) {
    var sq = HEART.w;
    var bx = HEART.x, by = HEART.y - (HEART.w - HEART.h) / 2;
    if (src.kind === "photo" && src.img) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      try {
        if (src.prepared) ctx.drawImage(src.prepared, 0, 0, 512, 512, bx, by, sq, sq);
        else ctx.drawImage(src.img, src.rect.x, src.rect.y, src.rect.w, src.rect.h, bx, by, sq, sq);
      } catch (e) {
        drawNameContent(ctx, "圣", 7);
      }
    } else {
      drawNameContent(ctx, src.name || "圣", src.seed || 7);
    }
    // 底部柔和暗角，让头像和边框更贴合
    var v = ctx.createLinearGradient(0, HEART.y + HEART.h * 0.52, 0, HEART.y + HEART.h);
    v.addColorStop(0, "rgba(10,6,16,0)"); v.addColorStop(1, "rgba(10,6,16,0.26)");
    ctx.fillStyle = v;
    ctx.fillRect(HEART.x, HEART.y, HEART.w, HEART.h);
  }

  function drawBow(ctx, x, y, m) {
    var g = ctx.createLinearGradient(x - 34, y - 22, x + 34, y + 16);
    g.addColorStop(0, m.ribbon[0]); g.addColorStop(0.5, m.ribbon[1]); g.addColorStop(1, m.ribbon[2]);
    ctx.fillStyle = g;
    for (var side = -1; side <= 1; side += 2) {
      // 飘带尾巴
      ctx.beginPath();
      ctx.moveTo(x + side * 2, y + 2);
      ctx.bezierCurveTo(x + side * 9, y + 13, x + side * 17, y + 20, x + side * 24, y + 30);
      ctx.lineTo(x + side * 17, y + 31);
      ctx.bezierCurveTo(x + side * 12, y + 22, x + side * 6, y + 13, x + side * 1, y + 7);
      ctx.closePath(); ctx.fill();
      // 蝴蝶结耳朵
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + side * 10, y - 22, x + side * 34, y - 22, x + side * 33, y - 4);
      ctx.bezierCurveTo(x + side * 32, y + 11, x + side * 12, y + 8, x, y);
      ctx.closePath(); ctx.fill();
    }
    // 结
    var kg = ctx.createRadialGradient(x - 2, y - 3, 1, x, y, 9);
    kg.addColorStop(0, "#fff0e8"); kg.addColorStop(0.35, m.ribbon[1]); kg.addColorStop(1, m.ribbon[2]);
    ctx.fillStyle = kg;
    ctx.beginPath(); ctx.ellipse(x, y, 7.6, 6.6, 0, 0, TAU); ctx.fill();
  }

  function drawHeart(ctx, model, opt) {
    var t = opt.t, time = opt.time, reduced = opt.reduced;
    var m = MOODS[model.mood];
    var land = reduced ? 1 : clamp((t - 0.42) / 0.5, 0, 1);
    var dy = (1 - easeOutBack(land)) * -125;
    var appear = clamp(land * 3, 0, 1);
    if (appear <= 0) return;
    var sway = reduced ? 0 : smoothstep(0.95, 1.7, t) * Math.sin(time * 1.25) * 0.045;

    // 爱心背后的光晕
    var cx = HEART.x + HEART.w / 2, cy = HEART.y + HEART.h / 2 + dy;
    var pulse = reduced ? 1 : 0.82 + 0.18 * Math.sin(time * 1.6);
    if (!reduced && t > 0.95) pulse += Math.exp(-3.2 * (t - 0.95)) * 0.9;
    var gl = ctx.createRadialGradient(cx, cy, 10, cx, cy, 140);
    gl.addColorStop(0, rgbCss(m.heartGlow, (0.30 * appear * pulse).toFixed(3)));
    gl.addColorStop(0.5, rgbCss(m.heartGlow, (0.10 * appear * pulse).toFixed(3)));
    gl.addColorStop(1, rgbCss(m.heartGlow, 0));
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = gl; ctx.fillRect(cx - 146, cy - 146, 292, 292);
    ctx.restore();

    ctx.save();
    ctx.translate(HEART.pivotX, HEART.pivotY);
    ctx.rotate(sway);
    ctx.translate(-HEART.pivotX, -HEART.pivotY + dy);
    ctx.globalAlpha = appear;

    // 丝带（挂点到蝴蝶结）
    var rg = ctx.createLinearGradient(0, HEART.pivotY, 0, HEART.bowY);
    rg.addColorStop(0, m.ribbon[0]); rg.addColorStop(1, m.ribbon[1]);
    ctx.strokeStyle = rg; ctx.lineWidth = 5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(HEART.pivotX, HEART.pivotY + 1); ctx.lineTo(HEART.bowX, HEART.bowY - 5); ctx.stroke();

    // 爱心投影
    ctx.fillStyle = "rgba(4,16,14,0.20)";
    for (var s = 3; s >= 1; s--) {
      heartPath(ctx, HEART.x - s * 1.6, HEART.y + s * 5.5, HEART.w + s * 3.2, HEART.h + s * 3.2);
      ctx.fill();
    }
    // 外框底色
    var rimG = ctx.createLinearGradient(HEART.x, HEART.y, HEART.x + HEART.w, HEART.y + HEART.h);
    rimG.addColorStop(0, m.heartRim[0]); rimG.addColorStop(0.42, m.heartRim[1]);
    rimG.addColorStop(0.78, m.heartRim[2]); rimG.addColorStop(1, m.heartRim[3]);
    heartPath(ctx, HEART.x, HEART.y, HEART.w, HEART.h);
    ctx.fillStyle = rimG; ctx.fill();

    // 头像 / 名字
    ctx.save();
    heartPath(ctx, HEART.x, HEART.y, HEART.w, HEART.h);
    ctx.clip();
    drawHeartContent(ctx, model.source);
    // 内框描边（在爱心内侧形成一圈约 8px 的相框）
    heartPath(ctx, HEART.x, HEART.y, HEART.w, HEART.h);
    ctx.strokeStyle = rimG; ctx.lineWidth = 16; ctx.lineJoin = "round"; ctx.stroke();
    // 玻璃高光
    ctx.save();
    ctx.translate(HEART.x + 54, HEART.y + 50); ctx.rotate(-0.52);
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.beginPath(); ctx.ellipse(0, 0, 23, 8.5, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(29, 15, 6, 4, 0, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.restore();

    drawBow(ctx, HEART.bowX, HEART.bowY, m);
    ctx.restore();
  }

  // ---------- 场景（舞台）----------
  function Scene(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.reduced = false;
    try {
      this.reduced = !!(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (e) { /* ignore */ }
    this.snowBack = new global.SnowField(16, { seed: 3, back: true });
    this.snowFront = new global.SnowField(26, { seed: 9, back: false });
    this.bgStars = [];
    for (var i = 0; i < 12; i++) {
      this.bgStars.push({
        x: hash(i, 1, 8) * SW,
        y: 6 + hash(i, 2, 8) * 56,
        r: 0.7 + hash(i, 3, 8) * 0.9,
        phase: hash(i, 4, 8) * TAU
      });
    }
    this.model = null;
    this.revealStart = -1;
    this.instant = true;
    this.groundVisible = true;
    this.sparks = [];
    this.landed = false;
    this.time = 0;
    this._last = 0;
    this._static = null;
    this._staticKey = "";
    this._loop = this._loop.bind(this);

    var self = this;
    this._onResize = function () { self.resize(); };
    if (global.ResizeObserver && canvas.parentElement) {
      this._ro = new ResizeObserver(this._onResize);
      this._ro.observe(canvas.parentElement);
    }
    global.addEventListener("resize", this._onResize);
    this.resize();
    global.requestAnimationFrame(this._loop);
  }

  Scene.prototype.resize = function () {
    var rect = this.canvas.getBoundingClientRect();
    if (!rect.width) return;
    var dpr = Math.min(global.devicePixelRatio || 1, 3);
    var w = Math.round(rect.width * dpr), h = Math.round(w * SH / SW);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this._static = null;
    }
  };

  /**
   * opt.instant    直接完整显示（开场示例树 / 重绘）
   * opt.keepReveal 只换氛围颜色（切 mood），不重播动画
   * opt.ground     是否画雪地（开场示例树不画）
   */
  Scene.prototype.setModel = function (model, opt) {
    opt = opt || {};
    this.model = model;
    this._static = null;
    if (opt.keepReveal) return;
    this.groundVisible = opt.ground !== false;
    this.sparks = [];
    this.landed = false;
    if (opt.instant || this.reduced) {
      this.revealStart = -1;
      this.instant = true;
    } else {
      this.revealStart = this.time;
      this.instant = false;
    }
  };

  Scene.prototype._ensureStatic = function () {
    var cw = this.canvas.width, ch = this.canvas.height;
    var mood = this.model ? this.model.mood : 0;
    var key = cw + "|" + mood + "|" + (this.groundVisible ? 1 : 0) + "|" + (this.instant ? 1 : 0);
    if (this._static && this._staticKey === key) return this._static;
    var c = document.createElement("canvas");
    c.width = cw; c.height = ch;
    var x = c.getContext("2d");
    var k = cw / SW;
    x.setTransform(k, 0, 0, k, 0, 0);
    var m = MOODS[mood];
    // 整体氛围光
    var g = x.createRadialGradient(CX, 300, 20, CX, 300, 260);
    g.addColorStop(0, rgbCss(m.glow, 0.20));
    g.addColorStop(0.55, rgbCss(m.glow, 0.055));
    g.addColorStop(1, rgbCss(m.glow, 0));
    x.fillStyle = g; x.fillRect(0, 0, SW, SH);
    // 地面阴影（开场时也画一点，让树不悬空）
    if (this.groundVisible) drawMound(x, m);
    drawTrunk(x);
    drawTiers(x, m);
    drawSwags(x, m);
    drawBaubles(x);
    this._static = c;
    this._staticKey = key;
    return c;
  };

  Scene.prototype._loop = function (now) {
    global.requestAnimationFrame(this._loop);
    if (document.hidden) { this._last = now; return; }
    var dt = this._last ? Math.min(0.05, (now - this._last) / 1000) : 0.016;
    this._last = now;
    this.time += dt;
    if (!this.reduced) {
      this.snowBack.update(dt);
      this.snowFront.update(dt);
      for (var i = this.sparks.length - 1; i >= 0; i--) {
        var s = this.sparks[i];
        s.life -= dt;
        if (s.life <= 0) { this.sparks.splice(i, 1); continue; }
        s.x += s.vx * dt; s.vy += 55 * dt; s.y += s.vy * dt; s.rot += s.vr * dt;
      }
    }
    this.draw();
  };

  Scene.prototype._burst = function (x, y, n, m, spread) {
    var cols = [m.heartGlow, [255, 224, 150], [255, 176, 190], [255, 246, 232]];
    spread = spread || 1;
    for (var i = 0; i < n; i++) {
      var ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.7;
      var sp = (34 + Math.random() * 96) * spread;
      var life = 0.9 + Math.random() * 0.7;
      this.sparks.push({
        x: x + (Math.random() - 0.5) * 30, y: y + (Math.random() - 0.5) * 20,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 18,
        life: life, max: life,
        size: 5 + Math.random() * 8,
        rot: (Math.random() - 0.5) * 0.9, vr: (Math.random() - 0.5) * 1.6,
        color: cols[Math.floor(Math.random() * cols.length)]
      });
    }
  };

  Scene.prototype.draw = function () {
    var ctx = this.ctx, cw = this.canvas.width;
    if (!cw) return;
    var k = cw / SW, time = this.time, reduced = this.reduced, i;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, cw, cw * SH / SW);
    ctx.setTransform(k, 0, 0, k, 0, 0);

    ctx.drawImage(this._ensureStatic(), 0, 0, SW, SH);

    // 天空的小星点
    for (i = 0; i < this.bgStars.length; i++) {
      var st = this.bgStars[i];
      var a = reduced ? 0.34 : 0.15 + 0.27 * (0.5 + 0.5 * Math.sin(time * 0.9 + st.phase));
      ctx.fillStyle = "rgba(214,226,255," + a.toFixed(3) + ")";
      ctx.fillRect(st.x, st.y, st.r, st.r);
    }

    this.snowBack.draw(ctx);

    if (this.model) {
      var t = this.instant ? 99 : Math.max(0, time - this.revealStart);
      var m = MOODS[this.model.mood];
      if (!this.instant && !reduced && !this.landed && t >= 0.95) {
        this.landed = true;
        this._burst(CX, 270, 16, m, 1.15);
      }
      drawBulbs(ctx, this.model, { t: t, reduced: reduced, time: time });
      drawStar(ctx, m, { t: t, reduced: reduced, time: time });
      drawHeart(ctx, this.model, { t: t, reduced: reduced, time: time });
    }

    this.snowFront.draw(ctx);
    this._drawSparks(ctx);
  };

  Scene.prototype._drawSparks = function (ctx) {
    if (!this.sparks.length) return;
    for (var i = 0; i < this.sparks.length; i++) {
      var s = this.sparks[i], a = clamp(s.life / s.max, 0, 1);
      var grow = easeOutCubic(clamp((1 - a) * 3.5, 0, 1));
      var sz = s.size * (0.5 + 0.5 * grow);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      heartPath(ctx, -sz / 2, -sz * 0.47, sz, sz * 0.94);
      ctx.fillStyle = rgbCss(s.color, (0.92 * Math.min(1, a * 1.8)).toFixed(3));
      ctx.fill();
      ctx.restore();
    }
  };

  /** 舞台坐标（420×560 设计单位）点了一下：落在树附近就冒一圈小爱心 */
  Scene.prototype.tapAt = function (x, y) {
    if (!this.model) return false;
    if (x < 44 || x > 376 || y < 52 || y > 462) return false;
    if (this.reduced) return true;
    this._burst(x, y, 12, MOODS[this.model.mood], 0.9);
    return true;
  };

  // ---------- 海报（1080×1440）----------
  function spacedText(ctx, text, cx, y, spacing) {
    var i, w = 0, ws = [];
    for (i = 0; i < text.length; i++) { ws.push(ctx.measureText(text[i]).width); w += ws[i]; }
    w += spacing * (text.length - 1);
    var x = cx - w / 2;
    ctx.textAlign = "left";
    for (i = 0; i < text.length; i++) {
      ctx.fillText(text[i], x, y);
      x += ws[i] + spacing;
    }
  }

  function wrapCJK(ctx, text, maxW) {
    var lines = [], cur = "", i, ch;
    var closing = "，。！？、；：）】」』”’…";
    for (i = 0; i < text.length; i++) {
      ch = text[i];
      if (ch === "\n") { lines.push(cur); cur = ""; continue; }
      if (cur && ctx.measureText(cur + ch).width > maxW) {
        if (closing.indexOf(ch) !== -1) { lines.push(cur + ch); cur = ""; continue; }
        lines.push(cur);
        cur = ch;
      } else {
        cur += ch;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  /** 行数不变的前提下把每行尽量排匀，避免最后一行只剩一两个字 */
  function wrapBalanced(ctx, text, maxW) {
    var lines = wrapCJK(ctx, text, maxW);
    if (lines.length < 2) return lines;
    var lo = maxW * 0.5, hi = maxW, best = lines;
    for (var i = 0; i < 12; i++) {
      var mid = (lo + hi) / 2;
      var l = wrapCJK(ctx, text, mid);
      if (l.length <= lines.length) { best = l; hi = mid; } else { lo = mid; }
    }
    return best;
  }

  function renderPoster(model, opts) {
    opts = opts || {};
    var W = 1080, H = 1440, i;
    var m = MOODS[model.mood];
    var c = document.createElement("canvas");
    c.width = W; c.height = H;
    var ctx = c.getContext("2d");

    // 背景
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#081326"); g.addColorStop(0.42, "#0f2140");
    g.addColorStop(0.78, "#182b4a"); g.addColorStop(1, "#1c2a44");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var rg = ctx.createRadialGradient(540, 560, 40, 540, 560, 620);
    rg.addColorStop(0, rgbCss(m.glow, 0.26));
    rg.addColorStop(0.55, rgbCss(m.glow, 0.07));
    rg.addColorStop(1, rgbCss(m.glow, 0));
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);

    // 星点与雪点
    for (i = 0; i < 90; i++) {
      var sx = hash(i, 1, 17) * W, sy = hash(i, 2, 17) * H * 0.72;
      var sr = 0.8 + hash(i, 3, 17) * 2.0, sa = 0.1 + hash(i, 4, 17) * 0.42;
      ctx.fillStyle = "rgba(222,232,255," + sa.toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, TAU); ctx.fill();
    }

    // 金色细边框
    roundRect(ctx, 30, 30, W - 60, H - 60, 34);
    ctx.strokeStyle = "rgba(244,201,105,0.26)"; ctx.lineWidth = 2; ctx.stroke();

    // 顶部英文
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f4c869"; ctx.font = "600 30px " + SANS;
    spacedText(ctx, "MERRY CHRISTMAS", 540, 98, 7);
    ctx.fillStyle = "rgba(246,231,200,0.55)"; ctx.font = "500 23px " + SANS;
    spacedText(ctx, "· " + (opts.year || "2026") + " ·", 540, 144, 5);

    // 整棵树 + 爱心
    var s = 1.55;
    ctx.save();
    ctx.translate(540 - CX * s, 138);
    ctx.scale(s, s);
    drawMound(ctx, m);
    drawTrunk(ctx);
    drawTiers(ctx, m);
    drawSwags(ctx, m);
    drawBaubles(ctx);
    drawBulbs(ctx, model, { t: 99, reduced: true, time: 0 });
    drawStar(ctx, m, { t: 99, reduced: true, time: 0 });
    drawHeart(ctx, model, { t: 99, reduced: true, time: 0 });
    ctx.restore();

    ctx.textBaseline = "middle";
    ctx.textAlign = "center";

    // 祝福标题
    var name = String(opts.name || "").trim();
    var head = name ? "亲爱的" + name + "，圣诞快乐。" : "圣诞快乐。";
    var hSize = head.length > 12 ? 44 : 54;
    ctx.fillStyle = "#fff6e2";
    ctx.font = "700 " + hSize + "px " + SERIF;
    ctx.fillText(head, 540, 914);

    // 祝福语
    var line = String(opts.line || "");
    ctx.font = "500 38px " + SANS;
    ctx.fillStyle = "#efe2ca";
    var lines = wrapBalanced(ctx, line, 830);
    var y = 1006, lh = 64;
    for (i = 0; i < lines.length; i++) { ctx.fillText(lines[i], 540, y); y += lh; }

    // 落款
    ctx.font = "500 34px " + SANS;
    ctx.fillStyle = "#f2c56b";
    ctx.textAlign = "right";
    ctx.fillText(String(opts.sender || ""), 962, y + 26);

    // 底部小字
    ctx.textAlign = "center";
    ctx.font = "400 23px " + SANS;
    ctx.fillStyle = "rgba(246,231,200,0.4)";
    ctx.fillText("头像仅在本机处理 · 圣诞爱心树", 540, 1384);

    return c;
  }

  global.HeartTree = {
    SW: SW, SH: SH, CX: CX,
    MOODS: MOODS, MOOD_COUNT: MOOD_COUNT,
    HEART: HEART,
    sourceFromImage: sourceFromImage,
    sourceFromName: sourceFromName,
    makeModel: makeModel,
    renderPoster: renderPoster,
    Scene: Scene
  };
})(window);
