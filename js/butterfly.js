window.BouquetApp = window.BouquetApp || {};

(function (App) {
  "use strict";

  const { clamp, mix3, smoothstep } = App.math;

  // 3 biến thể màu cánh bướm chân thực khi bay thành đàn
  function getButterflyColors(pal, variant) {
    if (variant === 0) {
      return {
        deep: pal.butterflyDeep,
        mid: pal.butterflyMid,
        bright: pal.butterflyBright,
        edge: pal.butterflyEdge,
        spot: pal.butterflySpot,
        trailA: pal.sparkleA,
        trailB: pal.sparkleB
      };
    }
    if (variant === 1) {
      // Monarch Cam Hoàng Đế lộng lẫy
      return {
        deep: [212, 74, 12],
        mid: [255, 148, 22],
        bright: [255, 224, 96],
        edge: [20, 14, 12],
        spot: [255, 248, 232],
        trailA: [255, 206, 98],
        trailB: [255, 144, 108]
      };
    }
    // Bướm Pha Lê Tím Hồng óng ánh
    return {
      deep: [128, 36, 228],
      mid: [218, 92, 248],
      bright: [255, 198, 255],
      edge: [18, 12, 28],
      spot: [246, 252, 255],
      trailA: [236, 152, 255],
      trailB: [142, 242, 255]
    };
  }

  // Xây dựng cánh bướm độ phân giải cao với gân đen, đốm viền & ánh kim
  function buildButterflyModel(pal, variant = 0) {
    const col = getButterflyColors(pal, variant);
    const pts = [];

    // Thân bướm (đầu, ngực, bụng thon gọn)
    for (let i = -15; i <= 15; i++) {
      const t = i / 15;
      const abdomen = t < 0 ? 1 - 0.52 * t * t : 1 - 0.25 * (t - 0.35) * (t - 0.35);
      const w = 0.048 * clamp(abdomen, 0.28, 1.0);
      pts.push({ side: 0, x: 0, y: 0.015, z: t * 0.31, r: 24, g: 28, b: 40, body: true, u: 0, hind: false });
      pts.push({ side: 0, x: w, y: 0, z: t * 0.26, r: 16, g: 20, b: 30, body: true, u: 0, hind: false });
      pts.push({ side: 0, x: -w, y: 0, z: t * 0.26, r: 16, g: 20, b: 30, body: true, u: 0, hind: false });
    }

    // Mắt kép sáng nhẹ & hai râu cong thanh mảnh
    [-1, 1].forEach((side) => {
      pts.push({ side: 0, x: side * 0.042, y: 0.022, z: 0.285, r: 80, g: 98, b: 128, body: true, u: 0.9, hind: false });
      for (let i = 1; i <= 9; i++) {
        const t = i / 9;
        pts.push({
          side: 0,
          x: side * (0.02 + 0.125 * Math.pow(t, 1.15)),
          y: 0.042 * t + 0.012 * Math.sin(t * Math.PI),
          z: 0.29 + 0.22 * t,
          r: i === 9 ? 164 : 74,
          g: i === 9 ? 178 : 88,
          b: i === 9 ? 204 : 114,
          body: true,
          u: 0,
          hind: false
        });
      }
    });

    [-1, 1].forEach((side) => {
      // Cánh trước (forewing)
      const nR = 26;
      for (let ir = 1; ir <= nR; ir++) {
        const u = ir / nR;
        const nA = Math.max(10, Math.round(30 * u));
        for (let ia = 0; ia < nA; ia++) {
          const v = ia / (nA - 1);
          const a = -0.22 + v * 1.56;
          const apex = 0.27 * Math.sin(a * 1.46);
          const scallop = 0.024 * Math.sin(v * Math.PI * 10);
          const edge = 0.72 + apex - 0.11 * Math.cos(a * 3.1) + scallop;
          const wx = side * (u * edge * 0.88);
          const wz = u * edge * 0.61 * Math.sin(a - 0.12) + 0.05;
          const wy = 0.022 * Math.sin(u * Math.PI);

          let c;
          const isEdge = u > 0.84 || (a > 1.16 && u > 0.60);
          const veinLine = Math.abs(Math.sin((a + 0.1) * 6.5)) < 0.11 && u > 0.16;

          if (isEdge) {
            const spotRow1 = u > 0.90 && u < 0.955 && ia % 4 === 0;
            const spotRow2 = u > 0.845 && u < 0.885 && ia % 5 === 2 && v > 0.20;
            c = spotRow1 || spotRow2 ? col.spot : col.edge;
          } else if (veinLine) {
            c = mix3(col.deep, col.edge, variant === 1 ? 0.72 : 0.56);
          } else {
            const sheen = clamp(1 - Math.abs(u - 0.46) * 1.36, 0, 1);
            c = mix3(col.deep, col.mid, smoothstep(0.05, 0.78, u));
            c = mix3(c, col.bright, sheen * 0.90);
          }
          pts.push({ side, x: wx, y: wy, z: wz, r: c[0], g: c[1], b: c[2], body: false, u, hind: false });
        }
      }

      // Cánh sau (hindwing) có mép lượn sóng mềm
      const nRH = 19;
      for (let ir = 1; ir <= nRH; ir++) {
        const u = ir / nRH;
        const nA = Math.max(8, Math.round(23 * u));
        for (let ia = 0; ia < nA; ia++) {
          const v = ia / (nA - 1);
          const a = -1.32 + v * 1.20;
          const scallop = 0.052 * Math.sin(v * Math.PI * 8);
          const edge = 0.54 + 0.10 * Math.cos(a * 2.0) + scallop;
          const wx = side * (u * edge * 0.70);
          const wz = u * edge * 0.71 * Math.sin(a) - 0.06;

          let c;
          const veinLine = Math.abs(Math.sin(a * 6.0)) < 0.10 && u > 0.19;
          if (u > 0.83) {
            const dot = u > 0.89 && u < 0.96 && ia % 4 === 1;
            c = dot ? col.spot : col.edge;
          } else if (veinLine) {
            c = mix3(col.deep, col.edge, variant === 1 ? 0.68 : 0.52);
          } else {
            c = mix3(col.deep, col.mid, 1 - u * 0.44);
            c = mix3(c, col.bright, clamp(0.68 - u * 0.56, 0, 1));
          }
          pts.push({ side, x: wx, y: 0, z: wz, r: c[0], g: c[1], b: c[2], body: false, u, hind: true });
        }
      }
    });

    return {
      pts,
      trailA: col.trailA,
      trailB: col.trailB
    };
  }

  function buildButterflyModels(pal) {
    return [
      buildButterflyModel(pal, 0),
      buildButterflyModel(pal, 1),
      buildButterflyModel(pal, 2)
    ];
  }

  // Quỹ đạo bay lượn tự nhiên kèm phản ứng nhẹ khi có cơn gió hoa (gustBoost)
  function getButterflyTransform(t, variant, gustBoost = 0) {
    const glideWave = 0.5 + 0.5 * Math.sin(t * 0.52 + variant * 1.9);
    const flapSpeed = variant === 0 ? 11.4 : variant === 1 ? 13.0 : 12.2;
    // Khi bay liệng chậm lại, biên độ vỗ giảm nhẹ giống bướm thật
    const flapAmp = (0.72 + 0.24 * glideWave) + gustBoost * 0.18;
    const flutter = Math.sin(t * flapSpeed + variant * 1.7) * flapAmp + 0.14;
    const flutterHind = Math.sin(t * flapSpeed + variant * 1.7 - 0.34) * (flapAmp * 0.94) + 0.12;
    // Nhịp nảy lên nhẹ khi đập cánh xuống
    const beatLift = 0.16 * Math.sin(t * flapSpeed + variant * 1.7 + 0.65);

    if (variant === 0) {
      const introBlend = smoothstep(1.35, 3.0, t);
      const ix = -4.8 + t * 3.0;
      const iy = 0.1 + Math.sin(t * 2.4) * 0.55 + Math.pow(t * 0.45, 1.5);
      const iz = 1.65 + Math.cos(t * 1.6) * 0.85;

      const bt = t * 0.70;
      const radialBoost = 1 + gustBoost * 0.38;
      const ox = (Math.sin(bt) * 3.35 + Math.cos(bt * 2.1) * 0.58) * radialBoost;
      const oz = (Math.cos(bt) * 2.42 + Math.sin(bt * 1.7) * 0.68) * radialBoost;
      const oy = 2.04 + 0.96 * Math.sin(bt * 1.5) + beatLift + gustBoost * 0.85;

      const x = ix + (ox - ix) * introBlend;
      const y = iy + (oy - iy) * introBlend;
      const z = iz + (oz - iz) * introBlend;

      const eps = 0.04;
      const t2 = t + eps;
      const b2 = smoothstep(1.35, 3.0, t2);
      const bt2 = t2 * 0.70;
      const ox2 = (Math.sin(bt2) * 3.35 + Math.cos(bt2 * 2.1) * 0.58) * radialBoost;
      const oz2 = (Math.cos(bt2) * 2.42 + Math.sin(bt2 * 1.7) * 0.68) * radialBoost;
      const x2 = (-4.8 + t2 * 3.0) + (ox2 - (-4.8 + t2 * 3.0)) * b2;
      const z2 = (1.65 + Math.cos(t2 * 1.6) * 0.85) + (oz2 - (1.65 + Math.cos(t2 * 1.6) * 0.85)) * b2;

      return {
        x, y, z,
        heading: Math.atan2(x2 - x, z2 - z),
        pitch: -0.10 * Math.cos(bt * 1.5) - gustBoost * 0.14,
        flap: flutter,
        flapHind: flutterHind,
        scale: 1.28
      };
    } else if (variant === 1) {
      const bt = t * 0.62 + 2.3;
      const radialBoost = 1 + gustBoost * 0.34;
      const x = (Math.cos(bt) * 2.85 + Math.sin(bt * 1.9) * 0.52) * radialBoost;
      const z = (Math.sin(bt) * 2.65 - Math.cos(bt * 1.5) * 0.48) * radialBoost;
      const y = 2.75 + 0.68 * Math.cos(bt * 1.7) + beatLift * 0.85 + gustBoost * 0.65;
      const dx = -Math.sin(bt) * 2.85 + Math.cos(bt * 1.9) * 0.52 * 1.9;
      const dz = Math.cos(bt) * 2.65 + Math.sin(bt * 1.5) * 0.48 * 1.5;
      return {
        x, y, z,
        heading: Math.atan2(dx, dz),
        pitch: 0.08 * Math.sin(bt * 1.7),
        flap: flutter,
        flapHind: flutterHind,
        scale: 0.96
      };
    } else {
      // Con thứ 3 lượn sát gần hoa hướng dương và hồng thấp
      const bt = -t * 0.56 + 4.2;
      const radialBoost = 1 + gustBoost * 0.42;
      const x = (Math.sin(bt) * 3.12 + Math.sin(bt * 2.3) * 0.42) * radialBoost;
      const z = (Math.cos(bt) * 2.95 + Math.cos(bt * 1.4) * 0.46) * radialBoost;
      const y = 1.48 + 0.72 * Math.sin(bt * 2.1 + 0.8) + beatLift * 0.8 + gustBoost * 0.95;
      const dx = Math.cos(bt) * 3.12 + Math.cos(bt * 2.3) * 0.42 * 2.3;
      const dz = -Math.sin(bt) * 2.95 - Math.sin(bt * 1.4) * 0.46 * 1.4;
      return {
        x, y, z,
        heading: Math.atan2(-dx, -dz),
        pitch: -0.06 * Math.cos(bt * 2.1),
        flap: flutter,
        flapHind: flutterHind,
        scale: 0.86
      };
    }
  }

  App.butterfly = {
    buildButterflyModel,
    buildButterflyModels,
    getButterflyTransform
  };
})(window.BouquetApp);
