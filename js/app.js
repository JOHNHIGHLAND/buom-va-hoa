(function (App) {
  "use strict";

  const { clamp } = App.math;
  const BUILD_DURATION = App.BUILD_DURATION;
  const INTRO_DELAY = App.INTRO_DELAY;

  const canvas = document.getElementById("scene");
  const renderer = new App.BouquetRenderer(canvas);

  const $ = (id) => document.getElementById(id);
  const elTop = $("hudTop");
  const elDock = $("hudDock");
  const elPanel = $("settingsPanel");
  const elToast = $("toast");
  const elFps = $("fpsCorner");
  const elTitleSub = $("hudSubtitle");
  const elSpeciesInfo = $("speciesInfo");

  const state = {
    paletteIdx: 0,     // Vườn Ngũ Sắc mặc định
    modeIdx: 0,        // ASCII Mịn mặc định (có thêm Chân Thực!)
    lightingIdx: 0,    // Studio
    qualityIdx: 1,     // Cao (sắc nét hơn)
    bloom: 0.72,
    wind: 0.65,
    speed: 1.0,
    paused: false,
    autoCam: true,
    showButterfly: true,
    butterflyCount: 3, // Mặc định 3 loài bướm đa sắc (Morpho, Monarch, Pha Lê)!
    showPetals: true,
    showBokeh: true,
    showDew: true,
    showReflection: true,
    showFps: false,
    uiHidden: false,
    gustEnergy: 0,

    // Camera quỹ đạo có quán tính
    yaw: 0.16,
    pitch: 0.24,
    dist: 12.2,
    zoom: 1.0,
    panX: 0,
    panY: 0.015,
    vYaw: 0,
    vPitch: 0,
    vDist: 0,
    dragging: false,
    panning: false,
    lastX: 0,
    lastY: 0,
    pinchDist: 0
  };

  let animTime = 0;
  let lastNow = performance.now();
  let autoIdle = 0;
  let fpsFrames = 0;
  let fpsClock = 0;
  let toastTimer = 0;

  function showToast(msg) {
    elToast.textContent = msg;
    elToast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elToast.classList.remove("show"), 2000);
  }

  function updateSubtitle() {
    const pal = App.PALETTES[state.paletteIdx];
    const mode = App.MODES[state.modeIdx];
    const lt = App.LIGHTINGS[state.lightingIdx];
    elTitleSub.textContent = `${pal.label} · ${mode.label} · ${lt.label}`;
  }

  function updateSpeciesInfo() {
    const sc = renderer.cloud.speciesCounts;
    const totalPts = renderer.cloud.count;
    elSpeciesInfo.textContent = `${(totalPts / 1000).toFixed(0)}k điểm · Ly (${sc.lily}), Hồng (${sc.rose}), Hướng dương (${sc.sunflower}), Mẫu đơn (${sc.peony}), Cẩm tú cầu (${sc.hydrangea}), Tulip (${sc.tulip}), Cúc (${sc.daisy}), Oải hương (${sc.lavender}), Baby (${sc.filler}), Sương (${sc.dew})`;
  }

  function updateAccent() {
    const pal = App.PALETTES[state.paletteIdx];
    document.documentElement.style.setProperty("--accent", pal.accent);
    updateSubtitle();
  }

  function syncButtons() {
    $("btnPause").textContent = state.paused ? "Tiếp tục" : "Tạm dừng";
    $("btnPause").classList.toggle("active", state.paused);
    $("btnMode").textContent = App.MODES[state.modeIdx].label;
    $("btnButterfly").classList.toggle("active", state.showButterfly);
    $("btnAuto").classList.toggle("active", state.autoCam);
    elFps.classList.toggle("hidden", !state.showFps);

    document.querySelectorAll("[data-pal]").forEach((el) => {
      el.classList.toggle("active", Number(el.dataset.pal) === state.paletteIdx);
    });
    document.querySelectorAll("[data-mode]").forEach((el) => {
      el.classList.toggle("active", Number(el.dataset.mode) === state.modeIdx);
    });
    document.querySelectorAll("[data-light]").forEach((el) => {
      el.classList.toggle("active", Number(el.dataset.light) === state.lightingIdx);
    });
    document.querySelectorAll("[data-qual]").forEach((el) => {
      el.classList.toggle("active", Number(el.dataset.qual) === state.qualityIdx);
    });
    document.querySelectorAll("[data-bcount]").forEach((el) => {
      el.classList.toggle("active", Number(el.dataset.bcount) === state.butterflyCount);
    });

    $("tglPetals").checked = state.showPetals;
    $("tglBokeh").checked = state.showBokeh;
    $("tglDew").checked = state.showDew;
    $("tglReflection").checked = state.showReflection;
    $("tglFps").checked = state.showFps;
    updateSubtitle();
  }

  function buildChips() {
    const palWrap = $("paletteChips");
    App.PALETTES.forEach((p, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip";
      btn.dataset.pal = String(idx);
      const sw = document.createElement("span");
      sw.className = "swatch";
      sw.style.background = p.swatch;
      btn.appendChild(sw);
      btn.appendChild(document.createTextNode(p.label));
      btn.addEventListener("click", () => {
        state.paletteIdx = idx;
        renderer.rebuildScene(App.PALETTES[idx]);
        updateAccent();
        updateSpeciesInfo();
        syncButtons();
        showToast(`Bảng màu: ${p.label}`);
      });
      palWrap.appendChild(btn);
    });

    const modeWrap = $("modeChips");
    App.MODES.forEach((m, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip";
      btn.dataset.mode = String(idx);
      btn.title = m.hint;
      btn.textContent = m.label;
      btn.addEventListener("click", () => {
        state.modeIdx = idx;
        renderer.setMode(App.MODES[idx]);
        syncButtons();
        showToast(`Chế độ: ${m.label}`);
      });
      modeWrap.appendChild(btn);
    });

    const lightWrap = $("lightChips");
    App.LIGHTINGS.forEach((l, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip";
      btn.dataset.light = String(idx);
      btn.textContent = l.label;
      btn.addEventListener("click", () => {
        state.lightingIdx = idx;
        renderer.setLighting(App.LIGHTINGS[idx]);
        syncButtons();
        showToast(`Ánh sáng: ${l.label}`);
      });
      lightWrap.appendChild(btn);
    });

    const qualWrap = $("qualityChips");
    App.QUALITIES.forEach((q, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip";
      btn.dataset.qual = String(idx);
      btn.textContent = q.label;
      btn.addEventListener("click", () => {
        state.qualityIdx = idx;
        renderer.setQuality(App.QUALITIES[idx]);
        syncButtons();
        showToast(`Độ nét: ${q.label}`);
      });
      qualWrap.appendChild(btn);
    });

    const bWrap = $("butterflyChips");
    [1, 2, 3].forEach((n) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip";
      btn.dataset.bcount = String(n);
      btn.textContent = n === 1 ? "1 bướm" : `${n} bướm`;
      btn.addEventListener("click", () => {
        state.butterflyCount = n;
        state.showButterfly = true;
        syncButtons();
        const names = n === 1 ? "Morpho Xanh" : n === 2 ? "Morpho & Monarch" : "Morpho, Monarch & Pha Lê";
        showToast(`Đàn bướm: ${n} (${names})`);
      });
      bWrap.appendChild(btn);
    });
  }

  function resetCamera() {
    state.yaw = 0.16;
    state.pitch = 0.24;
    state.dist = 12.2;
    state.panX = 0;
    state.panY = 0.015;
    state.vYaw = 0;
    state.vPitch = 0;
    state.vDist = 0;
    showToast("Đã đặt lại góc nhìn");
  }

  function replayBuild() {
    animTime = 0;
    renderer.resetTrails();
    state.paused = false;
    state.yaw = 0.16;
    state.pitch = 0.24;
    state.dist = 12.2;
    state.panX = 0;
    state.panY = 0.015;
    state.vYaw = 0;
    state.vPitch = 0;
    state.gustEnergy = 0;
    syncButtons();
    showToast("Phát lại hiệu ứng nở hoa ✨");
  }

  function triggerGust() {
    state.gustEnergy = 1.15;
    renderer.triggerGustPetals();
    showToast("Cơn gió hoa 🍃");
  }

  function toggleUI(force) {
    state.uiHidden = force !== undefined ? force : !state.uiHidden;
    elTop.classList.toggle("hidden", state.uiHidden);
    elDock.classList.toggle("hidden", state.uiHidden);
    if (state.uiHidden) elPanel.classList.remove("open");
    if (state.uiHidden) showToast("Nhấn H hoặc chạm đúp để hiện lại giao diện");
  }

  function saveSnapshot() {
    const link = document.createElement("a");
    const palId = App.PALETTES[state.paletteIdx].id;
    link.download = `buom-va-hoa-${palId}-${Date.now()}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    showToast("Đã lưu ảnh PNG sắc nét");
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  function onResize() {
    renderer.resize(window.innerWidth, window.innerHeight);
  }

  // Nút thanh dock chính
  $("btnReplay").addEventListener("click", replayBuild);
  $("btnPause").addEventListener("click", () => {
    state.paused = !state.paused;
    syncButtons();
  });
  $("btnMode").addEventListener("click", () => {
    state.modeIdx = (state.modeIdx + 1) % App.MODES.length;
    renderer.setMode(App.MODES[state.modeIdx]);
    syncButtons();
    showToast(`Chế độ: ${App.MODES[state.modeIdx].label}`);
  });
  $("btnButterfly").addEventListener("click", () => {
    state.showButterfly = !state.showButterfly;
    syncButtons();
    showToast(state.showButterfly ? `Hiện ${state.butterflyCount} bướm` : "Đã ẩn đàn bướm");
  });
  $("btnGust").addEventListener("click", triggerGust);
  $("btnAuto").addEventListener("click", () => {
    state.autoCam = !state.autoCam;
    syncButtons();
    showToast(state.autoCam ? "Bật tự xoay điện ảnh" : "Tắt tự xoay");
  });
  $("btnSettings").addEventListener("click", (e) => {
    e.stopPropagation();
    elPanel.classList.toggle("open");
  });
  $("btnClosePanel").addEventListener("click", () => elPanel.classList.remove("open"));
  $("btnFullscreen").addEventListener("click", toggleFullscreen);
  $("btnResetView").addEventListener("click", resetCamera);
  $("btnSaveImg").addEventListener("click", saveSnapshot);

  // Sliders & toggles
  $("rngBloom").addEventListener("input", (e) => {
    state.bloom = Number(e.target.value);
    $("valBloom").textContent = `${Math.round(state.bloom * 100)}%`;
  });
  $("rngWind").addEventListener("input", (e) => {
    state.wind = Number(e.target.value);
    $("valWind").textContent = `${Math.round(state.wind * 100)}%`;
  });
  $("rngSpeed").addEventListener("input", (e) => {
    state.speed = Number(e.target.value);
    $("valSpeed").textContent = `${state.speed.toFixed(1)}×`;
  });
  $("tglPetals").addEventListener("change", (e) => { state.showPetals = e.target.checked; });
  $("tglBokeh").addEventListener("change", (e) => { state.showBokeh = e.target.checked; });
  $("tglDew").addEventListener("change", (e) => { state.showDew = e.target.checked; });
  $("tglReflection").addEventListener("change", (e) => { state.showReflection = e.target.checked; });
  $("tglFps").addEventListener("change", (e) => {
    state.showFps = e.target.checked;
    syncButtons();
  });

  document.addEventListener("click", (e) => {
    if (elPanel.classList.contains("open") && !elPanel.contains(e.target) && e.target !== $("btnSettings")) {
      elPanel.classList.remove("open");
    }
  });

  // Chuột & cảm ứng
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture?.(e.pointerId);
    state.dragging = true;
    state.panning = e.shiftKey || e.button === 2;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    autoIdle = 0;
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!state.dragging || state.pinchDist > 0) return;
    const dx = e.clientX - state.lastX;
    const dy = e.clientY - state.lastY;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    autoIdle = 0;

    if (state.panning) {
      state.panX = clamp(state.panX + dx / Math.max(200, window.innerWidth), -0.45, 0.45);
      state.panY = clamp(state.panY + dy / Math.max(200, window.innerHeight), -0.45, 0.45);
    } else {
      state.vYaw = dx * 0.0085;
      state.vPitch = dy * 0.0070;
      state.yaw += state.vYaw;
      state.pitch = clamp(state.pitch + state.vPitch, -0.58, 1.38);
    }
  });

  const endDrag = () => {
    state.dragging = false;
    state.panning = false;
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener("dblclick", () => {
    if (state.uiHidden) {
      toggleUI(false);
    } else {
      triggerGust();
    }
  });

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    state.vDist += e.deltaY * 0.0068;
    autoIdle = 0;
  }, { passive: false });

  canvas.addEventListener("touchstart", (e) => {
    if (e.touches.length === 2) {
      state.pinchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      autoIdle = 0;
    }
  }, { passive: true });

  canvas.addEventListener("touchmove", (e) => {
    if (e.touches.length === 2 && state.pinchDist > 0) {
      e.preventDefault();
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      state.dist = clamp(state.dist - (d - state.pinchDist) * 0.025, 4.8, 25);
      state.pinchDist = d;
      autoIdle = 0;
    }
  }, { passive: false });

  canvas.addEventListener("touchend", () => {
    state.pinchDist = 0;
  });

  // Phím tắt tiện dụng
  window.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT") return;
    const k = e.key.toLowerCase();
    if (k === " ") {
      e.preventDefault();
      state.paused = !state.paused;
      syncButtons();
    } else if (k === "r") {
      replayBuild();
    } else if (k === "m") {
      state.modeIdx = (state.modeIdx + 1) % App.MODES.length;
      renderer.setMode(App.MODES[state.modeIdx]);
      syncButtons();
      showToast(`Chế độ: ${App.MODES[state.modeIdx].label}`);
    } else if (k === "c") {
      state.paletteIdx = (state.paletteIdx + 1) % App.PALETTES.length;
      renderer.rebuildScene(App.PALETTES[state.paletteIdx]);
      updateAccent();
      syncButtons();
      showToast(`Bảng màu: ${App.PALETTES[state.paletteIdx].label}`);
    } else if (k === "l") {
      state.lightingIdx = (state.lightingIdx + 1) % App.LIGHTINGS.length;
      renderer.setLighting(App.LIGHTINGS[state.lightingIdx]);
      syncButtons();
      showToast(`Ánh sáng: ${App.LIGHTINGS[state.lightingIdx].label}`);
    } else if (k === "g") {
      triggerGust();
    } else if (k === "b") {
      state.showButterfly = !state.showButterfly;
      syncButtons();
    } else if (k === "h") {
      toggleUI();
    } else if (k === "s") {
      saveSnapshot();
    } else if (k === "f") {
      toggleFullscreen();
    } else if (k === "0") {
      resetCamera();
    } else if (e.key === "ArrowLeft") {
      state.vYaw = -0.04;
      autoIdle = 0;
    } else if (e.key === "ArrowRight") {
      state.vYaw = 0.04;
      autoIdle = 0;
    } else if (e.key === "ArrowUp") {
      state.vPitch = -0.03;
      autoIdle = 0;
    } else if (e.key === "ArrowDown") {
      state.vPitch = 0.03;
      autoIdle = 0;
    }
  });

  window.addEventListener("resize", onResize);

  // Vòng lặp chính 60 FPS
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;

    if (!state.paused) {
      animTime += dt * state.speed;
    }

    // Giảm dần năng lượng cơn gió hoa mượt mà
    if (state.gustEnergy > 0.001) {
      state.gustEnergy *= Math.pow(0.28, dt);
    } else {
      state.gustEnergy = 0;
    }

    // Quán tính xoay & thu phóng
    if (!state.dragging) {
      state.yaw += state.vYaw;
      state.pitch = clamp(state.pitch + state.vPitch, -0.58, 1.38);
      state.vYaw *= Math.pow(0.04, dt);
      state.vPitch *= Math.pow(0.04, dt);
      autoIdle += dt;
    }
    state.dist = clamp(state.dist + state.vDist, 4.8, 25);
    state.vDist *= Math.pow(0.02, dt);

    // Chuyển động camera điện ảnh nhẹ nhàng
    if (state.autoCam && !state.dragging && !state.paused) {
      if (animTime < INTRO_DELAY + BUILD_DURATION * 0.92) {
        const p = clamp((animTime - 0.5) / (BUILD_DURATION + 0.4), 0, 1);
        const tgtYaw = -0.18 + Math.sin(p * Math.PI) * 0.36;
        const tgtPitch = 0.22 + 0.14 * Math.sin(p * Math.PI * 0.85);
        state.yaw += (tgtYaw - state.yaw) * Math.min(1, dt * 1.15);
        state.pitch += (tgtPitch - state.pitch) * Math.min(1, dt * 1.15);
      } else if (autoIdle > 1.3) {
        state.yaw += dt * 0.20 * state.speed;
        const tgtPitch = 0.34 + 0.16 * Math.sin(animTime * 0.26);
        state.pitch += (tgtPitch - state.pitch) * Math.min(1, dt * 0.9);
      }
    }

    renderer.render(state, animTime, state.paused ? 0 : dt * state.speed);

    fpsFrames++;
    fpsClock += dt;
    if (fpsClock >= 0.45) {
      if (state.showFps) {
        const fps = Math.round(fpsFrames / fpsClock);
        elFps.textContent = `${fps} FPS · ${renderer.cols}×${renderer.rows} · ${Math.round(renderer.cloud.count / 1000)}k điểm`;
      }
      fpsFrames = 0;
      fpsClock = 0;
    }

    requestAnimationFrame(loop);
  }

  // Khởi tạo
  buildChips();
  renderer.setQuality(App.QUALITIES[state.qualityIdx]);
  renderer.setMode(App.MODES[state.modeIdx]);
  renderer.setLighting(App.LIGHTINGS[state.lightingIdx]);
  updateAccent();
  updateSpeciesInfo();
  syncButtons();
  onResize();
  requestAnimationFrame(loop);
})(window.BouquetApp);
