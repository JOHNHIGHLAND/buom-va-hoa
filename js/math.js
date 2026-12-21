window.BouquetApp = window.BouquetApp || {};

(function (App) {
  "use strict";

  const TAU = Math.PI * 2;
  const GOLDEN = Math.PI * (3 - Math.sqrt(5));

  function clamp(x, lo, hi) {
    return x < lo ? lo : x > hi ? hi : x;
  }

  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function interp(x, xp, fp) {
    if (x <= xp[0]) return fp[0];
    const n = xp.length - 1;
    if (x >= xp[n]) return fp[n];
    for (let i = 0; i < n; i++) {
      if (x >= xp[i] && x <= xp[i + 1]) {
        const t = (x - xp[i]) / (xp[i + 1] - xp[i]);
        return fp[i] + t * (fp[i + 1] - fp[i]);
      }
    }
    return fp[n];
  }

  function mix3(a, b, t) {
    const k = clamp(t, 0, 1);
    return [
      a[0] + (b[0] - a[0]) * k,
      a[1] + (b[1] - a[1]) * k,
      a[2] + (b[2] - a[2]) * k
    ];
  }

  function dot3(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function cross3(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }

  function norm3(v) {
    const len = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / len, v[1] / len, v[2] / len];
  }

  function hash3(a, b, c) {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453123;
    return s - Math.floor(s);
  }

  function flowerFrame(axis, spin) {
    const y = norm3(axis);
    const ref = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const x0 = norm3(cross3(ref, y));
    const z0 = cross3(y, x0);
    const cs = Math.cos(spin);
    const sn = Math.sin(spin);
    return {
      x: [
        x0[0] * cs + z0[0] * sn,
        x0[1] * cs + z0[1] * sn,
        x0[2] * cs + z0[2] * sn
      ],
      y,
      z: [
        -x0[0] * sn + z0[0] * cs,
        -x0[1] * sn + z0[1] * cs,
        -x0[2] * sn + z0[2] * cs
      ]
    };
  }

  function localToWorld(origin, frame, lx, ly, lz) {
    return [
      origin[0] + lx * frame.x[0] + ly * frame.y[0] + lz * frame.z[0],
      origin[1] + lx * frame.x[1] + ly * frame.y[1] + lz * frame.z[1],
      origin[2] + lx * frame.x[2] + ly * frame.y[2] + lz * frame.z[2]
    ];
  }

  function dirToWorld(frame, dx, dy, dz) {
    return norm3([
      dx * frame.x[0] + dy * frame.y[0] + dz * frame.z[0],
      dx * frame.x[1] + dy * frame.y[1] + dz * frame.z[1],
      dx * frame.x[2] + dy * frame.y[2] + dz * frame.z[2]
    ]);
  }

  // Builder đóng gói dữ liệu đám mây điểm + thông tin gió, nhóm hoa & giọt sương
  class PointCloudBuilder {
    constructor() {
      this.px = [];
      this.py = [];
      this.pz = [];
      this.nx = [];
      this.ny = [];
      this.nz = [];
      this.cr = [];
      this.cg = [];
      this.cb = [];
      this.ord = [];
      this.glow = [];   // 0..255 cường độ phát sáng bloom mịn
      this.swirl = [];
      this.kind = [];   // 0=paper, 1=ribbon, 2=leaf/euc, 3=rose/peony, 4=lily/tulip/daisy/hydr/lav, 5=anther/filler, 6=dewdrop, 7=sunflower
      this.grp = [];    // nhóm rung rinh theo gió (0 = đứng yên)
      this.sway = [];   // biên độ rung rinh (0..1)
      this.glints = []; // danh sách tọa độ điểm lóe tia sáng ngôi sao 4 cánh
      this.maxGroup = 0;
      this.speciesCounts = {
        lily: 0,
        bud: 0,
        rose: 0,
        tulip: 0,
        sunflower: 0,
        hydrangea: 0,
        lavender: 0,
        peony: 0,
        daisy: 0,
        filler: 0,
        dew: 0
      };
    }

    allocGroup() {
      this.maxGroup += 1;
      return this.maxGroup;
    }

    add(pos, nrm, color, order, glow = 0, kind = 0, grp = 0, sway = 0) {
      this.px.push(pos[0]);
      this.py.push(pos[1]);
      this.pz.push(pos[2]);
      this.nx.push(nrm[0]);
      this.ny.push(nrm[1]);
      this.nz.push(nrm[2]);
      this.cr.push(clamp(Math.round(color[0]), 0, 255));
      this.cg.push(clamp(Math.round(color[1]), 0, 255));
      this.cb.push(clamp(Math.round(color[2]), 0, 255));
      this.ord.push(clamp(order, 0, 1));
      this.glow.push(clamp(Math.round(glow * 255), 0, 255));
      this.swirl.push(hash3(pos[0] * 3.1, pos[1] * 2.7, pos[2] * 3.9));
      this.kind.push(kind);
      this.grp.push(grp);
      this.sway.push(clamp(sway, 0, 1));
    }

    addGlint(pos, color, order, grp = 0, sway = 0, size = 1.0) {
      this.glints.push({
        x: pos[0],
        y: pos[1],
        z: pos[2],
        r: clamp(Math.round(color[0]), 0, 255),
        g: clamp(Math.round(color[1]), 0, 255),
        b: clamp(Math.round(color[2]), 0, 255),
        ord: clamp(order, 0, 1),
        grp,
        sway,
        size,
        phase: hash3(pos[0] * 7.3, pos[1] * 5.9, pos[2] * 4.1) * TAU
      });
    }

    finalize() {
      return {
        count: this.px.length,
        px: new Float32Array(this.px),
        py: new Float32Array(this.py),
        pz: new Float32Array(this.pz),
        nx: new Float32Array(this.nx),
        ny: new Float32Array(this.ny),
        nz: new Float32Array(this.nz),
        cr: new Uint8Array(this.cr),
        cg: new Uint8Array(this.cg),
        cb: new Uint8Array(this.cb),
        ord: new Float32Array(this.ord),
        glow: new Uint8Array(this.glow),
        swirl: new Float32Array(this.swirl),
        kind: new Uint8Array(this.kind),
        grp: new Uint16Array(this.grp),
        sway: new Float32Array(this.sway),
        maxGroup: this.maxGroup,
        glints: this.glints,
        speciesCounts: this.speciesCounts
      };
    }
  }

  App.math = {
    TAU,
    GOLDEN,
    clamp,
    smoothstep,
    lerp,
    interp,
    mix3,
    dot3,
    cross3,
    norm3,
    hash3,
    flowerFrame,
    localToWorld,
    dirToWorld,
    PointCloudBuilder
  };
})(window.BouquetApp);
