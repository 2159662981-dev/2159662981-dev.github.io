/* ============================================================
   圣诞像素树 · 核心（无依赖）
   - 29 × 33 的树形网格：三层树冠 + 树干 + 树顶星星 + 雪地
   - sourceFromImage：把裁好的头像采样成 29×33 的像素网格，自动色阶 + 锐化
   - sourceFromName：按名字哈希生成一棵图案树
   - colorize：三条色带（松绿星灯 / 奶油金松 / 原色挂灯）
   - Scene：舞台 Canvas 的逐帧绘制（生长、亮灯、星星、雪花、点树星光）
   - renderPoster：1080×1440 海报
   ============================================================ */
(function (global) {
  "use strict";

  var COLS = 29, ROWS = 33, CX = 14;
  var SW = 420, SH = 560, CELL = 12;
  var GX = (SW - COLS * CELL) / 2; // 36
  var GY = 40;
  var TAU = Math.PI * 2;

  var TIER_START = [5, 11, 19];
  var TIERS = [
    [0, 1, 1, 2, 2, 3, 3, 4],
    [2, 3, 3, 4, 5, 5, 6, 6, 7, 8],
    [4, 5, 6, 7, 8, 9, 10, 11, 12, 13]
  ];
  // 树顶的四角小星（行, 列），中心在 (2, 14)
  var STAR_CELLS = [
    [0, 14],
    [1, 13], [1, 14], [1, 15],
    [2, 11], [2, 12], [2, 13], [2, 14], [2, 15], [2, 16], [2, 17],
    [3, 13], [3, 14], [3, 15],
    [4, 14]
  ];

  // ---------- 小工具 ----------
  function hash2(a, b, seed) {
    var h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(seed | 0, 2246822519)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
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
  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ---------- 一、树形网格 ----------
  var _geom = null;
  function buildGeometry() {
    if (_geom) return _geom;
    var N = COLS * ROWS;
    var kind = new Uint8Array(N); // 0 空 / 1 树冠 / 2 树干 / 3 雪地 / 4 星星
    var edge = new Uint8Array(N); // 树冠每行最外侧的格子
    var cap = new Uint8Array(N);  // 朝上露出来的格子（积雪）
    var hw = new Int8Array(ROWS);
    hw.fill(-1);
    var t, i, r, c, d, idx;

    for (t = 0; t < TIERS.length; t++) {
      var rows = TIERS[t];
      for (i = 0; i < rows.length; i++) {
        r = TIER_START[t] + i;
        if (rows[i] > hw[r]) hw[r] = rows[i];
      }
    }
    for (r = 0; r < ROWS; r++) {
      if (hw[r] < 0) continue;
      for (c = 0; c < COLS; c++) {
        d = Math.abs(c - CX);
        if (d <= hw[r]) {
          idx = r * COLS + c;
          kind[idx] = 1;
          if (d === hw[r]) edge[idx] = 1;
        }
      }
    }
    for (i = 0; i < STAR_CELLS.length; i++) {
      kind[STAR_CELLS[i][0] * COLS + STAR_CELLS[i][1]] = 4;
    }
    // 树干 rows 29..31, cols 12..16
    for (r = 29; r <= 31; r++) for (c = CX - 2; c <= CX + 2; c++) kind[r * COLS + c] = 2;
    // 雪地：最底一行整行 + 倒数第二行环绕树干的雪堆
    for (c = 0; c < COLS; c++) {
      kind[32 * COLS + c] = 3;
      if (c <= 11 || c >= 17) kind[31 * COLS + c] = 3;
    }
    // 积雪：正上方是空的树冠格子
    for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
      idx = r * COLS + c;
      if (kind[idx] !== 1) continue;
      if (r > 0 && kind[(r - 1) * COLS + c] === 0) cap[idx] = 1;
    }

    _geom = { kind: kind, edge: edge, cap: cap, hw: hw };
    return _geom;
  }

  // ---------- 二、装饰位置（小灯、挂球）----------
  function inFace(r, c) { return r >= 8 && r <= 23 && c >= 9 && c <= 19; }

  function buildDecor(geom) {
    var kind = geom.kind, hw = geom.hw, cap = geom.cap;
    var r, c, i, d, idx, k, j;
    var LIGHT_COLS = [[255, 210, 122], [255, 210, 122], [255, 142, 106], [255, 242, 204], [255, 210, 122], [255, 142, 106]];

    // 小灯：优先放在树冠每行最外侧（像挂在小枝尖上），其次往里一格
    var pool = [];
    for (r = 8; r < 29; r++) {
      for (c = 0; c < COLS; c++) {
        idx = r * COLS + c;
        if (kind[idx] !== 1 || inFace(r, c)) continue;
        d = Math.abs(c - CX);
        var isEdge = d === hw[r], isInner = d === hw[r] - 1;
        if (!isEdge && !isInner) continue;
        pool.push({
          r: r, c: c,
          h: hash2(r, c, 41) + (isInner ? 0.18 : 0) + (cap[idx] ? 0.3 : 0)
        });
      }
    }
    pool.sort(function (a, b) { return a.h - b.h; });
    var lights = [];
    for (k = 0; k < pool.length && lights.length < 18; k++) {
      var p = pool[k], bad = false;
      for (j = 0; j < lights.length; j++) {
        if (Math.abs(lights[j].r - p.r) <= 1 && Math.abs(lights[j].c - p.c) <= 2) { bad = true; break; }
      }
      if (bad) continue;
      lights.push({
        r: p.r, c: p.c,
        color: LIGHT_COLS[Math.floor(hash2(p.r, p.c, 77) * LIGHT_COLS.length) % LIGHT_COLS.length],
        phase: hash2(p.r, p.c, 13) * TAU
      });
    }
    lights.sort(function (a, b) { return a.r - b.r || a.c - b.c; });

    // 挂球：树冠下半部分、离中心稍远、避开脸和小灯
    var bpool = [];
    for (r = 12; r < 29; r++) {
      for (c = 0; c < COLS; c++) {
        idx = r * COLS + c;
        if (kind[idx] !== 1 || inFace(r, c) || cap[idx]) continue;
        d = Math.abs(c - CX);
        if (d < 5 || d > hw[r] - 1) continue;
        var near = false;
        for (j = 0; j < lights.length; j++) {
          if (Math.abs(lights[j].r - r) <= 2 && Math.abs(lights[j].c - c) <= 2) { near = true; break; }
        }
        if (near) continue;
        bpool.push({ r: r, c: c, h: hash2(r, c, 91) });
      }
    }
    bpool.sort(function (a, b) { return a.h - b.h; });
    var balls = [];
    var BALL_COLS = [[224, 82, 76], [242, 184, 75], [246, 226, 179], [224, 82, 76], [242, 184, 75], [224, 82, 76]];
    for (k = 0; k < bpool.length && balls.length < 6; k++) {
      var q = bpool[k], bad2 = false;
      for (j = 0; j < balls.length; j++) {
        if (Math.abs(balls[j].r - q.r) <= 1 && Math.abs(balls[j].c - q.c) <= 1) { bad2 = true; break; }
      }
      if (bad2) continue;
      balls.push({ r: q.r, c: q.c, color: BALL_COLS[balls.length % BALL_COLS.length] });
    }
    return { lights: lights, balls: balls };
  }

  // ---------- 三、采样：头像 → 29×33 网格 ----------
  /** 多步减半缩小，避免大图一步缩到 29px 产生锯齿 */
  function downsample(img, rx, ry, rw, rh, tw, th) {
    var cur = img, sx = rx, sy = ry, sw = rw, sh = rh, guard = 0;
    while ((sw > tw * 2 || sh > th * 2) && guard < 10) {
      var nw = Math.max(tw, Math.ceil(sw / 2)), nh = Math.max(th, Math.ceil(sh / 2));
      var cv = document.createElement("canvas");
      cv.width = nw; cv.height = nh;
      var x = cv.getContext("2d");
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = "high";
      x.drawImage(cur, sx, sy, sw, sh, 0, 0, nw, nh);
      cur = cv; sx = 0; sy = 0; sw = nw; sh = nh; guard++;
    }
    var out = document.createElement("canvas");
    out.width = tw; out.height = th;
    var ox = out.getContext("2d");
    ox.imageSmoothingEnabled = true;
    ox.imageSmoothingQuality = "high";
    ox.drawImage(cur, sx, sy, sw, sh, 0, 0, tw, th);
    return ox.getImageData(0, 0, tw, th).data;
  }

  /**
   * @param {HTMLImageElement} img 已加载的图片
   * @param {{x:number,y:number,w:number,h:number}} rect 裁切区域（图片像素坐标，宽高比 29:33）
   * @returns source：t（0..1 明暗，已色阶+锐化）、l（原始亮度）、rgb
   */
  function sourceFromImage(img, rect) {
    var geom = buildGeometry(), N = COLS * ROWS, i;
    var data = downsample(img, rect.x, rect.y, rect.w, rect.h, COLS, ROWS);
    var rgb = new Float32Array(N * 3), lum = new Float32Array(N);
    for (i = 0; i < N; i++) {
      var r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
      rgb[i * 3] = r; rgb[i * 3 + 1] = g; rgb[i * 3 + 2] = b;
      lum[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    }
    // 只在树形范围内统计亮度分位，自动色阶
    var vals = [];
    for (i = 0; i < N; i++) if (geom.kind[i] === 1) vals.push(lum[i]);
    vals.sort(function (a, b) { return a - b; });
    var lo = vals[Math.floor(vals.length * 0.03)], hi = vals[Math.floor(vals.length * 0.97)];
    if (hi - lo < 0.06) { lo = Math.max(0, lo - 0.18); hi = Math.min(1, hi + 0.18); }
    if (hi - lo < 0.06) { lo = 0; hi = 1; }
    var t0 = new Float32Array(N);
    for (i = 0; i < N; i++) t0[i] = clamp((lum[i] - lo) / (hi - lo), 0, 1);

    // 3×3 反锐化遮罩，保住眼睛眉毛这些在小网格里最容易糊掉的细节
    var t = new Float32Array(N);
    for (var rr = 0; rr < ROWS; rr++) {
      for (var cc = 0; cc < COLS; cc++) {
        var idx = rr * COLS + cc, sum = 0, cnt = 0;
        for (var dy = -1; dy <= 1; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            var r2 = rr + dy, c2 = cc + dx;
            if (r2 < 0 || r2 >= ROWS || c2 < 0 || c2 >= COLS) continue;
            sum += t0[r2 * COLS + c2]; cnt++;
          }
        }
        var sharp = t0[idx] + 0.85 * (t0[idx] - sum / cnt);
        t[idx] = clamp((sharp - 0.5) * 1.05 + 0.52, 0, 1);
      }
    }
    return { t: t, l: lum, rgb: rgb, kind: "photo" };
  }

  function strHash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  /** 名字模式：用名字的哈希生成斜向彩带图案 */
  function sourceFromName(name) {
    var seed = strHash(String(name || "xmas")), N = COLS * ROWS;
    var t = new Float32Array(N), l = new Float32Array(N), rgb = new Float32Array(N * 3);
    var p1 = (seed % 628) / 100, p2 = ((seed >>> 8) % 628) / 100;
    var pal = [[224, 84, 76], [244, 196, 104], [58, 140, 92], [250, 236, 204], [244, 160, 84], [120, 190, 120]];
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var i = r * COLS + c, v = hash2(c, r, seed);
        var val = 0.54 + 0.28 * Math.sin(r * 0.60 + c * 0.24 + p1) + 0.14 * (v - 0.5) + 0.10 * Math.sin((c + r) * 0.34 + p2);
        val = clamp(val, 0.08, 0.96);
        t[i] = val;
        var band = Math.floor((r * 0.56 + c * 0.44 + p1 * 3) / 2.1);
        var col = pal[((band % pal.length) + pal.length) % pal.length];
        var sh = 0.5 + 0.6 * val;
        rgb[i * 3] = clamp(col[0] * sh, 0, 255);
        rgb[i * 3 + 1] = clamp(col[1] * sh, 0, 255);
        rgb[i * 3 + 2] = clamp(col[2] * sh, 0, 255);
        l[i] = (0.2126 * rgb[i * 3] + 0.7152 * rgb[i * 3 + 1] + 0.0722 * rgb[i * 3 + 2]) / 255;
      }
    }
    return { t: t, l: l, rgb: rgb, kind: "name" };
  }

  // ---------- 四、调色 ----------
  var RAMP_POS = [0, 0.18, 0.38, 0.58, 0.76, 0.9, 1];
  var RAMPS = [
    // 0 · 松绿星灯：深松绿 → 松针绿 → 嫩绿 → 奶油金高光
    [[7, 30, 26], [12, 52, 38], [22, 84, 50], [44, 128, 68], [118, 180, 96], [226, 222, 142], [255, 236, 176]],
    // 1 · 奶油金松：深棕 → 焦糖 → 琥珀 → 奶油白
    [[40, 22, 14], [84, 46, 22], [146, 86, 36], [204, 138, 58], [238, 186, 96], [252, 222, 156], [255, 246, 224]]
  ];
  var SNOW_RGB = [243, 238, 224];
  var PINE_RGB = [24, 92, 58];

  function rampAt(ramp, t) {
    for (var i = 1; i < RAMP_POS.length; i++) {
      if (t <= RAMP_POS[i]) {
        var a = ramp[i - 1], b = ramp[i];
        var f = (t - RAMP_POS[i - 1]) / (RAMP_POS[i] - RAMP_POS[i - 1]);
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
      }
    }
    return ramp[ramp.length - 1];
  }

  var FILTER_COUNT = 3;

  function colorize(source, filter) {
    var geom = buildGeometry(), kind = geom.kind, edge = geom.edge, cap = geom.cap;
    var N = COLS * ROWS, out = new Uint8ClampedArray(N * 3), i;
    filter = ((filter % FILTER_COUNT) + FILTER_COUNT) % FILTER_COUNT;
    for (i = 0; i < N; i++) {
      if (kind[i] !== 1) continue;
      var t = source.t[i], col;
      if (filter === 2) {
        // 原色挂灯：保留头像原色，按目标明暗校正，提饱和、暖色调，树冠外缘染松针绿
        var l = source.l[i], r = source.rgb[i * 3], g = source.rgb[i * 3 + 1], b = source.rgb[i * 3 + 2];
        var gray = 0.299 * r + 0.587 * g + 0.114 * b;
        var dr = (t - l) * 255;
        col = [
          gray + (r - gray) * 1.18 + dr * 1.02 + t * 6,
          gray + (g - gray) * 1.18 + dr * 0.98 + t * 2,
          gray + (b - gray) * 1.18 + dr * 0.86
        ];
        if (edge[i]) col = mix(col, PINE_RGB, 0.5);
      } else {
        col = rampAt(RAMPS[filter], t);
        if (edge[i]) col = mix(col, [16, 64, 44], 0.22); // 外缘略压暗，树形更立体
      }
      if (cap[i]) col = mix(col, SNOW_RGB, 0.8);
      out[i * 3] = clamp(col[0], 0, 255);
      out[i * 3 + 1] = clamp(col[1], 0, 255);
      out[i * 3 + 2] = clamp(col[2], 0, 255);
    }
    return out;
  }

  function makeModel(source, filter) {
    var geom = buildGeometry(), decor = buildDecor(geom);
    filter = ((filter % FILTER_COUNT) + FILTER_COUNT) % FILTER_COUNT;
    return {
      source: source,
      filter: filter,
      colors: colorize(source, filter),
      lights: decor.lights,
      balls: decor.balls
    };
  }

  // ---------- 五、绘制 ----------
  function growDelay(r) {
    return ((28 - r) / 23) * 0.52;
  }

  /** 树冠 + 树干 + 雪地（逐格画，带从下往上「长出来」的动画） */
  function drawCells(ctx, geom, model, opt) {
    var kind = geom.kind, t = opt.t, grow = opt.grow;
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var i = r * COLS + c, k = kind[i];
        if (k === 0 || k === 4) continue;
        if (k === 3 && opt.hideGround) continue;
        var sc = 1;
        if (grow && k !== 3) {
          var delay = growDelay(r) + hash2(c, r, 5) * 0.07;
          var p = clamp((t - delay) / 0.32, 0, 1);
          if (p <= 0) continue;
          sc = 0.3 + 0.7 * easeOutCubic(p);
        }
        var col;
        if (k === 1) {
          col = [model.colors[i * 3], model.colors[i * 3 + 1], model.colors[i * 3 + 2]];
        } else if (k === 2) {
          col = c < CX ? [72, 43, 26] : c === CX ? [96, 58, 34] : [64, 38, 23];
        } else {
          col = r === 32 ? [227, 219, 203] : [246, 241, 228];
          if (hash2(c, r, 3) > 0.86) col = mix(col, [255, 255, 255], 0.4);
        }
        var size = CELL * sc, x = GX + c * CELL + (CELL - size) / 2, y = GY + r * CELL + (CELL - size) / 2;
        if (sc === 1) size += 0.6; // 防止相邻格子之间露缝
        ctx.fillStyle = rgbCss(col);
        ctx.fillRect(x, y, size, size);
      }
    }
  }

  function drawBalls(ctx, model, opt) {
    var t = opt.t, grow = opt.grow;
    for (var i = 0; i < model.balls.length; i++) {
      var B = model.balls[i];
      var p = grow ? clamp((t - growDelay(B.r) - 0.14) / 0.25, 0, 1) : 1;
      if (p <= 0) continue;
      var cx = GX + (B.c + 0.5) * CELL, cy = GY + (B.r + 0.5) * CELL, rad = CELL * 0.56 * p;
      var g = ctx.createRadialGradient(cx - rad * 0.35, cy - rad * 0.4, rad * 0.1, cx, cy, rad * 1.1);
      g.addColorStop(0, rgbCss(mix(B.color, [255, 255, 255], 0.55)));
      g.addColorStop(0.45, rgbCss(B.color));
      g.addColorStop(1, rgbCss(mix(B.color, [30, 10, 10], 0.45)));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255," + (0.75 * p).toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(cx - rad * 0.32, cy - rad * 0.36, rad * 0.2, 0, TAU); ctx.fill();
      // 小挂帽
      ctx.fillStyle = "rgba(255,214,130," + (0.85 * p).toFixed(3) + ")";
      ctx.fillRect(cx - 1.4, cy - rad - 2.2, 2.8, 2.6);
    }
  }

  function drawLights(ctx, model, opt) {
    var t = opt.t, reduced = opt.reduced, time = opt.time;
    for (var i = 0; i < model.lights.length; i++) {
      var L = model.lights[i];
      var ignite = 0.56 + i * 0.038;
      var on = reduced ? 1 : smoothstep(ignite, ignite + 0.22, t);
      if (on <= 0) continue;
      var tw = reduced ? 1 : 0.74 + 0.26 * Math.sin(time * 1.9 + L.phase);
      var b = on * tw;
      var cx = GX + (L.c + 0.5) * CELL, cy = GY + (L.r + 0.5) * CELL;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      var gg = ctx.createRadialGradient(cx, cy, 0, cx, cy, CELL * 2.1);
      gg.addColorStop(0, rgbCss(L.color, (0.6 * b).toFixed(3)));
      gg.addColorStop(0.36, rgbCss(L.color, (0.2 * b).toFixed(3)));
      gg.addColorStop(1, rgbCss(L.color, 0));
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(cx, cy, CELL * 2.1, 0, TAU); ctx.fill();
      ctx.restore();
      // 灯泡本体
      ctx.fillStyle = rgbCss(mix(L.color, [255, 255, 255], 0.22), (0.6 + 0.4 * b).toFixed(3));
      ctx.beginPath(); ctx.arc(cx, cy, CELL * 0.34, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(255,252,240," + (0.45 + 0.55 * b).toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(cx - CELL * 0.07, cy - CELL * 0.08, CELL * 0.11, 0, TAU); ctx.fill();
    }
  }

  function drawStar(ctx, opt) {
    var t = opt.t, reduced = opt.reduced, time = opt.time;
    var p = reduced ? 1 : clamp((t - 0.95) / 0.30, 0, 1);
    if (p <= 0) return;
    var sc = easeOutBack(p);
    var cx = GX + (CX + 0.5) * CELL, cy = GY + 2.5 * CELL;
    var tw = reduced ? 1 : 0.84 + 0.16 * Math.sin(time * 2.2);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    var gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, 66);
    gr.addColorStop(0, "rgba(255,220,130," + (0.55 * p * tw).toFixed(3) + ")");
    gr.addColorStop(0.4, "rgba(255,180,90," + (0.17 * p * tw).toFixed(3) + ")");
    gr.addColorStop(1, "rgba(255,180,90,0)");
    ctx.fillStyle = gr;
    ctx.fillRect(cx - 70, cy - 70, 140, 140);
    ctx.restore();
    for (var i = 0; i < STAR_CELLS.length; i++) {
      var r = STAR_CELLS[i][0], c = STAR_CELLS[i][1];
      var dist = Math.abs(c - CX) + Math.abs(r - 2);
      var col = dist === 0 ? [255, 250, 225] : dist <= 1 ? [255, 228, 150] : [247, 178, 74];
      var size = CELL * sc + 0.6;
      var x = cx + (c - CX - 0.5) * CELL * sc, y = cy + (r - 2 - 0.5) * CELL * sc;
      ctx.globalAlpha = 0.85 + 0.15 * p * tw;
      ctx.fillStyle = rgbCss(mix(col, [255, 255, 240], 1 - p));
      ctx.fillRect(x, y, size, size);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- 六、舞台场景 ----------
  function Scene(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.geom = buildGeometry();
    this.reduced = false;
    try {
      this.reduced = !!(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (e) { /* ignore */ }
    this.snowBack = new global.SnowField(16, { seed: 3, back: true });
    this.snowFront = new global.SnowField(26, { seed: 9, back: false });
    this.bgStars = [];
    for (var i = 0; i < 18; i++) {
      this.bgStars.push({
        x: hash2(i, 1, 8) * SW,
        y: 8 + hash2(i, 2, 8) * 260,
        r: 0.6 + hash2(i, 3, 8) * 0.9,
        phase: hash2(i, 4, 8) * TAU
      });
    }
    this.model = null;
    this.revealStart = -1;
    this.instant = true;
    this.groundVisible = true;
    this.sparks = [];
    this.time = 0;
    this._last = 0;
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
    }
  };

  /**
   * opt.instant    直接完整显示（开场示例树 / 重绘）
   * opt.keepReveal 只换颜色（切滤镜），不重播生长动画
   */
  Scene.prototype.setModel = function (model, opt) {
    opt = opt || {};
    this.model = model;
    if (opt.keepReveal) return;
    this.groundVisible = opt.ground !== false;
    this.sparks = [];
    if (opt.instant || this.reduced) {
      this.revealStart = -1;
      this.instant = true;
    } else {
      this.revealStart = this.time;
      this.instant = false;
    }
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
        s.x += s.vx * dt; s.vy += 130 * dt; s.y += s.vy * dt; s.rot += s.vr * dt;
      }
    }
    this.draw();
  };

  Scene.prototype.draw = function () {
    var ctx = this.ctx, cw = this.canvas.width;
    if (!cw) return;
    var k = cw / SW, time = this.time, reduced = this.reduced, i;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, SW, SH);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    // 远处的小星点
    for (i = 0; i < this.bgStars.length; i++) {
      var s = this.bgStars[i];
      var a = reduced ? 0.32 : 0.15 + 0.27 * (0.5 + 0.5 * Math.sin(time * 0.9 + s.phase));
      ctx.fillStyle = "rgba(214,226,255," + a.toFixed(3) + ")";
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    // 树后的暖光
    var glow = ctx.createRadialGradient(210, 320, 20, 210, 320, 240);
    glow.addColorStop(0, "rgba(255,176,96,0.16)");
    glow.addColorStop(0.5, "rgba(255,150,80,0.06)");
    glow.addColorStop(1, "rgba(255,150,80,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, SW, SH);

    this.snowBack.draw(ctx);

    if (this.model) {
      var t = this.instant ? 99 : Math.max(0, time - this.revealStart);
      var grow = !this.instant;
      drawCells(ctx, this.geom, this.model, { t: t, grow: grow, hideGround: !this.groundVisible });
      drawBalls(ctx, this.model, { t: t, grow: grow });
      drawLights(ctx, this.model, { t: t, reduced: reduced, time: time });
      drawStar(ctx, { t: t, reduced: reduced, time: time });
    }

    this.snowFront.draw(ctx);
    this._drawSparks(ctx);
  };

  Scene.prototype._drawSparks = function (ctx) {
    if (!this.sparks.length) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (var i = 0; i < this.sparks.length; i++) {
      var s = this.sparks[i], a = clamp(s.life / s.max, 0, 1), sz = s.size * (0.4 + 0.6 * a);
      ctx.fillStyle = "rgba(" + s.color[0] + "," + s.color[1] + "," + s.color[2] + "," + (0.9 * a).toFixed(3) + ")";
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.fillRect(-sz, -sz * 0.28, sz * 2, sz * 0.56);
      ctx.fillRect(-sz * 0.28, -sz, sz * 0.56, sz * 2);
      ctx.restore();
    }
    ctx.restore();
  };

  /** 舞台坐标（420×560 设计单位）点了一下：落在树上就炸一小簇星光 */
  Scene.prototype.tapAt = function (x, y) {
    if (!this.model) return false;
    if (x < GX || x > GX + COLS * CELL || y < GY || y > GY + ROWS * CELL) return false;
    if (this.reduced) return true;
    var cols = [[255, 232, 163], [255, 210, 122], [255, 246, 225], [255, 142, 106]];
    for (var i = 0; i < 18; i++) {
      var ang = Math.random() * TAU, sp = 30 + Math.random() * 110, life = 0.7 + Math.random() * 0.6;
      this.sparks.push({
        x: x, y: y,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 50,
        life: life, max: life,
        size: 1.6 + Math.random() * 2.2,
        rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 6,
        color: cols[Math.floor(Math.random() * cols.length)]
      });
    }
    return true;
  };

  // ---------- 七、海报（1080×1440）----------
  var SANS = '"PingFang SC","HarmonyOS Sans SC","MiSans","Noto Sans CJK SC","Microsoft YaHei",sans-serif';
  var SERIF = '"Songti SC","STSong","Noto Serif CJK SC","Source Han Serif SC","SimSun",serif';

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
    var c = document.createElement("canvas");
    c.width = W; c.height = H;
    var ctx = c.getContext("2d");

    // 背景
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#081326"); g.addColorStop(0.42, "#0f2140");
    g.addColorStop(0.78, "#182b4a"); g.addColorStop(1, "#1c2a44");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var rg = ctx.createRadialGradient(540, 560, 40, 540, 560, 600);
    rg.addColorStop(0, "rgba(255,172,92,0.26)");
    rg.addColorStop(0.55, "rgba(255,150,80,0.07)");
    rg.addColorStop(1, "rgba(255,150,80,0)");
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);

    // 星点与雪点
    for (i = 0; i < 90; i++) {
      var sx = hash2(i, 1, 17) * W, sy = hash2(i, 2, 17) * H * 0.72;
      var sr = 0.8 + hash2(i, 3, 17) * 2.0, sa = 0.1 + hash2(i, 4, 17) * 0.42;
      ctx.fillStyle = "rgba(222,232,255," + sa.toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, TAU); ctx.fill();
    }

    // 金色细边框
    roundRectPath(ctx, 30, 30, W - 60, H - 60, 34);
    ctx.strokeStyle = "rgba(244,201,105,0.26)"; ctx.lineWidth = 2; ctx.stroke();

    // 顶部英文
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f4c869"; ctx.font = "600 30px " + SANS;
    spacedText(ctx, "MERRY CHRISTMAS", 540, 98, 7);
    ctx.fillStyle = "rgba(246,231,200,0.55)"; ctx.font = "500 23px " + SANS;
    spacedText(ctx, "· " + (opts.year || "2026") + " ·", 540, 144, 5);

    // 雪地柔光
    ctx.save();
    ctx.translate(540, 848); ctx.scale(1, 0.2);
    var sg = ctx.createRadialGradient(0, 0, 20, 0, 0, 460);
    sg.addColorStop(0, "rgba(225,232,250,0.20)"); sg.addColorStop(1, "rgba(225,232,250,0)");
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(0, 0, 460, 0, TAU); ctx.fill();
    ctx.restore();

    // 像素圣诞树
    var s = 1.55;
    ctx.save();
    ctx.translate(540 - 210 * s, 166);
    ctx.scale(s, s);
    drawCells(ctx, buildGeometry(), model, { t: 99, grow: false });
    drawBalls(ctx, model, { t: 99, grow: false });
    drawLights(ctx, model, { t: 99, reduced: true, time: 0 });
    drawStar(ctx, { t: 99, reduced: true, time: 0 });
    ctx.restore();

    ctx.textBaseline = "middle";
    ctx.textAlign = "center";

    // 祝福标题
    var name = String(opts.name || "").trim();
    var head = name ? "亲爱的" + name + "，圣诞快乐。" : "圣诞快乐。";
    var hSize = head.length > 12 ? 44 : 54;
    ctx.fillStyle = "#fff6e2";
    ctx.font = "700 " + hSize + "px " + SERIF;
    ctx.fillText(head, 540, 912);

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
    ctx.fillText("头像仅在本机处理 · 圣诞像素树", 540, 1384);

    return c;
  }

  global.PixelTree = {
    COLS: COLS, ROWS: ROWS, SW: SW, SH: SH, GX: GX, GY: GY, CELL: CELL,
    FILTER_COUNT: FILTER_COUNT,
    buildGeometry: buildGeometry,
    sourceFromImage: sourceFromImage,
    sourceFromName: sourceFromName,
    makeModel: makeModel,
    colorize: colorize,
    renderPoster: renderPoster,
    Scene: Scene
  };
})(window);
