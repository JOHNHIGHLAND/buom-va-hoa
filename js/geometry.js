window.BouquetApp = window.BouquetApp || {};

(function (App) {
  "use strict";

  const {
    TAU,
    GOLDEN,
    clamp,
    interp,
    mix3,
    cross3,
    norm3,
    hash3,
    flowerFrame,
    localToWorld,
    dirToWorld,
    PointCloudBuilder
  } = App.math;

  const DOME_CENTER = App.DOME_CENTER;

  function addPaperAndRibbon(cloud, pal) {
    // 1. Hai lớp giấy gói xếp ly kiểu Hàn Quốc (anchored -> group 0)
    const paperLayers = [
      {
        nTheta: 172,
        nS: 64,
        pleatFreq: 14,
        pleatAmp: 0.095,
        rProf: [0.36, 0.30, 0.27, 0.56, 1.38, 2.28, 2.74],
        yProf: [-5.25, -4.10, -2.90, -1.78, -0.78, -0.02, 0.56],
        shadeMul: 1.0,
        ordLo: 0.03,
        ordHi: 0.31
      },
      {
        nTheta: 156,
        nS: 56,
        pleatFreq: 12,
        pleatAmp: 0.075,
        rProf: [0.28, 0.24, 0.22, 0.48, 1.24, 2.08, 2.46],
        yProf: [-5.05, -4.00, -2.85, -1.74, -0.72, 0.06, 0.72],
        shadeMul: 0.85,
        ordLo: 0.05,
        ordHi: 0.33
      }
    ];
    const sKnots = [0.0, 0.17, 0.34, 0.50, 0.70, 0.88, 1.0];

    paperLayers.forEach((layer, li) => {
      for (let is = 0; is < layer.nS; is++) {
        const s = is / (layer.nS - 1);
        const rBase = interp(s, sKnots, layer.rProf);
        const yBase = interp(s, sKnots, layer.yProf);
        const skirtFlare = Math.max(0, 0.34 - s) * 1.45;
        const topSpread = Math.max(0, s - 0.52) / 0.48;

        for (let it = 0; it < layer.nTheta; it++) {
          const th = (it / layer.nTheta) * TAU;
          const backRise = (0.5 - 0.5 * Math.sin(th)) * 1.18 * Math.pow(topSpread, 1.35);
          const wingBack = Math.pow(Math.max(0, -Math.sin(th)), 1.65) * 0.42 * topSpread;
          const pleatPhase = th * layer.pleatFreq + li * 1.3 + Math.sin(s * 5.0) * 0.42;
          const pleat = Math.sin(pleatPhase) * (0.28 + 0.72 * Math.abs(s - 0.34));
          const wave = Math.sin(th * 5.0 + li * 0.8) * 0.14 * Math.pow(topSpread, 1.15);
          const edgeFold = Math.sin(th * 7.0 + li * 2.1) * 0.085 * topSpread;
          const crinkle = (hash3(it, is, li) - 0.5) * 0.015;

          const r = rBase + pleat * layer.pleatAmp * (1.0 + skirtFlare + topSpread * 0.82) + wingBack + crinkle;
          const y = yBase + backRise + wave + edgeFold - Math.abs(Math.sin(pleatPhase)) * 0.032 * topSpread;
          const x = r * Math.cos(th);
          const z = r * Math.sin(th);

          const drdth = Math.cos(pleatPhase) * layer.pleatFreq * layer.pleatAmp;
          const nr = norm3([
            Math.cos(th) + Math.sin(th) * drdth * 0.42,
            s > 0.35 ? 0.30 : -0.18,
            Math.sin(th) - Math.cos(th) * drdth * 0.42
          ]);

          const foldLight = 0.5 + 0.5 * Math.sin(pleatPhase + 0.65);
          let col = mix3(pal.paperDark, pal.paperMid, foldLight);
          col = mix3(col, pal.paperLight, Math.pow(topSpread, 0.9) * (0.28 + 0.54 * foldLight));
          if (s > 0.945 || s < 0.025) {
            col = mix3(col, pal.paperRim, 0.80);
          } else {
            col = mix3(col, pal.paperRim, Math.max(0, 1 - Math.abs(Math.cos(pleatPhase)) * 3.0) * 0.28);
          }
          col = [col[0] * layer.shadeMul, col[1] * layer.shadeMul, col[2] * layer.shadeMul];

          const glow = s > 0.96 ? 0.36 : 0;
          const ord = layer.ordLo + s * (layer.ordHi - layer.ordLo) * 0.68 + ((th + Math.PI) / TAU) * 0.08;
          cloud.add([x, y, z], nr, col, ord, glow, 0, 0, 0);
        }
      }
    });

    // Viền giấy lụa trắng mặt trước tạo điểm nhấn
    for (let it = 0; it < 156; it++) {
      const th = (it / 156) * TAU;
      if (Math.sin(th) > -0.12) {
        const y = -0.30 + 0.14 * Math.sin(th * 6.0) + 0.10 * Math.cos(th * 3.0);
        const r = 1.98 + 0.12 * Math.sin(th * 10.0);
        const x = r * Math.cos(th);
        const z = r * Math.sin(th);
        cloud.add([x, y, z], norm3([Math.cos(th), 0.35, Math.sin(th)]), pal.paperRim, 0.34, 0.30, 0, 0, 0);
      }
    }

    // 2. Dải ruy băng lụa satin (ring, nút thắt, 2 vòng nơ kép, 2 đuôi chữ V)
    const ribbonY = -2.86;
    const ribbonR = 0.355;
    for (let iy = 0; iy < 12; iy++) {
      const ty = iy / 11;
      const y = ribbonY + (ty - 0.5) * 0.44;
      for (let it = 0; it < 112; it++) {
        const th = (it / 112) * TAU;
        const r = ribbonR + 0.025 * Math.cos(th * 2.0) + 0.012 * Math.sin(ty * Math.PI);
        const silk = 0.5 + 0.5 * Math.sin(ty * Math.PI * 2.0 + Math.cos(th) * 1.15);
        const edge = Math.abs(ty - 0.5) > 0.42 ? 0.65 : 0;
        const col = mix3(mix3(pal.ribbonDark, pal.ribbonLight, silk), pal.ribbonWhite, edge * 0.7);
        cloud.add([r * Math.cos(th), y, r * Math.sin(th)], [Math.cos(th), 0.15, Math.sin(th)], col, 0.18 + ty * 0.05, edge ? 0.38 : 0.08, 1, 0, 0);
      }
    }

    // Nút thắt giữa
    for (let iu = 0; iu < 20; iu++) {
      const u = iu / 19;
      for (let iv = 0; iv < 22; iv++) {
        const v = (iv / 22) * TAU;
        const x = (u - 0.5) * 0.38;
        const z = ribbonR + 0.18 + Math.cos(v) * 0.145 * (1 - 0.14 * Math.abs(u - 0.5));
        const y = ribbonY + Math.sin(v) * 0.165;
        const silk = 0.5 + 0.5 * Math.sin(v + u * 2.2);
        const col = mix3(pal.ribbonDark, pal.ribbonWhite, silk * 0.85);
        cloud.add([x, y, z], norm3([0.1 * (u - 0.5), Math.sin(v), Math.cos(v)]), col, 0.25, 0.18, 1, 0, 0);
      }
    }

    // Vòng nơ đôi mỗi bên
    [-1, 1].forEach((side) => {
      [0, 1].forEach((lIdx) => {
        const lift = lIdx === 0 ? 0.16 : -0.14;
        const scale = lIdx === 0 ? 1.0 : 0.84;
        for (let iu = 0; iu < 34; iu++) {
          const u = iu / 33;
          const a = u * Math.PI;
          const rLoop = Math.sin(a) * 0.90 * scale;
          const lx = side * (0.14 + rLoop);
          const ly = ribbonY + Math.sin(a * 2.0) * 0.22 + Math.sin(a) * lift;
          const lz = ribbonR + 0.22 + Math.sin(a) * (0.30 + 0.14 * lIdx) - Math.cos(a) * 0.08;
          for (let iv = 0; iv < 17; iv++) {
            const v = iv / 16 - 0.5;
            const width = (0.19 + 0.21 * Math.sin(a)) * scale;
            const wx = lx;
            const wy = ly + v * width;
            const wz = lz + Math.cos(v * Math.PI) * 0.095;
            const silk = 0.5 + 0.5 * Math.sin(u * Math.PI * 2.1 + v * 2.5);
            const rim = Math.abs(v) > 0.41 ? 0.56 : 0;
            const col = mix3(mix3(pal.ribbonDark, pal.ribbonLight, silk), pal.ribbonWhite, rim);
            cloud.add([wx, wy, wz], norm3([side * 0.35, v * 0.85, 0.88]), col, 0.24 + u * 0.10, rim ? 0.34 : 0.08, 1, 0, 0);
          }
        }
      });
    });

    // Hai đuôi ruy băng rủ chữ V (đung đưa rất khẽ theo gió -> riêng group!)
    [-1, 1].forEach((side) => {
      const grp = cloud.allocGroup();
      for (let iu = 0; iu < 48; iu++) {
        const u = iu / 47;
        const width = 0.23 + 0.07 * u;
        const cx = side * (0.16 + 0.52 * u + 0.14 * Math.sin(u * Math.PI * 1.15));
        const cy = ribbonY - 0.09 - 1.72 * u;
        const cz = ribbonR + 0.18 + 0.20 * Math.sin(u * 3.1) + 0.12 * u;
        for (let iv = 0; iv < 16; iv++) {
          const v = iv / 15 - 0.5;
          if (u > 0.87 && Math.abs(v) < ((u - 0.87) / 0.13) * 0.48) continue;
          const x = cx + v * width * 0.94;
          const y = cy;
          const z = cz + Math.cos(v * Math.PI) * 0.06 + v * width * 0.22 * side;
          const silk = 0.5 + 0.5 * Math.sin(u * 5.2 + v * 3.0);
          const col = mix3(pal.ribbonDark, pal.ribbonWhite, silk * 0.78 + (Math.abs(v) > 0.41 ? 0.22 : 0));
          cloud.add([x, y, z], norm3([side * 0.20, 0.12, 0.96]), col, 0.24 + u * 0.13, Math.abs(v) > 0.42 ? 0.26 : 0.05, 1, grp, Math.pow(u, 1.4) * 0.35);
        }
      }
    });
  }

  function addGreeneryAndEucalyptus(cloud, pal) {
    // Vòm lá nền sâu (anchored)
    for (let i = 0; i < 40; i++) {
      const th = (i / 40) * TAU;
      for (let j = 0; j < 42; j++) {
        const phi = 0.08 + (j / 41) * (Math.PI * 0.48);
        const r = 1.62 + 0.16 * Math.sin(th * 6.0 + phi * 4.0);
        const x = r * Math.sin(phi) * Math.cos(th);
        const y = DOME_CENTER[1] - 0.20 + r * Math.cos(phi) * 0.64;
        const z = r * Math.sin(phi) * Math.sin(th);
        const col = mix3(pal.leafDark, pal.leafMid, hash3(i, j, 9) * 0.62);
        cloud.add([x, y, z], norm3([x, y - DOME_CENTER[1] + 0.45, z]), col, 0.26 + 0.12 * (1 - phi / 1.5), 0, 2, 0, 0);
      }
    }

    // 26 lá hoa ly thon dài có gân nổi & độ bóng
    const nLeaves = 26;
    for (let il = 0; il < nLeaves; il++) {
      const grp = cloud.allocGroup();
      const th = (il / nLeaves) * TAU + hash3(il, 1, 2) * 0.22;
      const tier = il % 3;
      const baseR = tier === 0 ? 1.56 : tier === 1 ? 1.24 : 0.90;
      const baseY = tier === 0 ? 0.04 : tier === 1 ? 0.40 : 0.72;
      const base = [baseR * Math.cos(th), baseY, baseR * Math.sin(th)];
      const len = tier === 0 ? 1.38 : tier === 1 ? 1.15 : 0.92;
      const lift = tier === 0 ? 0.22 : tier === 1 ? 0.56 : 0.94;
      const axis = norm3([Math.cos(th), lift, Math.sin(th)]);
      const frame = flowerFrame(axis, hash3(il, 3, 4) * 0.7 - 0.35);

      for (let iu = 0; iu < 19; iu++) {
        const u = iu / 18;
        const width = 0.30 * Math.sin(Math.pow(u, 0.70) * Math.PI);
        const arch = -0.34 * u * u;
        for (let iv = 0; iv < 10; iv++) {
          const v = (iv / 9 - 0.5) * 2;
          const lx = v * width;
          const ly = u * len;
          const lz = arch + Math.abs(v) * 0.055;
          const pos = localToWorld(base, frame, lx, ly, lz);
          const nrm = dirToWorld(frame, v * 0.42, 0.26, 0.88);
          const midrib = Math.exp(-v * v * 15.0);
          let col = mix3(pal.leafDark, pal.leafMid, 0.24 + 0.56 * u);
          col = mix3(col, pal.leafLight, midrib * 0.42 + u * 0.26);
          cloud.add(pos, nrm, col, 0.30 + u * 0.14 + (il / nLeaves) * 0.05, 0, 2, grp, u * 0.55);
        }
      }
      if (il % 4 === 0) {
        const uD = 0.68;
        const posD = localToWorld(base, frame, 0.02, uD * len, -0.34 * uD * uD + 0.04);
        addDewdrop(cloud, posD, dirToWorld(frame, 0, 0.4, 0.92), 0.48 + (il / nLeaves) * 0.05, grp, uD * 0.55);
      }
    }

    // 8 cành Bạc Hà / Khuynh Diệp (Eucalyptus) vươn cao duyên dáng ở viền bó
    const eucCount = 8;
    for (let ie = 0; ie < eucCount; ie++) {
      const grp = cloud.allocGroup();
      const th = (ie / eucCount) * TAU + 0.34 + (hash3(ie, 5, 7) - 0.5) * 0.24;
      const base = [1.05 * Math.cos(th), 0.50, 1.05 * Math.sin(th)];
      const len = 2.38 + hash3(ie, 2, 9) * 0.45;
      const outR = 0.56 + hash3(ie, 8, 1) * 0.25;
      const stemDir = norm3([Math.cos(th) * outR, 1.0, Math.sin(th) * outR]);
      const frame = flowerFrame(stemDir, th);

      // Thân nhánh mảnh
      for (let is = 0; is < 26; is++) {
        const u = is / 25;
        const pos = localToWorld(base, frame, Math.sin(u * 2.2) * 0.08, u * len, u * u * 0.22);
        cloud.add(pos, stemDir, mix3(pal.eucDark, pal.eucLight, 0.25 + u * 0.2), 0.34 + u * 0.14, 0, 2, grp, u * 0.92);
      }

      // 8 cặp lá tròn bạc đối xứng
      for (let pair = 1; pair <= 8; pair++) {
        const u = 0.22 + (pair / 8.5) * 0.76;
        const center = localToWorld(base, frame, Math.sin(u * 2.2) * 0.08, u * len, u * u * 0.22);
        const leafSize = (0.21 + 0.06 * Math.sin(u * Math.PI)) * (1 - u * 0.26);
        [-1, 1].forEach((side) => {
          const leafAngle = pair * 0.85;
          const dirX = Math.cos(leafAngle) * side;
          const dirZ = Math.sin(leafAngle) * side;
          const lAxis = norm3(dirToWorld(frame, dirX * 0.85, 0.36, dirZ * 0.85));
          const lF = flowerFrame(lAxis, 0.2 * side);
          for (let ir = 0; ir <= 3; ir++) {
            const rFrac = ir / 3;
            const nA = ir === 0 ? 1 : 6;
            for (let ia = 0; ia < nA; ia++) {
              const a = (ia / nA) * TAU;
              const lx = Math.cos(a) * rFrac * leafSize;
              const ly = 0.05 + rFrac * leafSize * 0.92 + Math.sin(a) * rFrac * leafSize * 0.45;
              const lz = rFrac * rFrac * 0.04;
              const pos = localToWorld(center, lF, lx, ly, lz);
              const nrm = dirToWorld(lF, lx * 0.3, 0.35, 0.9);
              const col = mix3(pal.eucDark, pal.eucLight, 0.35 + rFrac * 0.42 + u * 0.22);
              cloud.add(pos, nrm, col, 0.36 + u * 0.16, rFrac > 0.8 ? 0.08 : 0, 2, grp, u * 0.95);
            }
          }
        });
      }
    }
  }

  // 1. Hoa Ly Stargazer
  function addLily(cloud, pal, center, axis, scale, spin, ordBase) {
    const grp = cloud.allocGroup();
    const frame = flowerFrame(axis, spin);
    const nU = 28;
    const nV = 18;
    const pLen = 1.24 * scale;

    for (let ip = 0; ip < 6; ip++) {
      const outer = ip % 2 === 0;
      const az = (ip / 6) * TAU + (outer ? 0 : 0.045);
      const ca = Math.cos(az);
      const sa = Math.sin(az);
      const maxW = (outer ? 0.36 : 0.41) * scale;

      for (let iu = 0; iu < nU; iu++) {
        const u = iu / (nU - 1);
        const wEnv = maxW * Math.sin(Math.pow(u, 0.62) * Math.PI) * (0.17 + 0.83 * Math.min(1, u * 4.5));
        const rCenter = (0.04 + 0.94 * u + 0.18 * u * u) * pLen;
        const hCenter = (0.28 * Math.pow(u, 0.72) - 0.56 * Math.pow(u, 2.38)) * pLen + (outer ? 0 : 0.04 * scale);

        for (let iv = 0; iv < nV; iv++) {
          const v = (iv / (nV - 1) - 0.5) * 2;
          const ruffle = 0.068 * Math.pow(Math.abs(v), 1.65) * Math.sin(u * 13.5 + ip * 1.4) * scale;
          const cup = 0.095 * (1 - v * v) * Math.sin(u * Math.PI) * scale;
          const lat = v * wEnv;

          const lx = rCenter * ca - lat * sa;
          const lz = rCenter * sa + lat * ca;
          const ly = hCenter + cup + ruffle - Math.abs(v) * 0.042 * scale;

          const pos = localToWorld(center, frame, lx, ly, lz);
          const nrm = dirToWorld(frame, ca * (0.48 + 0.34 * u) - sa * v * 0.45, 0.88 - 0.55 * u, sa * (0.48 + 0.34 * u) + ca * v * 0.45);

          let col = mix3(pal.lilyCore, pal.lilyMid, Math.min(1, Math.abs(v) * 1.25 + u * 0.34));
          const whiteRim = Math.max(0, Math.abs(v) - 0.50) / 0.50;
          const tipWhite = Math.max(0, u - 0.73) / 0.27;
          col = mix3(col, pal.lilyWhite, clamp(whiteRim * 0.95 + tipWhite * 0.88, 0, 1));
          const throat = Math.exp(-u * 6.5);
          col = mix3(col, pal.lilyThroat, throat * 0.82);

          const spotNoise = hash3(iu, iv, ip * 17 + spin * 10);
          if (u > 0.14 && u < 0.74 && Math.abs(v) < 0.68 && spotNoise > 0.855) {
            col = mix3(col, pal.lilySpot, 0.84);
          }

          const midGlow = Math.abs(v) < 0.07 ? 0.16 : 0;
          const glow = clamp(Math.max(whiteRim * 0.32, tipWhite * 0.42, midGlow), 0, 0.52);
          cloud.add(pos, nrm, col, ordBase + u * 0.075, glow, 4, grp, 0.52 + u * 0.42);
        }
      }

      // Giọt sương mai long lanh trên mép cánh ngoài
      if (outer && ip % 2 === 0) {
        const u = 0.52 + hash3(ip, spin, 5) * 0.20;
        const v = (ip === 0 ? 0.55 : -0.48);
        const wEnv = maxW * Math.sin(Math.pow(u, 0.62) * Math.PI);
        const rC = (0.04 + 0.94 * u + 0.18 * u * u) * pLen;
        const hC = (0.28 * Math.pow(u, 0.72) - 0.56 * Math.pow(u, 2.38)) * pLen + 0.06 * scale;
        const dPos = localToWorld(center, frame, rC * ca - v * wEnv * sa, hC + 0.04 * scale, rC * sa + v * wEnv * ca);
        addDewdrop(cloud, dPos, dirToWorld(frame, ca * 0.35, 0.92, sa * 0.35), ordBase + 0.09, grp, 0.78);
      }

      // Nhụy hoa dài + bao phấn phát sáng
      const sAz = az + Math.PI / 6;
      const sc = Math.cos(sAz);
      const ss = Math.sin(sAz);
      for (let is = 1; is <= 12; is++) {
        const t = is / 12;
        const sr = (0.04 + 0.30 * t + 0.14 * t * t) * pLen;
        const sy = (0.05 + 0.68 * t) * pLen;
        const p = localToWorld(center, frame, sr * sc, sy, sr * ss);
        cloud.add(p, dirToWorld(frame, sc * 0.3, 0.95, ss * 0.3), mix3(pal.lilyThroat, pal.lilyWhite, t * 0.8), ordBase + 0.055 + t * 0.03, 0.14, 5, grp, 0.75 + t * 0.25);
      }
      const tip = localToWorld(center, frame, 0.48 * pLen * sc, 0.73 * pLen, 0.48 * pLen * ss);
      for (let ia = 0; ia < 22; ia++) {
        const ang = (ia / 22) * TAU;
        const off = (ia / 22 - 0.5) * 0.21 * scale;
        const p = localToWorld(
          tip,
          frame,
          off * -ss + Math.cos(ang) * 0.042 * scale,
          Math.sin(ang) * 0.042 * scale,
          off * sc + Math.cos(ang) * 0.032 * scale
        );
        const col = mix3(pal.antherDark, pal.antherLight, 0.3 + 0.7 * hash3(ia, ip, 3));
        cloud.add(p, dirToWorld(frame, 0, 1, 0), col, ordBase + 0.088, 0.96, 5, grp, 0.98);
      }
      if (ip % 2 === 1) {
        cloud.addGlint(tip, pal.antherLight, ordBase + 0.09, grp, 0.98, 0.82);
      }
    }

    // Đầu nhụy trung tâm
    for (let is = 1; is <= 12; is++) {
      const t = is / 12;
      const p = localToWorld(center, frame, 0, (0.04 + 0.82 * t) * pLen, 0);
      const col = is >= 11 ? [255, 250, 224] : mix3(pal.lilyThroat, pal.lilyWhite, t * 0.72);
      cloud.add(p, dirToWorld(frame, 0, 1, 0), col, ordBase + 0.09, is >= 11 ? 0.65 : 0.10, 5, grp, 0.85);
    }
    cloud.speciesCounts.lily += 1;
  }

  function addLilyBud(cloud, pal, center, axis, scale, ordBase) {
    const grp = cloud.allocGroup();
    const frame = flowerFrame(axis, 0.4);
    for (let iu = 0; iu < 16; iu++) {
      const u = iu / 15;
      const rad = 0.21 * scale * Math.sin(Math.pow(u, 0.72) * Math.PI);
      const nA = Math.max(8, Math.round(18 * (0.4 + rad / (0.21 * scale))));
      for (let ia = 0; ia < nA; ia++) {
        const a = (ia / nA) * TAU;
        const lobe = 1 + 0.12 * Math.cos(a * 3.0);
        const pos = localToWorld(center, frame, Math.cos(a) * rad * lobe, u * 0.98 * scale, Math.sin(a) * rad * lobe);
        const col = u < 0.34 ? mix3(pal.leafMid, pal.lilyThroat, u * 2.5) : mix3(pal.lilyCore, pal.lilyWhite, (u - 0.34) * 1.15);
        cloud.add(pos, dirToWorld(frame, Math.cos(a), 0.35, Math.sin(a)), col, ordBase + u * 0.05, u > 0.82 ? 0.28 : 0, 4, grp, 0.65 + u * 0.35);
      }
    }
    cloud.speciesCounts.bud += 1;
  }

  // 2. Hoa Hồng Nhung xoắn góc vàng
  function addRose(cloud, pal, center, axis, scale, variantIdx, ordBase) {
    const grp = cloud.allocGroup();
    const frame = flowerFrame(axis, variantIdx * 1.37);
    const rv = pal.roses[variantIdx % pal.roses.length];
    const nPetals = 24;

    for (let p = 0; p < nPetals; p++) {
      const t = p / (nPetals - 1);
      const az = p * GOLDEN;
      const rBase = (0.045 + 0.34 * Math.pow(t, 1.06)) * scale;
      const tilt = 0.18 + 1.06 * Math.pow(t, 0.90);
      const pH = (0.31 + 0.41 * Math.pow(t, 0.72)) * scale;
      const span = 0.66 + 0.42 * t;

      const ca = Math.cos(az);
      const sa = Math.sin(az);
      const nU = 7;
      const nV = 10;

      for (let iu = 0; iu < nU; iu++) {
        const u = iu / (nU - 1);
        for (let iv = 0; iv < nV; iv++) {
          const v = (iv / (nV - 1) - 0.5) * 2;
          const ang = az + v * span;
          const curl = 0.155 * scale * Math.pow(u, 2.55) * (0.25 + 0.75 * Math.cos(v * 1.2)) * (0.22 + 0.85 * t);
          const wave = 0.025 * scale * Math.sin(v * 3.1 + p * 0.7) * u;
          const rad = rBase + u * Math.sin(tilt) * pH + curl + wave;
          const h = (u * Math.cos(tilt) * pH - 0.095 * scale * t * t) + 0.02 * (1 - v * v) * scale;

          const pos = localToWorld(center, frame, rad * Math.cos(ang), h, rad * Math.sin(ang));
          const nrm = dirToWorld(frame, Math.cos(ang) * (0.64 + 0.25 * u), 0.78 - 0.36 * t, Math.sin(ang) * (0.64 + 0.25 * u));

          const rimLight = Math.pow(u, 1.45) * 0.78 + t * 0.24;
          const col = mix3(rv.dark, rv.light, clamp(rimLight, 0.06, 1.0));
          cloud.add(pos, nrm, col, ordBase + t * 0.075, u > 0.88 && t > 0.5 ? 0.18 : 0, 3, grp, 0.50 + u * 0.36);
        }
      }
    }
    const rdPos = localToWorld(center, frame, 0.42 * scale, 0.16 * scale, 0.18 * scale);
    if (variantIdx % 2 === 0) {
      addDewdrop(cloud, rdPos, dirToWorld(frame, 0.5, 0.8, 0.25), ordBase + 0.08, grp, 0.72);
    }
    cloud.speciesCounts.rose += 1;
  }

  // 3. Hoa Tulip dáng cúp mềm mại
  function addTulip(cloud, pal, center, axis, scale, variantIdx, ordBase) {
    const grp = cloud.allocGroup();
    const frame = flowerFrame(axis, variantIdx * 0.91);
    const tc = pal.tulips[variantIdx % pal.tulips.length];

    // Cuống ngắn mảnh nâng nhẹ nụ tulip
    for (let is = 0; is < 10; is++) {
      const u = is / 9;
      const p = localToWorld(center, frame, 0, (-0.36 + u * 0.36) * scale, 0);
      cloud.add(p, dirToWorld(frame, 0, 0.2, 1), mix3(pal.leafDark, pal.leafMid, u), ordBase - 0.03 + u * 0.02, 0, 2, grp, 0.35 + u * 0.35);
    }

    // 6 cánh cúp bầu dục (3 ngoài, 3 trong)
    for (let ip = 0; ip < 6; ip++) {
      const outer = ip % 2 === 0;
      const az = (ip / 6) * TAU;
      const ca = Math.cos(az);
      const sa = Math.sin(az);
      const nU = 14;
      const nV = 12;

      for (let iu = 0; iu < nU; iu++) {
        const u = iu / (nU - 1);
        // Phồng tròn phần bụng rồi hơi khum ôm lại ở miệng cúp
        const rCup = (outer ? 0.06 : 0.04) + Math.sin(u * Math.PI * 0.78) * (outer ? 0.38 : 0.33);
        const hCup = u * 0.96 * scale + (outer ? -0.02 : 0.03) * scale;
        const wSpan = 0.76 * Math.sin(Math.pow(u, 0.56) * Math.PI * 0.94);

        for (let iv = 0; iv < nV; iv++) {
          const v = (iv / (nV - 1) - 0.5) * 2;
          const ang = az + v * wSpan;
          const rad = (rCup + (1 - v * v) * 0.045 * Math.sin(u * Math.PI)) * scale;
          const h = hCup - (v * v) * 0.03 * scale;
          const pos = localToWorld(center, frame, rad * Math.cos(ang), h, rad * Math.sin(ang));
          const nrm = dirToWorld(frame, Math.cos(ang) * 0.85, 0.25 + 0.35 * u, Math.sin(ang) * 0.85);
          let col = mix3(tc.base, tc.tip, Math.pow(u, 0.82));
          if (u > 0.86) col = mix3(col, [255, 248, 250], (u - 0.86) / 0.14 * 0.35);
          cloud.add(pos, nrm, col, ordBase + u * 0.07, u > 0.9 ? 0.28 : 0.06, 4, grp, 0.65 + u * 0.35);
        }
      }
    }

    // Nhụy vàng nhỏ ẩn trong lòng cúp
    for (let ia = 0; ia < 14; ia++) {
      const a = (ia / 14) * TAU;
      const p = localToWorld(center, frame, Math.cos(a) * 0.08 * scale, 0.44 * scale, Math.sin(a) * 0.08 * scale);
      cloud.add(p, dirToWorld(frame, 0, 1, 0), pal.antherLight, ordBase + 0.075, 0.55, 5, grp, 0.82);
    }
    cloud.speciesCounts.tulip += 1;
  }

  // 4. Hoa Hướng Dương rực rỡ (đĩa nhụy xoắn Fibonacci 3D + 2 tầng cánh vàng)
  function addSunflower(cloud, pal, center, axis, scale, spin, ordBase) {
    const grp = cloud.allocGroup();
    const frame = flowerFrame(axis, spin);

    // Đĩa nhụy xoắn Fibonacci có độ gồ cầu chân thực
    const nSeeds = 190;
    const diskR = 0.42 * scale;
    for (let i = 0; i < nSeeds; i++) {
      const frac = Math.sqrt((i + 0.5) / nSeeds);
      const r = frac * diskR;
      const a = i * GOLDEN;
      const h = (1 - frac * frac * 0.72) * 0.14 * scale;
      const pos = localToWorld(center, frame, Math.cos(a) * r, h, Math.sin(a) * r);
      const nrm = dirToWorld(frame, Math.cos(a) * frac * 0.45, 0.92, Math.sin(a) * frac * 0.45);
      const ring = frac > 0.66 ? (frac - 0.66) / 0.34 : 0;
      const col = mix3(pal.sunflowerCenterDark, pal.sunflowerCenterLight, 0.15 + ring * 0.82 + hash3(i, spin, 2) * 0.18);
      cloud.add(pos, nrm, col, ordBase + frac * 0.03, ring > 0.75 ? 0.16 : 0, 7, grp, 0.48);
    }

    // 2 vòng cánh vàng óng (12 cánh trước + 12 cánh sau lệch pha)
    for (let layer = 0; layer < 2; layer++) {
      const nP = 12;
      const phase = layer * (Math.PI / nP);
      const pLen = (layer === 0 ? 0.64 : 0.70) * scale;
      for (let ip = 0; ip < nP; ip++) {
        const az = (ip / nP) * TAU + phase;
        const ca = Math.cos(az);
        const sa = Math.sin(az);
        for (let iu = 0; iu < 14; iu++) {
          const u = iu / 13;
          const r = diskR * 0.88 + u * pLen;
          const w = 0.145 * scale * Math.sin(Math.pow(u, 0.58) * Math.PI);
          const droop = (layer === 0 ? 0.05 : -0.02) * scale + Math.sin(u * Math.PI) * 0.08 * scale - 0.16 * u * u * scale;
          for (let iv = 0; iv < 8; iv++) {
            const v = (iv / 7 - 0.5) * 2;
            const lx = r * ca - v * w * sa;
            const lz = r * sa + v * w * ca;
            const ly = droop + (1 - Math.abs(v)) * 0.025 * scale;
            const pos = localToWorld(center, frame, lx, ly, lz);
            const nrm = dirToWorld(frame, ca * 0.25, 0.94, sa * 0.25);
            const col = mix3(pal.sunflowerPetalDark, pal.sunflowerPetalLight, clamp(0.18 + u * 0.86 - (layer * 0.14), 0, 1));
            cloud.add(pos, nrm, col, ordBase + 0.03 + u * 0.055, u > 0.72 ? 0.28 : 0.08, 7, grp, 0.56 + u * 0.42);
          }
        }
      }
    }
    cloud.speciesCounts.sunflower += 1;
  }

  // 5. Hoa Cẩm Tú Cầu (cụm vòm tròn gồm ~18 bông hoa nhỏ 4 cánh)
  function addHydrangea(cloud, pal, center, axis, scale, seed, ordBase) {
    const grp = cloud.allocGroup();
    const frame = flowerFrame(axis, seed * 0.8);
    const nFlorets = 18;
    const domeR = 0.62 * scale;

    for (let fl = 0; fl < nFlorets; fl++) {
      const f = (fl + 0.5) / nFlorets;
      const phi = Math.acos(1 - f * 0.84); // bán cầu trên
      const th = fl * GOLDEN + seed;
      const fx = Math.sin(phi) * Math.cos(th) * domeR;
      const fy = Math.cos(phi) * domeR * 0.74;
      const fz = Math.sin(phi) * Math.sin(th) * domeR;

      const fCenter = localToWorld(center, frame, fx, fy, fz);
      const fAxis = dirToWorld(frame, Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th));
      const fFrame = flowerFrame(fAxis, fl * 0.9);
      const baseTone = hash3(fl, seed, 4);
      const petColA = mix3(pal.hydrangeaA, pal.hydrangeaB, baseTone);

      // 4 cánh nhỏ tròn mịn
      for (let ip = 0; ip < 4; ip++) {
        const a = (ip / 4) * TAU;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        for (let iu = 1; iu <= 5; iu++) {
          const u = iu / 5;
          const dist = u * 0.21 * scale;
          const w = 0.125 * scale * Math.sin(u * Math.PI * 0.88);
          for (let iv = 0; iv < 5; iv++) {
            const v = (iv / 4 - 0.5) * 2;
            const pos = localToWorld(fCenter, fFrame, dist * ca - v * w * sa, 0.025 * Math.sin(u * Math.PI) * scale, dist * sa + v * w * ca);
            const col = mix3(petColA, pal.hydrangeaC, clamp(u * 0.52 + (1 - Math.abs(v)) * 0.22, 0, 1));
            cloud.add(pos, fAxis, col, ordBase + f * 0.06, u > 0.76 ? 0.14 : 0, 4, grp, 0.58 + u * 0.25);
          }
        }
      }
      // Tâm hoa sáng li ti
      cloud.add(fCenter, fAxis, pal.hydrangeaC, ordBase + f * 0.06 + 0.01, 0.42, 5, grp, 0.62);
    }
    cloud.speciesCounts.hydrangea += 1;
  }

  // 6. Hoa Mẫu Đơn / Peony (xòe dày bồng bềnh 4 lớp)
  function addPeony(cloud, pal, center, axis, scale, seed, ordBase) {
    const grp = cloud.allocGroup();
    const frame = flowerFrame(axis, seed * 1.15);
    const nPetals = 26;

    for (let p = 0; p < nPetals; p++) {
      const t = p / (nPetals - 1);
      const az = p * GOLDEN;
      const rBase = (0.04 + 0.24 * Math.pow(t, 0.9)) * scale;
      const tilt = 0.24 + 1.12 * Math.pow(t, 0.84);
      const pH = (0.34 + 0.36 * Math.pow(t, 0.58)) * scale;
      const span = 0.58 + 0.40 * t;

      for (let iu = 0; iu < 8; iu++) {
        const u = iu / 7;
        for (let iv = 0; iv < 10; iv++) {
          const v = (iv / 9 - 0.5) * 2;
          const ang = az + v * span;
          const ruffle = 0.062 * scale * Math.pow(u, 1.35) * Math.sin(v * 5.2 + p * 1.4);
          const rad = rBase + u * Math.sin(tilt) * pH + ruffle;
          const h = u * Math.cos(tilt) * pH + 0.05 * Math.sin(u * Math.PI) * scale - 0.08 * t * t * scale;
          const pos = localToWorld(center, frame, rad * Math.cos(ang), h, rad * Math.sin(ang));
          const nrm = dirToWorld(frame, Math.cos(ang) * 0.58, 0.84 - 0.30 * t, Math.sin(ang) * 0.58);
          const col = mix3(pal.peonyInner, pal.peonyOuter, clamp(t * 0.62 + u * 0.42, 0, 1));
          cloud.add(pos, nrm, col, ordBase + t * 0.065, u > 0.85 ? 0.22 : 0.04, 3, grp, 0.52 + u * 0.38);
        }
      }
    }
    cloud.speciesCounts.peony += 1;
  }

  // 7. Hoa Cúc Họa Mi (Daisy) nhỏ xinh điểm xuyết
  function addDaisy(cloud, pal, center, axis, scale, spin, ordBase) {
    const grp = cloud.allocGroup();
    const frame = flowerFrame(axis, spin);

    // Nhụy vàng gồ tròn
    for (let i = 0; i < 64; i++) {
      const frac = Math.sqrt((i + 0.5) / 64);
      const r = frac * 0.16 * scale;
      const a = i * GOLDEN;
      const h = (1 - frac * frac) * 0.10 * scale;
      const pos = localToWorld(center, frame, Math.cos(a) * r, h, Math.sin(a) * r);
      const col = mix3([228, 134, 18], pal.daisyCore, 0.35 + (1 - frac) * 0.65);
      cloud.add(pos, dirToWorld(frame, 0, 1, 0), col, ordBase + 0.01, 0.40, 5, grp, 0.58);
    }

    // 14 cánh trắng thanh mảnh
    const nP = 14;
    for (let ip = 0; ip < nP; ip++) {
      const az = (ip / nP) * TAU;
      const ca = Math.cos(az);
      const sa = Math.sin(az);
      for (let iu = 0; iu < 10; iu++) {
        const u = iu / 9;
        const r = (0.13 + u * 0.36) * scale;
        const w = 0.056 * scale * Math.sin(Math.pow(u, 0.55) * Math.PI);
        const droop = (0.04 - 0.11 * u * u) * scale;
        for (let iv = 0; iv < 4; iv++) {
          const v = (iv / 3 - 0.5) * 2;
          const pos = localToWorld(center, frame, r * ca - v * w * sa, droop, r * sa + v * w * ca);
          const col = mix3(pal.daisyPetal, pal.daisyTip, u * 0.68);
          cloud.add(pos, dirToWorld(frame, ca * 0.25, 0.94, sa * 0.25), col, ordBase + 0.02 + u * 0.04, u > 0.72 ? 0.25 : 0.08, 4, grp, 0.62 + u * 0.35);
        }
      }
    }
    cloud.speciesCounts.daisy += 1;
  }

  // 8. Hoa Oải Hương (Lavender) vươn cao thanh thoát
  function addLavender(cloud, pal, base, axis, len, seed, ordBase) {
    const grp = cloud.allocGroup();
    const frame = flowerFrame(axis, seed);

    for (let is = 0; is < 22; is++) {
      const u = is / 21;
      const bend = u * u * 0.24;
      const pos = localToWorld(base, frame, 0, u * len, bend);
      cloud.add(pos, dirToWorld(frame, 0, 0.3, 0.95), mix3(pal.leafDark, pal.eucLight, 0.25 + u * 0.25), ordBase + u * 0.04, 0, 2, grp, u * 1.0);
    }

    // 11 tầng đốt nụ tím hoa oải hương xoắn quanh ngọn cành
    const nWhorls = 11;
    for (let iw = 0; iw < nWhorls; iw++) {
      const t = iw / (nWhorls - 1);
      const u = 0.44 + t * 0.56;
      const bend = u * u * 0.24;
      const c = localToWorld(base, frame, 0, u * len, bend);
      const rWhorl = (0.095 + 0.05 * Math.sin(t * Math.PI)) * (1 - t * 0.26);
      const nBuds = t > 0.85 ? 4 : 6;
      for (let ib = 0; ib < nBuds; ib++) {
        const a = (ib / nBuds) * TAU + iw * 0.65;
        const bc = localToWorld(c, frame, Math.cos(a) * rWhorl, 0.02, Math.sin(a) * rWhorl);
        for (let k = 0; k < 10; k++) {
          const jx = (hash3(iw, ib, k) - 0.5) * 0.075;
          const jy = (hash3(k, iw, ib + 3) - 0.35) * 0.11;
          const jz = (hash3(ib, k, iw + 7) - 0.5) * 0.075;
          const p = [bc[0] + jx, bc[1] + jy, bc[2] + jz];
          const col = mix3(pal.lavenderDark, pal.lavenderLight, clamp(t * 0.68 + (k / 10) * 0.35, 0, 1));
          cloud.add(p, norm3([jx + Math.cos(a), 0.65, jz + Math.sin(a)]), col, ordBase + u * 0.08, t > 0.5 ? 0.36 : 0.14, 4, grp, u * 1.0);
        }
      }
    }
    cloud.speciesCounts.lavender += 1;
  }

  // Giọt sương mai long lanh có điểm lóe tia sáng ngôi sao
  function addDewdrop(cloud, pos, nrm, ord, grp, sway) {
    cloud.add(pos, nrm, [232, 248, 255], ord, 1.0, 6, grp, sway);
    cloud.add([pos[0] + 0.016, pos[1] + 0.012, pos[2] + 0.008], nrm, [255, 255, 255], ord, 1.0, 6, grp, sway);
    cloud.add([pos[0] - 0.014, pos[1] + 0.010, pos[2] - 0.008], nrm, [186, 232, 255], ord, 0.90, 6, grp, sway);
    cloud.addGlint([pos[0], pos[1] + 0.018, pos[2]], [244, 252, 255], ord, grp, sway, 1.05);
    cloud.speciesCounts.dew += 1;
  }

  function addFillerSpray(cloud, pal, origin, seed, ordBase) {
    const grp = cloud.allocGroup();
    const frame = flowerFrame(norm3([origin[0], origin[1] - DOME_CENTER[1] + 1.0, origin[2]]), seed);
    for (let b = 0; b < 5; b++) {
      const lx = (hash3(seed, b, 1) - 0.5) * 0.36;
      const ly = 0.06 + hash3(seed, b, 2) * 0.34;
      const lz = (hash3(seed, b, 3) - 0.5) * 0.36;
      const c = localToWorld(origin, frame, lx, ly, lz);
      for (let p = 0; p < 10; p++) {
        const jx = (hash3(p, b, seed) - 0.5) * 0.088;
        const jy = (hash3(p + 3, b, seed) - 0.5) * 0.088;
        const jz = (hash3(p + 7, b, seed) - 0.5) * 0.088;
        const pos = [c[0] + jx, c[1] + jy, c[2] + jz];
        const col = p % 2 === 0 ? pal.fillerA : pal.fillerB;
        cloud.add(pos, norm3([jx, jy + 0.1, jz]), col, ordBase + b * 0.008, 0.45, 5, grp, 0.85);
      }
    }
    cloud.speciesCounts.filler += 1;
  }

  function buildBouquet(pal) {
    const cloud = new PointCloudBuilder();

    addPaperAndRibbon(cloud, pal);
    addGreeneryAndEucalyptus(cloud, pal);

    // 1. 6 Hoa Ly Stargazer bố trí 360° cân đối
    const lilies = [
      { pos: [0.06, 1.58, 0.40], axis: [0.06, 0.90, 0.43], scale: 1.04, spin: 0.35, ord: 0.48 },
      { pos: [-1.54, 0.62, 0.86], axis: [-0.78, 0.40, 0.48], scale: 0.94, spin: 0.82, ord: 0.56 },
      { pos: [1.54, 0.56, 0.94], axis: [0.76, 0.36, 0.54], scale: 0.94, spin: 0.18, ord: 0.60 },
      { pos: [-1.26, 0.94, -1.04], axis: [-0.64, 0.58, -0.50], scale: 0.90, spin: 1.25, ord: 0.64 },
      { pos: [1.28, 0.92, -0.96], axis: [0.65, 0.58, -0.49], scale: 0.90, spin: 0.62, ord: 0.68 },
      { pos: [0.0, 0.72, -1.52], axis: [0.0, 0.46, -0.88], scale: 0.86, spin: 1.72, ord: 0.72 }
    ];
    lilies.forEach((l) => addLily(cloud, pal, l.pos, l.axis, l.scale, l.spin, l.ord));

    // 2 Nụ hoa Ly vươn cao
    addLilyBud(cloud, pal, [-0.58, 1.76, -0.22], [-0.26, 0.94, -0.18], 0.94, 0.74);
    addLilyBud(cloud, pal, [0.56, 1.82, -0.30], [0.28, 0.94, -0.16], 0.90, 0.76);

    // 2. 3 Hoa Hướng Dương rực rỡ
    const sunflowers = [
      { pos: [-0.64, 0.96, 1.38], axis: [-0.32, 0.44, 0.84], scale: 0.72, spin: 0.25, ord: 0.52 },
      { pos: [0.96, 1.26, 0.12], axis: [0.56, 0.78, 0.28], scale: 0.66, spin: 0.95, ord: 0.58 },
      { pos: [-0.46, 1.06, -1.16], axis: [-0.24, 0.66, -0.71], scale: 0.64, spin: 1.50, ord: 0.66 }
    ];
    sunflowers.forEach((s) => addSunflower(cloud, pal, s.pos, s.axis, s.scale, s.spin, s.ord));

    // 3. 4 Hoa Mẫu Đơn (Peony) bồng bềnh
    const peonies = [
      { pos: [0.68, 0.76, 1.44], axis: [0.34, 0.36, 0.87], scale: 0.66, seed: 1.1, ord: 0.55 },
      { pos: [-0.96, 1.30, 0.08], axis: [-0.58, 0.80, 0.16], scale: 0.62, seed: 2.3, ord: 0.62 },
      { pos: [1.48, 0.56, -0.18], axis: [0.88, 0.36, -0.32], scale: 0.60, seed: 3.4, ord: 0.67 },
      { pos: [0.62, 0.98, -1.12], axis: [0.38, 0.62, -0.68], scale: 0.62, seed: 4.5, ord: 0.71 }
    ];
    peonies.forEach((p) => addPeony(cloud, pal, p.pos, p.axis, p.scale, p.seed, p.ord));

    // 4. 4 Cụm Hoa Cẩm Tú Cầu (Hydrangea) pastel mịn
    const hydrangeas = [
      { pos: [0.04, 0.38, 1.72], axis: [0.02, 0.22, 0.97], scale: 0.64, seed: 0.8, ord: 0.44 },
      { pos: [-1.72, 0.50, -0.06], axis: [-0.92, 0.38, -0.06], scale: 0.60, seed: 2.1, ord: 0.49 },
      { pos: [1.56, 0.34, 0.36], axis: [0.90, 0.26, 0.34], scale: 0.56, seed: 3.2, ord: 0.53 },
      { pos: [-0.88, 0.40, -1.48], axis: [-0.52, 0.24, -0.82], scale: 0.60, seed: 4.4, ord: 0.59 }
    ];
    hydrangeas.forEach((h) => addHydrangea(cloud, pal, h.pos, h.axis, h.scale, h.seed, h.ord));

    // 5. 5 Hoa Tulip dáng cúp thanh thoát
    const tulips = [
      { pos: [-0.28, 1.56, 0.98], axis: [-0.16, 0.86, 0.48], scale: 0.82, v: 0, ord: 0.74 },
      { pos: [0.76, 1.50, 0.74], axis: [0.38, 0.84, 0.38], scale: 0.80, v: 1, ord: 0.77 },
      { pos: [-1.32, 1.18, 0.22], axis: [-0.68, 0.72, 0.14], scale: 0.76, v: 2, ord: 0.79 },
      { pos: [1.14, 1.24, -0.46], axis: [0.58, 0.76, -0.28], scale: 0.78, v: 0, ord: 0.81 },
      { pos: [0.06, 1.48, -0.88], axis: [0.02, 0.82, -0.56], scale: 0.80, v: 1, ord: 0.83 }
    ];
    tulips.forEach((t) => addTulip(cloud, pal, t.pos, t.axis, t.scale, t.v, t.ord));

    // 6. 10 Hoa Hồng Nhung lấp đầy 360°
    const roses = [
      { pos: [-0.58, 0.44, 1.58], axis: [-0.34, 0.28, 0.90], scale: 0.84, v: 0 },
      { pos: [0.98, 0.36, 1.40], axis: [0.56, 0.22, 0.80], scale: 0.82, v: 1 },
      { pos: [0.10, 0.96, 1.38], axis: [0.05, 0.56, 0.82], scale: 0.88, v: 2 },
      { pos: [-1.34, 0.34, 1.18], axis: [-0.70, 0.20, 0.68], scale: 0.82, v: 3 },
      { pos: [-1.52, 0.86, 0.48], axis: [-0.80, 0.52, 0.28], scale: 0.78, v: 1 },
      { pos: [1.56, 0.82, 0.48], axis: [0.80, 0.52, 0.28], scale: 0.80, v: 0 },
      { pos: [0.96, 0.42, -1.42], axis: [0.56, 0.24, -0.78], scale: 0.82, v: 2 },
      { pos: [-0.28, 0.52, -1.62], axis: [-0.18, 0.34, -0.92], scale: 0.82, v: 3 },
      { pos: [-1.42, 0.38, -0.96], axis: [-0.78, 0.24, -0.58], scale: 0.78, v: 0 },
      { pos: [1.46, 0.36, -0.94], axis: [0.80, 0.22, -0.56], scale: 0.78, v: 1 }
    ];
    roses.forEach((r, idx) => addRose(cloud, pal, r.pos, r.axis, r.scale, r.v, 0.46 + idx * 0.032));

    // 7. 6 Hoa Cúc Họa Mi (Daisy) nhỏ xinh điểm xuyết
    const daisies = [
      { pos: [-1.14, 0.64, 1.24], axis: [-0.62, 0.38, 0.68], scale: 0.94, spin: 0.4 },
      { pos: [0.42, 0.44, 1.62], axis: [0.24, 0.28, 0.93], scale: 0.90, spin: 1.2 },
      { pos: [1.24, 0.74, 1.06], axis: [0.68, 0.42, 0.60], scale: 0.92, spin: 2.0 },
      { pos: [-1.52, 0.36, 0.28], axis: [-0.88, 0.22, 0.22], scale: 0.86, spin: 0.9 },
      { pos: [0.46, 1.48, 0.06], axis: [0.28, 0.94, 0.14], scale: 0.88, spin: 1.7 },
      { pos: [-0.82, 0.84, -1.32], axis: [-0.46, 0.52, -0.72], scale: 0.88, spin: 2.6 }
    ];
    daisies.forEach((d, idx) => addDaisy(cloud, pal, d.pos, d.axis, d.scale, d.spin, 0.68 + idx * 0.022));

    // 8. 7 Cành Hoa Oải Hương (Lavender) vươn cao bay bổng
    const lavenders = [
      { base: [-0.94, 0.82, -0.68], axis: [-0.44, 0.86, -0.26], len: 1.72, seed: 0.5 },
      { base: [-0.42, 0.96, -0.92], axis: [-0.22, 0.92, -0.32], len: 1.88, seed: 1.4 },
      { base: [0.38, 1.02, -0.88], axis: [0.20, 0.92, -0.32], len: 1.82, seed: 2.2 },
      { base: [0.96, 0.86, -0.62], axis: [0.46, 0.84, -0.28], len: 1.68, seed: 3.1 },
      { base: [-1.32, 0.68, -0.22], axis: [-0.58, 0.80, -0.10], len: 1.56, seed: 4.0 },
      { base: [1.34, 0.68, -0.14], axis: [0.60, 0.78, -0.06], len: 1.54, seed: 4.8 },
      { base: [-0.14, 1.12, -0.66], axis: [-0.08, 0.96, -0.26], len: 1.94, seed: 5.5 }
    ];
    lavenders.forEach((lv, idx) => addLavender(cloud, pal, lv.base, lv.axis, lv.len, lv.seed, 0.78 + idx * 0.022));

    // 9. 34 cụm Hoa Baby trắng li ti tạo độ mềm mại
    for (let i = 0; i < 34; i++) {
      const th = i * GOLDEN + 0.25;
      const phi = 0.26 + Math.sqrt((i + 0.5) / 34) * 1.16;
      const r = 1.66 + hash3(i, 4, 8) * 0.44;
      const fx = r * Math.sin(phi) * Math.cos(th);
      const fy = DOME_CENTER[1] - 0.14 + r * Math.cos(phi) * 0.90;
      const fz = r * Math.sin(phi) * Math.sin(th);
      addFillerSpray(cloud, pal, [fx, fy, fz], i * 1.7 + 3, 0.62 + (i / 34) * 0.30);
    }

    // Giọt sương mai đã gắn trực tiếp trên cánh hoa ly, hoa hồng và lá xanh

    return cloud.finalize();
  }

  App.geometry = {
    buildBouquet
  };
})(window.BouquetApp);
