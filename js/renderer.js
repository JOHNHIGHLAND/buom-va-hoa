window.BouquetApp = window.BouquetApp || {};

(function (App) {
  "use strict";

  const { clamp, smoothstep, lerp, hash3, norm3, TAU } = App.math;
  const BUILD_DURATION = App.BUILD_DURATION;
  const INTRO_DELAY = App.INTRO_DELAY;
  const SPARKLE_WINDOW = App.SPARKLE_WINDOW;

  // Xây dựng bộ chữ ASCII cache (Glyph Atlas)
  function buildGlyphAtlas(ramp, cw, ch) {
    const atlas = [];
    const fontPx = Math.max(5, Math.round(ch * 1.05));
    const fontSpec = `700 ${fontPx}px ui-monospace, "Cascadia Mono", "SF Mono", Consolas, monospace`;

    for (let i = 0; i < ramp.length; i++) {
      const glyph = ramp[i];
      const off = document.createElement("canvas");
      off.width = cw;
      off.height = ch;
      const c = off.getContext("2d");
      c.fillStyle = "#fff";
      c.font = fontSpec;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(glyph, cw / 2, ch / 2 + 0.35);
      const data = c.getImageData(0, 0, cw, ch).data;
      const xs = [];
      const ys = [];
      const al = [];
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const a = data[(y * cw + x) * 4 + 3];
          if (a > 24) {
            xs.push(x);
            ys.push(y);
            al.push(a / 255);
          }
        }
      }
      atlas.push({ xs, ys, al });
    }
    return atlas;
  }

  class BouquetRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d", { alpha: false });

      this.frameCanvas = document.createElement("canvas");
      this.frameCtx = this.frameCanvas.getContext("2d");

      this.bloomCanvasA = document.createElement("canvas");
      this.bloomCtxA = this.bloomCanvasA.getContext("2d");
      this.bloomCanvasB = document.createElement("canvas");
      this.bloomCtxB = this.bloomCanvasB.getContext("2d");

      this.reflCanvas = document.createElement("canvas");
      this.reflCtx = this.reflCanvas.getContext("2d");

      this.vw = 1;
      this.vh = 1;
      this.dpr = 1;
      this.cols = 120;
      this.rows = 80;
      this.cw = 4;
      this.ch = 6;
      this.atlasCache = new Map();

      this.cloud = null;
      this.butterflies = [];
      this.pal = App.PALETTES[0];
      this.lighting = App.LIGHTINGS[0];
      this.mode = App.MODES[0];
      this.quality = App.QUALITIES[0];

      this.trails = [[], [], []];
      this.dust = [];
      this.fireflies = [];
      this.petals = [];
      this.bokehs = [];
      this.gdx = new Float32Array(16);
      this.gdy = new Float32Array(16);
      this.gdz = new Float32Array(16);

      this.initAmbient();
      this.rebuildScene(this.pal);
    }

    initAmbient() {
      this.dust = [];
      for (let i = 0; i < 64; i++) {
        this.dust.push({
          x: (Math.random() - 0.5) * 9.5,
          y: -4.8 + Math.random() * 8.8,
          z: (Math.random() - 0.5) * 8.5,
          sp: 0.08 + Math.random() * 0.14,
          ph: Math.random() * TAU
        });
      }

      this.fireflies = [];
      for (let i = 0; i < 24; i++) {
        this.fireflies.push({
          r: 2.5 + Math.random() * 2.5,
          y: -0.6 + Math.random() * 4.4,
          ang: Math.random() * TAU,
          spd: (0.14 + Math.random() * 0.24) * (Math.random() < 0.5 ? 1 : -1),
          ph: Math.random() * TAU
        });
      }

      // 46 cánh hoa rơi lượn 3D
      this.petals = [];
      for (let i = 0; i < 46; i++) {
        this.petals.push({
          x: (Math.random() - 0.5) * 9.8,
          y: -4.8 + Math.random() * 9.6,
          z: (Math.random() - 0.5) * 8.2,
          vy: 0.28 + Math.random() * 0.36,
          swayAmp: 0.45 + Math.random() * 0.72,
          swaySpd: 0.75 + Math.random() * 1.15,
          ph: Math.random() * TAU,
          rot: Math.random() * TAU,
          rotSpd: (Math.random() - 0.5) * 1.6,
          size: 0.09 + Math.random() * 0.11,
          colIdx: i % 5
        });
      }

      // 16 đốm bokeh f/1.4 lơ lửng dịu nhẹ
      this.bokehs = [];
      for (let i = 0; i < 16; i++) {
        this.bokehs.push({
          x: Math.random(),
          y: Math.random(),
          rFrac: 0.055 + Math.random() * 0.11,
          dx: (Math.random() - 0.5) * 0.012,
          dy: -0.005 - Math.random() * 0.009,
          ph: Math.random() * TAU,
          alpha: 0.032 + Math.random() * 0.056,
          colIdx: i % 4
        });
      }
    }

    rebuildScene(pal) {
      this.pal = pal;
      this.cloud = App.geometry.buildBouquet(pal);
      this.butterflies = App.butterfly.buildButterflyModels(pal);
      this.trails = [[], [], []];
      const maxG = this.cloud.maxGroup + 2;
      if (this.gdx.length < maxG) {
        this.gdx = new Float32Array(maxG);
        this.gdy = new Float32Array(maxG);
        this.gdz = new Float32Array(maxG);
      }
    }

    setMode(mode) {
      this.mode = mode;
      this.resize(this.vw, this.vh);
    }

    setLighting(lighting) {
      this.lighting = lighting;
    }

    setQuality(quality) {
      this.quality = quality;
      this.resize(this.vw, this.vh);
    }

    getAtlas(ramp, cw, ch) {
      const key = `${ramp}|${cw}x${ch}`;
      if (!this.atlasCache.has(key)) {
        this.atlasCache.set(key, buildGlyphAtlas(ramp, cw, ch));
      }
      return this.atlasCache.get(key);
    }

    resize(vw, vh) {
      this.vw = Math.max(1, Math.round(vw));
      this.vh = Math.max(1, Math.round(vh));
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.width = Math.round(this.vw * this.dpr);
      this.canvas.height = Math.round(this.vh * this.dpr);
      this.canvas.style.width = `${this.vw}px`;
      this.canvas.style.height = `${this.vh}px`;

      const scale = this.quality.cellScale;
      const isAscii = this.mode.kind === "mosaic" || this.mode.kind === "ascii";
      const isReal = this.mode.kind === "realistic";

      if (isAscii) {
        const baseW = this.vw < 640 ? 4.2 : 5.0;
        this.cw = clamp(Math.round(baseW * scale), 3, 10);
        this.ch = clamp(Math.round(this.cw * 1.48), 5, 14);
      } else if (isReal) {
        const base = this.vw < 640 ? 2.2 : 2.15;
        this.cw = clamp(Math.round(base * scale), 2, 5);
        this.ch = this.cw;
      } else if (this.mode.kind === "halfblock") {
        const base = this.vw < 640 ? 2.6 : 2.9;
        this.cw = clamp(Math.round(base * scale), 2, 6);
        this.ch = this.cw;
      } else {
        const base = this.vw < 640 ? 3.2 : 3.6;
        this.cw = clamp(Math.round(base * scale), 2, 7);
        this.ch = this.cw;
      }

      this.cols = Math.max(16, Math.floor(this.vw / this.cw));
      this.rows = Math.max(16, Math.floor(this.vh / this.ch));

      this.frameW = this.cols * this.cw;
      this.frameH = this.rows * this.ch;
      this.frameCanvas.width = this.frameW;
      this.frameCanvas.height = this.frameH;

      this.imgData = this.frameCtx.createImageData(this.frameW, this.frameH);
      this.pix32 = new Uint32Array(this.imgData.data.buffer);

      this.bloomW = Math.max(8, Math.floor(this.frameW / 4));
      this.bloomH = Math.max(8, Math.floor(this.frameH / 4));
      this.bloomCanvasA.width = this.bloomW;
      this.bloomCanvasA.height = this.bloomH;
      this.bloomCanvasB.width = this.bloomW;
      this.bloomCanvasB.height = this.bloomH;
      this.bloomImg = this.bloomCtxA.createImageData(this.bloomW, this.bloomH);
      this.bloom32 = new Uint32Array(this.bloomImg.data.buffer);

      this.reflCanvas.width = this.frameW;
      this.reflCanvas.height = Math.max(16, Math.floor(this.frameH * 0.42));

      const total = this.cols * this.rows;
      this.zBuf = new Float32Array(total);
      this.rBuf = new Uint8Array(total);
      this.gBuf = new Uint8Array(total);
      this.bBuf = new Uint8Array(total);
      this.lumBuf = new Float32Array(total);
      this.glowBuf = new Uint8Array(total);
    }

    resetTrails() {
      this.trails = [[], [], []];
    }

    // Cập nhật cánh hoa rơi theo thời gian thực + phản ứng cơn gió hoa
    stepPetals(dt, animTime, gust) {
      const windPush = 0.8 + gust * 4.5;
      for (let i = 0; i < this.petals.length; i++) {
        const p = this.petals[i];
        p.y -= p.vy * dt * (1 + gust * 0.35);
        p.x += Math.sin(animTime * p.swaySpd + p.ph) * p.swayAmp * dt + windPush * dt * 0.42;
        p.z += Math.cos(animTime * p.swaySpd * 0.82 + p.ph * 1.3) * p.swayAmp * 0.72 * dt;
        p.rot += p.rotSpd * dt * (1 + gust * 2.2);

        if (p.y < -5.4 || p.x > 6.2 || p.x < -6.2) {
          p.y = 4.6 + Math.random() * 1.4;
          p.x = (Math.random() - 0.5) * 9.0 - (gust > 0.2 ? 1.8 : 0);
          p.z = (Math.random() - 0.5) * 7.8;
        }
      }

      for (let i = 0; i < this.bokehs.length; i++) {
        const b = this.bokehs[i];
        b.x += b.dx * dt * (1 + gust * 1.5);
        b.y += b.dy * dt;
        if (b.y < -0.18) { b.y = 1.18; b.x = Math.random(); }
        if (b.x < -0.18) b.x = 1.18;
        if (b.x > 1.18) b.x = -0.18;
      }
    }

    // Kích hoạt cơn gió mạnh đẩy cánh hoa tung bay
    triggerGustPetals() {
      for (let i = 0; i < this.petals.length; i++) {
        const p = this.petals[i];
        p.rotSpd += (Math.random() - 0.5) * 3.8;
        if (p.y < -2.0 && Math.random() < 0.45) {
          p.y = 0.8 + Math.random() * 2.8;
          p.x = (Math.random() - 0.5) * 3.2;
          p.z = (Math.random() - 0.5) * 3.2;
        }
      }
    }

    render(state, animTime, dt = 0.016) {
      const { cols, rows, cw, ch, zBuf, rBuf, gBuf, bBuf, lumBuf, glowBuf } = this;
      const total = cols * rows;
      const cloud = this.cloud;
      const pal = this.pal;
      const lt = this.lighting;
      const gust = state.gustEnergy || 0;
      const windLvl = (state.wind !== undefined ? state.wind : 0.65) + gust * 1.35;

      zBuf.fill(1e9);
      rBuf.fill(0);
      gBuf.fill(0);
      bBuf.fill(0);
      lumBuf.fill(0);
      glowBuf.fill(0);

      // Cập nhật vị trí rơi của cánh hoa & bokeh
      this.stepPetals(dt, animTime, gust);

      // Tính trước bảng chuyển động gió theo từng nhóm hoa (O(nhóm) thay vì O(120k điểm))
      const maxG = cloud.maxGroup;
      const gdx = this.gdx;
      const gdy = this.gdy;
      const gdz = this.gdz;
      gdx[0] = 0; gdy[0] = 0; gdz[0] = 0;
      const breezeBase = Math.sin(animTime * 0.95) * 0.042 + Math.sin(animTime * 1.68) * 0.018;
      for (let g = 1; g <= maxG; g++) {
        const ph = g * 0.73;
        const sw = windLvl;
        gdx[g] = (breezeBase + Math.sin(animTime * 1.52 + ph) * 0.056 + Math.sin(animTime * 3.1 + ph * 1.7) * 0.014) * sw;
        gdy[g] = Math.cos(animTime * 1.24 + ph * 0.9) * 0.018 * sw;
        gdz[g] = (Math.cos(animTime * 1.38 + ph * 1.2) * 0.042 + gust * 0.14 * Math.sin(animTime * 4.5 + ph)) * sw;
      }

      const rawBuild = clamp((animTime - INTRO_DELAY) / BUILD_DURATION, 0, 1);
      const cY = Math.cos(state.yaw);
      const sY = Math.sin(state.yaw);
      const cP = Math.cos(state.pitch);
      const sP = Math.sin(state.pitch);

      const dist = state.dist;
      const aspect = (cols * cw) / (rows * ch);
      const focalY = rows * (state.zoom || 1.0) * 0.98;
      const focalX = (focalY * (ch / cw)) * (aspect / (cols / rows));
      const cx = cols * 0.5 + state.panX * cols;
      const cy = rows * 0.535 + state.panY * rows;

      // Vector ánh sáng chính / viền / camera (world space)
      const kDir = norm3(lt.keyDir);
      const kx = kDir[0], ky = kDir[1], kz = kDir[2];
      const rDir = norm3(lt.rimDir);
      const rxL = rDir[0], ryL = rDir[1], rzL = rDir[2];
      // Hướng nhìn từ bó hoa tới camera
      const vx = sY * cP;
      const vy = -sP;
      const vz = cY * cP;
      // Half-vector Blinn-Phong
      const hVec = norm3([kx + vx, ky + vy, kz + vz]);
      const hx = hVec[0], hy = hVec[1], hz = hVec[2];
      const backlit = Math.max(0, -(kx * vx + ky * vy + kz * vz));

      const kCol0 = lt.keyCol[0], kCol1 = lt.keyCol[1], kCol2 = lt.keyCol[2];
      const fCol0 = lt.fillCol[0], fCol1 = lt.fillCol[1], fCol2 = lt.fillCol[2];
      const rim0 = lt.rimCol[0], rim1 = lt.rimCol[1], rim2 = lt.rimCol[2];
      const amb = lt.ambient;
      const sssStr = lt.sssStrength;
      const specBoost = lt.specBoost;
      const fogR = lt.fogColor[0], fogG = lt.fogColor[1], fogB = lt.fogColor[2];

      const isReal = this.mode.kind === "realistic";
      const baseSplat = this.quality.stride > 1 ? 1 : 0;
      const plotSplatDefault = isReal ? 1 : baseSplat;

      const plot = (sx, sy, depth, r, g, b, gAmt, splat) => {
        const ix = sx | 0;
        const iy = sy | 0;
        if (ix < 0 || ix >= cols || iy < 0 || iy >= rows || depth < 0.25) return;
        const idx = iy * cols + ix;
        if (depth >= zBuf[idx]) return;
        const rr = r > 255 ? 255 : r < 0 ? 0 : r | 0;
        const gg = g > 255 ? 255 : g < 0 ? 0 : g | 0;
        const bb = b > 255 ? 255 : b < 0 ? 0 : b | 0;
        zBuf[idx] = depth;
        rBuf[idx] = rr;
        gBuf[idx] = gg;
        bBuf[idx] = bb;
        lumBuf[idx] = 0.299 * rr + 0.587 * gg + 0.114 * bb;
        if (gAmt > glowBuf[idx]) glowBuf[idx] = gAmt > 255 ? 255 : gAmt | 0;

        if (splat > 0) {
          if (ix + 1 < cols && depth + 0.015 < zBuf[idx + 1]) {
            zBuf[idx + 1] = depth + 0.015;
            rBuf[idx + 1] = rr; gBuf[idx + 1] = gg; bBuf[idx + 1] = bb;
            lumBuf[idx + 1] = lumBuf[idx];
            if (gAmt > glowBuf[idx + 1]) glowBuf[idx + 1] = gAmt > 255 ? 255 : gAmt | 0;
          }
          if (iy + 1 < rows && depth + 0.015 < zBuf[idx + cols]) {
            zBuf[idx + cols] = depth + 0.015;
            rBuf[idx + cols] = rr; gBuf[idx + cols] = gg; bBuf[idx + cols] = bb;
            lumBuf[idx + cols] = lumBuf[idx];
            if (gAmt > glowBuf[idx + cols]) glowBuf[idx + cols] = gAmt > 255 ? 255 : gAmt | 0;
          }
          if (isReal && ix + 1 < cols && iy + 1 < rows && depth + 0.025 < zBuf[idx + cols + 1]) {
            zBuf[idx + cols + 1] = depth + 0.025;
            rBuf[idx + cols + 1] = rr; gBuf[idx + cols + 1] = gg; bBuf[idx + cols + 1] = bb;
            lumBuf[idx + cols + 1] = lumBuf[idx];
            if (gAmt > glowBuf[idx + cols + 1]) glowBuf[idx + cols + 1] = gAmt > 255 ? 255 : gAmt | 0;
          }
        }
      };

      const project = (wx, wy, wz) => {
        const y0 = wy + 0.72;
        const x1 = wx * cY - wz * sY;
        const z1 = wx * sY + wz * cY;
        const y2 = y0 * cP - z1 * sP;
        const z2 = y0 * sP + z1 * cP;
        const depth = dist - z2;
        if (depth < 0.25) return null;
        return [cx + (x1 * focalX) / depth, cy - (y2 * focalY) / depth, depth];
      };

      // --- 1. Đám mây điểm bó hoa ---
      const { px, py, pz, nx, ny, nz, cr, cg, cb, ord, glow, swirl, kind, grp, sway } = cloud;
      const nPts = cloud.count;
      const stride = this.quality.stride;
      const spA = pal.sparkleA;
      const spB = pal.sparkleB;
      const sparkleSpan = SPARKLE_WINDOW / BUILD_DURATION;
      const isComplete = rawBuild >= 1;
      const breathe = 1 + Math.sin(animTime * 0.85) * 0.008;

      for (let i = 0; i < nPts; i += stride) {
        let localBuild = 1;
        if (!isComplete) {
          localBuild = (rawBuild - ord[i] * 0.84) / sparkleSpan;
          if (localBuild <= 0) continue;
          if (localBuild > 1) localBuild = 1;
        }

        let wx = px[i] * breathe;
        let wy = py[i];
        let wz = pz[i] * breathe;

        // Chuyển động gió nhẹ nhàng tự nhiên
        const sw = sway[i];
        if (sw > 0) {
          const gi = grp[i];
          wx += gdx[gi] * sw;
          wy += gdy[gi] * sw;
          wz += gdz[gi] * sw;
        }

        let spMix = 0;
        let extraGlow = 0;
        if (localBuild < 1) {
          const ease = 1 - Math.pow(1 - localBuild, 3);
          const lag = 1 - ease;
          const a = swirl[i] * TAU + lag * 3.8;
          const spread = lag * (0.9 + 1.5 * swirl[i]);
          wx += Math.cos(a) * spread * 0.72;
          wy += (swirl[i] - 0.3) * spread * 0.9 - lag * 0.35;
          wz += Math.sin(a) * spread * 0.72;
          spMix = Math.sin(localBuild * Math.PI) * 0.95;
          extraGlow = spMix * 215;
        }

        const y0 = wy + 0.72;
        const x1 = wx * cY - wz * sY;
        const z1 = wx * sY + wz * cY;
        const y2 = y0 * cP - z1 * sP;
        const z2 = y0 * sP + z1 * cP;
        const depth = dist - z2;
        if (depth < 0.25) continue;

        const sx = cx + (x1 * focalX) / depth;
        const sy = cy - (y2 * focalY) / depth;
        if (sx < -2 || sx >= cols + 2 || sy < -2 || sy >= rows + 2) continue;

        const knd = kind[i];
        const lnx = nx[i], lny = ny[i], lnz = nz[i];
        const kd = Math.max(0, lnx * kx + lny * ky + lnz * kz);
        const sky = 0.5 + 0.5 * lny;
        const rimDot = Math.max(0, lnx * rxL + lny * ryL + lnz * rzL);
        const rim = Math.pow(1 - Math.abs(lnx * vx + lny * vy + lnz * vz), 2.3) * (0.35 + 0.65 * rimDot);

        let rLight = amb + kCol0 * kd * 0.78 + fCol0 * sky * 0.24 + rim0 * rim * 0.38;
        let gLight = amb + kCol1 * kd * 0.78 + fCol1 * sky * 0.24 + rim1 * rim * 0.38;
        let bLight = amb + kCol2 * kd * 0.78 + fCol2 * sky * 0.24 + rim2 * rim * 0.38;

        // Tán xạ dưới bề mặt (Subsurface Scattering) cho cánh hoa mỏng
        if (knd === 3 || knd === 4 || knd === 7) {
          const sss = (0.28 + 0.72 * backlit) * sssStr * (knd === 4 ? 1.0 : 0.72);
          rLight += sss * kCol0 * 0.65;
          gLight += sss * kCol1 * 0.42;
          bLight += sss * kCol2 * 0.38;
        }

        // Độ bóng Blinn-Phong (lụa ribbon, lá bóng & giọt sương)
        let specAdd = 0;
        let gAmt = glow[i];
        if (knd === 1) {
          const hd = lnx * hx + lny * hy + lnz * hz;
          if (hd > 0.72) {
            const sp = Math.pow((hd - 0.72) / 0.28, 3.0) * 115 * specBoost;
            specAdd += sp;
            gAmt = Math.max(gAmt, sp * 0.9);
          }
        } else if (knd === 2) {
          const hd = lnx * hx + lny * hy + lnz * hz;
          if (hd > 0.78) {
            specAdd += Math.pow((hd - 0.78) / 0.22, 3.2) * 52 * specBoost;
          }
        } else if (knd === 6) {
          const hd = lnx * hx + lny * hy + lnz * hz;
          const glint = 0.5 + 0.5 * Math.sin(animTime * 4.2 + i * 0.3);
          specAdd += (75 + Math.pow(Math.max(0, hd), 12) * 165) * specBoost * (0.65 + 0.35 * glint);
          gAmt = 255;
        }

        let r = cr[i] * rLight + specAdd;
        let g = cg[i] * gLight + specAdd;
        let b = cb[i] * bLight + specAdd;

        // Sương mù độ sâu nhẹ (Atmospheric depth fog) cho bó hoa có chiều sâu 3D rõ hơn
        const fogT = clamp((depth - dist - 0.4) * 0.14, 0, 0.32);
        if (fogT > 0 && knd !== 5 && knd !== 6) {
          r += (fogR - r) * fogT;
          g += (fogG - g) * fogT;
          b += (fogB - b) * fogT;
        }

        if (spMix > 0.02) {
          const sc = (i & 1) === 0 ? spA : spB;
          r += (sc[0] - r) * spMix;
          g += (sc[1] - g) * spMix;
          b += (sc[2] - b) * spMix;
          gAmt = Math.max(gAmt, extraGlow);
        }

        plot(sx, sy, depth, r, g, b, gAmt, (localBuild < 0.85 || knd === 6) ? Math.max(1, plotSplatDefault) : plotSplatDefault);
      }

      // --- 2. Bụi phấn & đom đóm lơ lửng ---
      const dustAlpha = 0.36 + 0.64 * Math.min(1, animTime / 2.2);
      for (let i = 0; i < this.dust.length; i++) {
        const d = this.dust[i];
        const yy = d.y + Math.sin(animTime * d.sp * 6.2 + d.ph) * 0.25;
        const xx = d.x + Math.cos(animTime * d.sp * 4.5 + d.ph) * 0.22;
        const pr = project(xx, yy, d.z);
        if (!pr) continue;
        const tw = (0.35 + 0.65 * Math.sin(animTime * 2.4 + d.ph)) * dustAlpha;
        if (tw < 0.18) continue;
        const col = i % 3 === 0 ? spA : spB;
        plot(pr[0], pr[1], pr[2], col[0] * tw, col[1] * tw, col[2] * tw, 125 * tw, 0);
      }

      for (let i = 0; i < this.fireflies.length; i++) {
        const f = this.fireflies[i];
        const ang = f.ang + animTime * f.spd;
        const fx = Math.cos(ang) * f.r;
        const fz = Math.sin(ang) * f.r;
        const fy = f.y + Math.sin(animTime * 1.15 + f.ph) * 0.35;
        const pr = project(fx, fy, fz);
        if (!pr) continue;
        const pulse = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(animTime * 3.1 + f.ph))) * (lt.id === "moonlight" ? 1.25 : 1.0);
        const col = i % 2 === 0 ? spB : spA;
        plot(pr[0], pr[1], pr[2], col[0] * pulse, col[1] * pulse, col[2] * pulse, 235 * clamp(pulse, 0, 1), 1);
      }

      // --- 3. Đàn bướm 3D (1..3 loài bướm đa sắc) ---
      if (state.showButterfly) {
        const bCount = clamp(state.butterflyCount || 2, 1, 3);
        for (let bIdx = 0; bIdx < bCount; bIdx++) {
          const model = this.butterflies[bIdx];
          const tr = App.butterfly.getButterflyTransform(animTime, bIdx, gust);
          const chd = Math.cos(tr.heading);
          const shd = Math.sin(tr.heading);
          const cpt = Math.cos(tr.pitch);
          const spt = Math.sin(tr.pitch);

          // Lưu vệt lấp lánh
          if (!state.paused) {
            const trail = this.trails[bIdx];
            trail.push({ x: tr.x, y: tr.y, z: tr.z, t: animTime, col: trail.length % 2 === 0 ? model.trailA : model.trailB });
            if (trail.length > 48) trail.shift();
          }

          const trail = this.trails[bIdx];
          for (let i = 0; i < trail.length; i++) {
            const tp = trail[i];
            const age = animTime - tp.t;
            if (age > 1.75 || age < 0) continue;
            const fade = Math.pow(1 - age / 1.75, 1.3);
            for (let j = 0; j < 2; j++) {
              const jx = (hash3(i, j, Math.floor(tp.t * 14) + bIdx) - 0.5) * 0.28;
              const jy = (hash3(j, i, 7 + bIdx) - 0.5) * 0.26 - age * 0.14;
              const jz = (hash3(i + j, 9, bIdx) - 0.5) * 0.28;
              const pr = project(tp.x + jx, tp.y + jy, tp.z + jz);
              if (!pr) continue;
              const c = tp.col;
              plot(pr[0], pr[1], pr[2], c[0] * fade, c[1] * fade, c[2] * fade, 215 * fade, 0);
            }
          }

          const cflF = Math.cos(tr.flap);
          const sflF = Math.sin(tr.flap);
          const cflH = Math.cos(tr.flapHind);
          const sflH = Math.sin(tr.flapHind);
          const pts = model.pts;
          const sc = tr.scale;

          for (let i = 0; i < pts.length; i++) {
            const bp = pts[i];
            let lx = bp.x * sc;
            let ly = bp.y * sc;
            const lz = bp.z * sc;
            if (!bp.body) {
              const cf = bp.hind ? cflH : cflF;
              const sf = bp.hind ? sflH : sflF;
              const angX = Math.abs(lx);
              lx = bp.side * angX * cf;
              ly = ly + angX * sf;
            }
            const py1 = ly * cpt - lz * spt;
            const pz1 = ly * spt + lz * cpt;
            const wx = tr.x + lx * chd + pz1 * shd;
            const wy = tr.y + py1;
            const wz = tr.z - lx * shd + pz1 * chd;

            const pr = project(wx, wy, wz);
            if (!pr) continue;
            const shimmer = bp.body ? 1.0 : 0.72 + 0.52 * Math.abs(bp.hind ? sflH : sflF) + 0.24 * bp.u;
            plot(pr[0], pr[1], pr[2], bp.r * shimmer, bp.g * shimmer, bp.b * shimmer, bp.body ? 0 : Math.min(240, 145 + bp.u * 75), isReal ? 1 : 0);
          }
        }
      }

      // --- 4. Vẽ buffer điểm ảnh theo mode ---
      this.rasterizeFrame(state);

      // --- 5. Compositing: Studio Backdrop + Bokeh + Phản chiếu sàn + Cánh hoa sau + Frame + Bloom + Cánh hoa trước + Tia sao ---
      const ctx = this.ctx;
      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      // 5a. Nền Studio Gradient sang trọng
      const isPureAscii = this.mode.kind === "ascii";
      const bgGrad = ctx.createRadialGradient(
        this.vw * 0.5, this.vh * 0.42, this.vw * 0.04,
        this.vw * 0.5, this.vh * 0.48, Math.max(this.vw, this.vh) * 0.72
      );
      const tin = isPureAscii ? [10, 6, 12] : lt.bgInner;
      const tout = isPureAscii ? [0, 0, 0] : lt.bgOuter;
      const b0 = pal.bokehColors[0];
      const inR = Math.round(tin[0] * 0.78 + b0[0] * 0.06);
      const inG = Math.round(tin[1] * 0.78 + b0[1] * 0.06);
      const inB = Math.round(tin[2] * 0.78 + b0[2] * 0.06);
      bgGrad.addColorStop(0, `rgb(${inR},${inG},${inB})`);
      bgGrad.addColorStop(1, `rgb(${tout[0]},${tout[1]},${tout[2]})`);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, this.vw, this.vh);

      // 5b. Đốm bokeh ánh sáng hậu cảnh (f/1.4 lens feel)
      if (state.showBokeh) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < this.bokehs.length; i++) {
          const b = this.bokehs[i];
          const col = pal.bokehColors[b.colIdx % pal.bokehColors.length];
          const pulse = 0.65 + 0.35 * Math.sin(animTime * 0.8 + b.ph);
          const bx = b.x * this.vw;
          const by = b.y * this.vh;
          const br = b.rFrac * Math.min(this.vw, this.vh);
          const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
          g.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${(b.alpha * pulse).toFixed(3)})`);
          g.addColorStop(0.7, `rgba(${col[0]},${col[1]},${col[2]},${(b.alpha * 0.35 * pulse).toFixed(3)})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(bx, by, br, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }

      // 5c. Cánh hoa rơi lớp PHÍA SAU bó hoa
      const ox = (this.vw - this.frameW) * 0.5;
      const oy = (this.vh - this.frameH) * 0.5;
      if (state.showPetals) {
        this.drawPetals(ctx, project, ox, oy, dist, true, animTime);
      }

      // 5d. Phản chiếu sàn tối tinh tế bên dưới chân giấy gói
      if (state.showReflection) {
        const baseProj = project(0, -5.25, 0);
        if (baseProj) {
          const baseScreenY = oy + baseProj[1] * ch;
          if (baseScreenY > this.vh * 0.15 && baseScreenY < this.vh + 80) {
            this.drawFloorReflection(ctx, ox, oy, baseScreenY);
          }
        }
      }

      // 5e. Vẽ bó hoa chính
      ctx.imageSmoothingEnabled = isReal;
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(this.frameCanvas, ox, oy, this.frameW, this.frameH);

      // 5f. Bloom 2 lớp mượt mà (Glow)
      if (state.bloom > 0.01) {
        const bStr = state.bloom;
        ctx.globalCompositeOperation = "lighter";
        ctx.imageSmoothingEnabled = true;

        this.bloomCtxB.clearRect(0, 0, this.bloomW, this.bloomH);
        this.bloomCtxB.filter = "blur(4px)";
        this.bloomCtxB.drawImage(this.bloomCanvasA, 0, 0, this.bloomW, this.bloomH);
        this.bloomCtxB.filter = "none";
        ctx.globalAlpha = Math.min(0.95, 0.42 * bStr);
        ctx.drawImage(this.bloomCanvasB, ox, oy, this.frameW, this.frameH);

        this.bloomCtxB.clearRect(0, 0, this.bloomW, this.bloomH);
        this.bloomCtxB.filter = "blur(12px)";
        this.bloomCtxB.drawImage(this.bloomCanvasA, 0, 0, this.bloomW, this.bloomH);
        this.bloomCtxB.filter = "none";
        ctx.globalAlpha = Math.min(0.95, 0.62 * bStr);
        ctx.drawImage(this.bloomCanvasB, ox, oy, this.frameW, this.frameH);
        ctx.globalAlpha = 1;
      }

      // 5g. Cánh hoa rơi lớp PHÍA TRƯỚC bó hoa
      ctx.globalCompositeOperation = "source-over";
      if (state.showPetals) {
        this.drawPetals(ctx, project, ox, oy, dist, false, animTime);
      }

      // 5h. Tia sáng ngôi sao 4 cánh lấp lánh trên giọt sương & bao phấn (có kiểm tra che khuất Z-buffer!)
      if (state.showDew !== false && rawBuild > 0.45) {
        this.drawStarburstGlints(ctx, ox, oy, project, animTime, rawBuild, gdx, gdy, gdz, zBuf, cols, rows, cw, ch);
      }

      ctx.restore();
    }

    drawFloorReflection(ctx, ox, oy, baseScreenY) {
      const rw = this.reflCanvas.width;
      const rh = this.reflCanvas.height;
      const rCtx = this.reflCtx;
      rCtx.clearRect(0, 0, rw, rh);
      rCtx.save();
      rCtx.globalCompositeOperation = "source-over";
      rCtx.translate(0, 0);
      rCtx.scale(1, -1);
      // Cắt phần đáy bó hoa lộn ngược ngay dưới baseScreenY
      const srcY = baseScreenY - oy;
      const srcH = Math.min(rh, Math.max(0, srcY));
      if (srcH < 4) { rCtx.restore(); return; }
      rCtx.drawImage(this.frameCanvas, 0, srcY - srcH, rw, srcH, 0, -srcH, rw, srcH);
      rCtx.restore();

      // Mặt nạ mờ dần theo chiều dọc
      rCtx.save();
      rCtx.globalCompositeOperation = "destination-in";
      const fade = rCtx.createLinearGradient(0, 0, 0, rh);
      fade.addColorStop(0, "rgba(255,255,255,0.28)");
      fade.addColorStop(0.55, "rgba(255,255,255,0.08)");
      fade.addColorStop(1, "rgba(255,255,255,0)");
      rCtx.fillStyle = fade;
      rCtx.fillRect(0, 0, rw, rh);
      rCtx.restore();

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.72;
      ctx.drawImage(this.reflCanvas, ox, baseScreenY - 2, rw, rh * 0.72);
      ctx.restore();
    }

    drawPetals(ctx, project, ox, oy, dist, isBackPass, animTime) {
      const { cw, ch, pal } = this;
      const paletteCols = pal.petalPalette;
      ctx.save();
      for (let i = 0; i < this.petals.length; i++) {
        const p = this.petals[i];
        const pr = project(p.x, p.y, p.z);
        if (!pr) continue;
        const depth = pr[2];
        if (isBackPass ? depth <= dist : depth > dist) continue;
        const sx = ox + pr[0] * cw;
        const sy = oy + pr[1] * ch;
        if (sx < -40 || sx > this.vw + 40 || sy < -40 || sy > this.vh + 40) continue;

        const scalePx = clamp((p.size * this.vh * 0.9) / depth, 3.2, 22);
        const col = paletteCols[p.colIdx % paletteCols.length];
        const flip = Math.cos(animTime * 2.2 + p.ph);
        const alpha = clamp(isBackPass ? 0.34 : 0.62, 0, 0.8) * clamp(1.4 - depth * 0.08, 0.25, 1.0);

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(p.rot);
        ctx.scale(1, 0.35 + 0.65 * Math.abs(flip));
        ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(0, -scalePx);
        ctx.bezierCurveTo(scalePx * 0.95, -scalePx * 0.35, scalePx * 0.75, scalePx * 0.85, 0, scalePx);
        ctx.bezierCurveTo(-scalePx * 0.75, scalePx * 0.85, -scalePx * 0.95, -scalePx * 0.35, 0, -scalePx);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    drawStarburstGlints(ctx, ox, oy, project, animTime, rawBuild, gdx, gdy, gdz, zBuf, cols, rows, cw, ch) {
      const glints = this.cloud.glints;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      for (let i = 0; i < glints.length; i++) {
        const gl = glints[i];
        if (rawBuild < gl.ord * 0.86) continue;
        const twinkle = Math.pow(Math.max(0, Math.sin(animTime * 2.9 + gl.phase)), 5.0);
        if (twinkle < 0.08) continue;

        const sw = gl.sway || 0;
        const gi = gl.grp || 0;
        const wx = gl.x + gdx[gi] * sw;
        const wy = gl.y + gdy[gi] * sw;
        const wz = gl.z + gdz[gi] * sw;
        const pr = project(wx, wy, wz);
        if (!pr) continue;
        const ix = pr[0] | 0;
        const iy = pr[1] | 0;
        if (ix < 0 || ix >= cols || iy < 0 || iy >= rows) continue;
        // Kiểm tra che khuất Z-buffer để tia sao không xuyên qua hoa mặt trước
        if (pr[2] > zBuf[iy * cols + ix] + 0.28) continue;

        const sx = ox + pr[0] * cw;
        const sy = oy + pr[1] * ch;
        const radius = (7 + twinkle * 11) * gl.size;
        const alpha = twinkle * 0.92;

        ctx.save();
        ctx.translate(sx, sy);
        ctx.globalAlpha = alpha;
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 0.45);
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(0.4, `rgba(${gl.r},${gl.g},${gl.b},0.65)`);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.45, 0, TAU);
        ctx.fill();

        // 4 cánh tia sao mảnh sắc
        ctx.strokeStyle = `rgba(${gl.r},${gl.g},${gl.b},${(alpha * 0.9).toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(-radius, 0); ctx.lineTo(radius, 0);
        ctx.moveTo(0, -radius); ctx.lineTo(0, radius);
        ctx.stroke();

        ctx.strokeStyle = "rgba(255,255,255,0.85)";
        ctx.lineWidth = 0.8;
        const d = radius * 0.42;
        ctx.beginPath();
        ctx.moveTo(-d, -d); ctx.lineTo(d, d);
        ctx.moveTo(-d, d); ctx.lineTo(d, -d);
        ctx.stroke();

        ctx.restore();
      }

      ctx.restore();
    }

    rasterizeFrame() {
      const { cols, rows, cw, ch, frameW, frameH, pix32, rBuf, gBuf, bBuf, lumBuf, glowBuf, bloom32, bloomW, bloomH } = this;
      const kindMode = this.mode.kind;
      const isMosaic = kindMode === "mosaic";
      const isAscii = kindMode === "ascii";
      const isDots = kindMode === "dots";
      const isReal = kindMode === "realistic";
      const rampLen = this.mode.ramp.length;
      const atlas = (isMosaic || isAscii) ? this.getAtlas(this.mode.ramp, cw, ch) : null;

      // Đặt nền trong suốt đen (dùng lighter composite)
      pix32.fill(0xff000000);
      bloom32.fill(0xff000000);

      for (let ry = 0; ry < rows; ry++) {
        const rowOff = ry * cols;
        const py0 = ry * ch;
        for (let rx = 0; rx < cols; rx++) {
          const idx = rowOff + rx;
          const lum = lumBuf[idx];
          if (lum < 2) continue;

          const r = rBuf[idx];
          const g = gBuf[idx];
          const b = bBuf[idx];
          const px0 = rx * cw;

          if (kindMode === "halfblock" || isReal) {
            const c32 = (255 << 24) | (b << 16) | (g << 8) | r;
            for (let y = 0; y < ch; y++) {
              let pIdx = (py0 + y) * frameW + px0;
              for (let x = 0; x < cw; x++) {
                pix32[pIdx++] = c32;
              }
            }
          } else if (isDots) {
            const rad = Math.min(cw, ch) * 0.48;
            const cxh = cw * 0.5 - 0.5;
            const cyh = ch * 0.5 - 0.5;
            const r2 = rad * rad;
            for (let y = 0; y < ch; y++) {
              const dy = y - cyh;
              for (let x = 0; x < cw; x++) {
                const dx = x - cxh;
                const d2 = dx * dx + dy * dy;
                if (d2 <= r2) {
                  const fall = 1 - Math.sqrt(d2) / (rad + 0.3);
                  const k = Math.min(1, fall * 1.48);
                  const rr = Math.min(255, (r * k) | 0);
                  const gg = Math.min(255, (g * k) | 0);
                  const bb = Math.min(255, (b * k) | 0);
                  pix32[(py0 + y) * frameW + px0 + x] = (255 << 24) | (bb << 16) | (gg << 8) | rr;
                }
              }
            }
          } else {
            const li = Math.min(rampLen - 1, Math.max(1, Math.floor((lum / 255) * rampLen)));
            const glyph = atlas[li];

            if (isMosaic) {
              const bgR = (r * 0.60) | 0;
              const bgG = (g * 0.60) | 0;
              const bgB = (b * 0.60) | 0;
              const bg32 = (255 << 24) | (bgB << 16) | (bgG << 8) | bgR;
              for (let y = 0; y < ch; y++) {
                let pIdx = (py0 + y) * frameW + px0;
                for (let x = 0; x < cw; x++) {
                  pix32[pIdx++] = bg32;
                }
              }
            }

            const fgR = Math.min(255, (r * (isAscii ? 1.24 : 1.36)) | 0);
            const fgG = Math.min(255, (g * (isAscii ? 1.24 : 1.36)) | 0);
            const fgB = Math.min(255, (b * (isAscii ? 1.24 : 1.36)) | 0);
            const xs = glyph.xs;
            const ys = glyph.ys;
            const al = glyph.al;

            if (isMosaic) {
              const bgR = (r * 0.60) | 0;
              const bgG = (g * 0.60) | 0;
              const bgB = (b * 0.60) | 0;
              for (let k = 0; k < xs.length; k++) {
                const a = al[k];
                const rr = (bgR + (fgR - bgR) * a) | 0;
                const gg = (bgG + (fgG - bgG) * a) | 0;
                const bb = (bgB + (fgB - bgB) * a) | 0;
                pix32[(py0 + ys[k]) * frameW + px0 + xs[k]] = (255 << 24) | (bb << 16) | (gg << 8) | rr;
              }
            } else {
              for (let k = 0; k < xs.length; k++) {
                const a = al[k];
                const rr = (fgR * a) | 0;
                const gg = (fgG * a) | 0;
                const bb = (fgB * a) | 0;
                pix32[(py0 + ys[k]) * frameW + px0 + xs[k]] = (255 << 24) | (bb << 16) | (gg << 8) | rr;
              }
            }
          }

          // Ghi năng lượng phát sáng vào buffer bloom
          const gw = glowBuf[idx];
          if (gw > 6 || lum > 175) {
            const strength = Math.max(gw / 255, (lum - 165) / 195);
            const bx = Math.min(bloomW - 1, (px0 >> 2));
            const by = Math.min(bloomH - 1, (py0 >> 2));
            const bIdx = by * bloomW + bx;
            const cur = bloom32[bIdx];
            const nr = Math.min(255, (cur & 255) + Math.round(r * strength * 0.85));
            const ng = Math.min(255, ((cur >> 8) & 255) + Math.round(g * strength * 0.85));
            const nb = Math.min(255, ((cur >> 16) & 255) + Math.round(b * strength * 0.85));
            bloom32[bIdx] = (255 << 24) | (nb << 16) | (ng << 8) | nr;
          }
        }
      }

      this.frameCtx.putImageData(this.imgData, 0, 0);
      this.bloomCtxA.putImageData(this.bloomImg, 0, 0);
    }
  }

  App.BouquetRenderer = BouquetRenderer;
})(window.BouquetApp);
