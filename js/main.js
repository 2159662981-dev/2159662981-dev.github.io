/* 圣诞像素树 · 页面交互（状态机：开场 → 裁切 → 过渡 → 揭晓 → 海报） */
(function () {
  "use strict";

  var PT = window.PixelTree;
  var COLS = PT.COLS, ROWS = PT.ROWS, SW = PT.SW, SH = PT.SH;

  // ---------- 配置（js/config.js 可改）----------
  var DEFAULTS = {
    year: "2026",
    sender: "—— 一个惦记你的人",
    lines: ["愿你今年的辛苦都有着落，愿你惦记的人都平安。"]
  };
  var cfg = {};
  for (var key in DEFAULTS) cfg[key] = DEFAULTS[key];
  var userCfg = window.CHRISTMAS_CONFIG || {};
  if (userCfg.year) cfg.year = String(userCfg.year);
  if (userCfg.sender) cfg.sender = String(userCfg.sender);
  if (Object.prototype.toString.call(userCfg.lines) === "[object Array]") {
    var goodLines = userCfg.lines.filter(function (s) { return typeof s === "string" && s.trim(); });
    if (goodLines.length) cfg.lines = goodLines;
  }

  // ---------- DOM ----------
  function $(id) { return document.getElementById(id); }
  var canvas = $("scene"), stage = $("stage");
  var muteBtn = $("muteBtn");
  var introOverlay = $("introOverlay"), cropOverlay = $("cropOverlay"), transOverlay = $("transOverlay");
  var tapHint = $("tapHint");
  var cropBox = $("cropBox"), cropImg = $("cropImg"), maskPath = $("maskPath"), zoom = $("zoom");
  var transEmoji = $("transEmoji"), transText = $("transText");
  var fileInput = $("fileInput");
  var dockIntro = $("dockIntro"), dockCrop = $("dockCrop"), dockName = $("dockName"), dockReveal = $("dockReveal");
  var pickBtn = $("pickBtn"), nameBtn = $("nameBtn"), introError = $("introError");
  var nameInput = $("nameInput"), growBtn = $("growBtn"), repickBtn = $("repickBtn");
  var nameOnlyInput = $("nameOnlyInput"), nameGrowBtn = $("nameGrowBtn"), nameBackBtn = $("nameBackBtn");
  var greetTitle = $("greetTitle"), greetLine = $("greetLine"), greetSender = $("greetSender");
  var filtersEl = $("filters"), saveBtn = $("saveBtn"), againBtn = $("againBtn");
  var posterModal = $("posterModal"), posterImg = $("posterImg"), posterHint = $("posterHint");
  var closePoster = $("closePoster"), downloadPoster = $("downloadPoster");
  var toastEl = $("toast");

  var audio = new window.ChristmasAudio();
  var scene = new PT.Scene(canvas);
  var reduced = scene.reduced;
  var finePointer = false;
  try { finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches; } catch (e) { /* ignore */ }

  // ---------- 状态 ----------
  var state = "intro";           // intro | crop | trans | reveal
  var srcImage = null;           // 当前选中的头像（HTMLImageElement）
  var cropUrl = null;            // 头像的 objectURL，换图 / 重来时释放
  var crop = { zoom: 1, cx: 0, cy: 0 };
  var currentSource = null, currentModel = null, currentFilter = 0;
  var currentName = "", currentLine = "";
  var transToken = 0, tapHintTimer = 0, posterUrl = null, toastTimer = 0;

  var DEMO_MODEL = PT.makeModel(PT.sourceFromName("Merry Christmas 2026"), 0);

  var TRANS_STEPS = [
    ["😴", "打个小盹…"],
    ["🫧", "洗把脸…"],
    ["🌲", "换上松针绿…"],
    ["✨", "挂上小灯…"],
    ["⭐", "点亮星星…"]
  ];

  // ---------- 小工具 ----------
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function pickLine() {
    var lines = cfg.lines;
    return lines[Math.floor(Math.random() * lines.length)];
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 2600);
  }

  function setState(s) {
    state = s;
    document.body.dataset.state = s;
  }

  var PANES = { intro: dockIntro, crop: dockCrop, name: dockName, reveal: dockReveal };
  function showPane(name) {
    for (var k in PANES) PANES[k].hidden = (k !== name);
  }

  function showIntroError(msg) {
    introError.textContent = msg;
    introError.hidden = !msg;
  }

  // ---------- 裁切蒙版（让朋友一眼看到头像的哪部分会变成树）----------
  (function buildMask() {
    var geom = PT.buildGeometry();
    var d = "M0 0H" + COLS + "V" + ROWS + "H0Z";
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        if (geom.kind[r * COLS + c] !== 0) d += "M" + c + " " + r + "h1v1h-1z";
      }
    }
    maskPath.setAttribute("d", d);
  })();

  // ---------- 裁切视图 ----------
  var RATIO = ROWS / COLS;

  function visRect() {
    var w = srcImage.naturalWidth, h = srcImage.naturalHeight;
    var baseW = Math.min(w, h / RATIO);
    var vw = baseW / crop.zoom, vh = vw * RATIO;
    return { x: crop.cx - vw / 2, y: crop.cy - vh / 2, w: vw, h: vh };
  }

  function clampCrop() {
    var w = srcImage.naturalWidth, h = srcImage.naturalHeight;
    var baseW = Math.min(w, h / RATIO);
    var vw = baseW / crop.zoom, vh = vw * RATIO;
    crop.cx = clamp(crop.cx, vw / 2, Math.max(vw / 2, w - vw / 2));
    crop.cy = clamp(crop.cy, vh / 2, Math.max(vh / 2, h - vh / 2));
  }

  function applyCropView() {
    if (!srcImage || cropOverlay.hidden) return;
    var boxW = cropBox.clientWidth;
    if (!boxW) return;
    var r = visRect();
    var k = boxW / r.w;
    cropImg.style.width = (srcImage.naturalWidth * k) + "px";
    cropImg.style.height = (srcImage.naturalHeight * k) + "px";
    cropImg.style.left = (-r.x * k) + "px";
    cropImg.style.top = (-r.y * k) + "px";
  }

  function resetCrop() {
    crop.zoom = 1;
    crop.cx = srcImage.naturalWidth / 2;
    crop.cy = srcImage.naturalHeight / 2;
    clampCrop();
    zoom.value = "100";
  }

  // ---------- 选头像 ----------
  function releaseCropUrl() {
    if (cropUrl) {
      try { URL.revokeObjectURL(cropUrl); } catch (e) { /* ignore */ }
      cropUrl = null;
    }
  }

  function onFilePicked(file) {
    if (!file) return;
    showIntroError("");
    var looksImage = /^image\//.test(file.type || "") || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name || "");
    if (!looksImage) {
      showIntroError("这好像不是一张图片，换一张试试～");
      return;
    }
    var url;
    try { url = URL.createObjectURL(file); } catch (e) {
      showIntroError("读取照片失败了，换一张试试～");
      return;
    }
    var img = new Image();
    img.onload = function () {
      if (!img.naturalWidth || !img.naturalHeight) {
        URL.revokeObjectURL(url);
        showIntroError("这张照片读不出来，换一张试试～");
        return;
      }
      releaseCropUrl();
      srcImage = img;
      cropUrl = url;
      cropImg.src = url;
      resetCrop();
      setState("crop");
      cropOverlay.hidden = false;
      showPane("crop");
      window.requestAnimationFrame(applyCropView);
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      showIntroError("这张照片的格式暂时读不了（比如 HEIC），换成 JPG 或 PNG 再试试～");
    };
    img.src = url;
  }

  // ---------- 过渡动画 ----------
  function startTransition() {
    setState("trans");
    cropOverlay.hidden = true;
    transOverlay.hidden = false;
    tapHint.hidden = true;
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    var i = 0, token = ++transToken;
    transEmoji.textContent = TRANS_STEPS[0][0];
    transText.textContent = TRANS_STEPS[0][1];
    function tick() {
      if (token !== transToken) return;
      i++;
      if (i < TRANS_STEPS.length) {
        transEmoji.textContent = TRANS_STEPS[i][0];
        transText.textContent = TRANS_STEPS[i][1];
        setTimeout(tick, 270);
      } else {
        setTimeout(function () { if (token === transToken) reveal(); }, 400);
      }
    }
    setTimeout(tick, 280);
  }

  // ---------- 揭晓 ----------
  function updateChips() {
    var chips = filtersEl.querySelectorAll(".chip");
    for (var i = 0; i < chips.length; i++) {
      var on = Number(chips[i].getAttribute("data-filter")) === currentFilter;
      chips[i].classList.toggle("is-active", on);
      chips[i].setAttribute("aria-selected", on ? "true" : "false");
    }
  }

  function reveal() {
    transOverlay.hidden = true;
    currentFilter = 0;
    currentLine = pickLine();
    currentModel = PT.makeModel(currentSource, currentFilter);
    setState("reveal");
    scene.setModel(currentModel);
    greetTitle.textContent = currentName ? "亲爱的" + currentName + "，圣诞快乐。" : "圣诞快乐。";
    greetLine.textContent = currentLine;
    greetSender.textContent = cfg.sender;
    updateChips();
    showPane("reveal");
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    tapHint.hidden = false;
    clearTimeout(tapHintTimer);
    tapHintTimer = setTimeout(function () { tapHint.hidden = true; }, 9000);
  }

  function goIntro() {
    transToken++;
    clearTimeout(tapHintTimer);
    releaseCropUrl();
    srcImage = null;
    cropImg.removeAttribute("src");
    currentSource = null;
    currentModel = null;
    currentName = "";
    introError.hidden = true;
    cropOverlay.hidden = true;
    transOverlay.hidden = true;
    tapHint.hidden = true;
    setState("intro");
    scene.setModel(DEMO_MODEL, { instant: true, ground: false });
    showPane("intro");
    nameInput.value = "";
    nameOnlyInput.value = "";
  }

  // ---------- 海报 ----------
  function closePosterModal() {
    posterModal.hidden = true;
    document.documentElement.style.overflow = "";
  }

  function openPosterModal(url) {
    posterImg.src = url;
    downloadPoster.href = url;
    posterHint.textContent = finePointer ? "点击下方按钮下载，或直接右键复制图片" : "长按图片保存，或直接发给朋友";
    downloadPoster.hidden = !finePointer;
    posterModal.hidden = false;
    document.documentElement.style.overflow = "hidden";
    try { closePoster.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }

  function showPosterResult(blob) {
    if (posterUrl) { try { URL.revokeObjectURL(posterUrl); } catch (e) { /* ignore */ } posterUrl = null; }
    if (blob) {
      posterUrl = URL.createObjectURL(blob);
      openPosterModal(posterUrl);
    } else {
      closePosterModal();
      toast("海报没生成成功，直接截个屏吧 🙈");
    }
  }

  function makePoster() {
    if (!currentModel || saveBtn.disabled) return;
    saveBtn.disabled = true;
    var poster;
    try {
      poster = PT.renderPoster(currentModel, {
        name: currentName, line: currentLine, sender: cfg.sender, year: cfg.year
      });
    } catch (e) {
      saveBtn.disabled = false;
      toast("海报没生成成功，直接截个屏吧 🙈");
      return;
    }
    function done() { saveBtn.disabled = false; }
    if (poster.toBlob) {
      try {
        poster.toBlob(function (blob) { done(); showPosterResult(blob); }, "image/jpeg", 0.92);
      } catch (e) {
        done();
        try { openPosterModal(poster.toDataURL("image/jpeg", 0.92)); } catch (e2) { toast("海报没生成成功，直接截个屏吧 🙈"); }
      }
    } else {
      done();
      try { openPosterModal(poster.toDataURL("image/jpeg", 0.92)); } catch (e3) { toast("海报没生成成功，直接截个屏吧 🙈"); }
    }
  }

  // ---------- 静音按钮 ----------
  function updateMuteUI() {
    var muted = audio.isMuted();
    muteBtn.classList.toggle("is-muted", muted);
    muteBtn.setAttribute("aria-label", muted ? "打开音乐" : "关闭音乐");
    muteBtn.setAttribute("aria-pressed", muted ? "true" : "false");
  }

  // ---------- 事件 ----------
  pickBtn.addEventListener("click", function () {
    audio.unlock();
    showIntroError("");
    fileInput.click();
  });

  fileInput.addEventListener("change", function () {
    var file = fileInput.files && fileInput.files[0];
    fileInput.value = "";
    onFilePicked(file);
  });

  repickBtn.addEventListener("click", function () {
    audio.unlock();
    fileInput.click();
  });

  nameBtn.addEventListener("click", function () {
    audio.unlock();
    showPane("name");
    nameOnlyInput.value = "";
    setTimeout(function () { try { nameOnlyInput.focus(); } catch (e) { /* ignore */ } }, 60);
  });

  nameBackBtn.addEventListener("click", function () {
    showPane("intro");
    nameOnlyInput.blur();
  });

  nameGrowBtn.addEventListener("click", function () {
    var name = (nameOnlyInput.value || "").trim().slice(0, 10) || "朋友";
    audio.unlock();
    currentName = name;
    currentSource = PT.sourceFromName(name);
    startTransition();
  });

  nameOnlyInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.keyCode === 13) { e.preventDefault(); nameGrowBtn.click(); }
  });

  nameInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.keyCode === 13) { e.preventDefault(); growBtn.click(); }
  });

  growBtn.addEventListener("click", function () {
    if (!srcImage) { fileInput.click(); return; }
    audio.unlock();
    clampCrop();
    var r = visRect();
    try {
      currentSource = PT.sourceFromImage(srcImage, r);
    } catch (e) {
      toast("这张照片处理失败了，换一张试试～");
      return;
    }
    currentName = (nameInput.value || "").trim().slice(0, 10);
    startTransition();
  });

  // 裁切：拖动 + 滑块缩放
  (function setupCropDrag() {
    var drag = null;
    cropBox.addEventListener("pointerdown", function (e) {
      if (state !== "crop" || !srcImage) return;
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      try { cropBox.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      e.preventDefault();
    });
    cropBox.addEventListener("pointermove", function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var r = visRect();
      var boxW = cropBox.clientWidth || 1;
      var k = boxW / r.w; // css 像素 / 图片像素
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      crop.cx -= dx / k;
      crop.cy -= dy / k;
      clampCrop();
      applyCropView();
      e.preventDefault();
    });
    function endDrag(e) {
      if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return;
      drag = null;
    }
    cropBox.addEventListener("pointerup", endDrag);
    cropBox.addEventListener("pointercancel", endDrag);
  })();

  zoom.addEventListener("input", function () {
    if (!srcImage) return;
    crop.zoom = clamp(Number(zoom.value) / 100 || 1, 1, 3);
    clampCrop();
    applyCropView();
  });

  window.addEventListener("resize", function () {
    if (state === "crop") applyCropView();
  });

  // 滤镜切换
  filtersEl.addEventListener("click", function (e) {
    var btn = e.target.closest ? e.target.closest(".chip") : null;
    if (!btn || !currentModel) return;
    var idx = Number(btn.getAttribute("data-filter"));
    if (idx === currentFilter) return;
    currentFilter = idx;
    currentModel = PT.makeModel(currentSource, currentFilter);
    scene.setModel(currentModel, { keepReveal: true });
    updateChips();
  });

  // 点树：掉星星 + 八音盒单音
  canvas.addEventListener("pointerdown", function (e) {
    if (state !== "reveal") return;
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var x = (e.clientX - rect.left) / rect.width * SW;
    var y = (e.clientY - rect.top) / rect.height * SH;
    if (scene.tapAt(x, y)) {
      audio.unlock();
      audio.chime();
      tapHint.hidden = true;
    }
  });

  saveBtn.addEventListener("click", makePoster);
  againBtn.addEventListener("click", goIntro);

  closePoster.addEventListener("click", closePosterModal);
  posterModal.addEventListener("click", function (e) {
    if (e.target === posterModal) closePosterModal();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" || e.keyCode === 27) {
      if (!posterModal.hidden) closePosterModal();
    }
  });

  muteBtn.addEventListener("click", function () {
    audio.unlock();
    audio.setMuted(!audio.isMuted());
    updateMuteUI();
  });

  // ---------- 启动 ----------
  updateMuteUI();
  setState("intro");
  showPane("intro");
  scene.setModel(DEMO_MODEL, { instant: true, ground: false });
})();
