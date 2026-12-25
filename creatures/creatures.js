/* 3D creatures that chase a point on the ground. Needs three.js (global THREE).
   Ground is the x/z plane in pixels, y is up. In every local frame +x is ahead, +z is right. */
const Creatures = (() => {
THREE.ColorManagement.legacyMode = false;   // treat colour codes as normal screen colours
const { sin, cos, hypot, atan2, max, min, sqrt, abs, PI, random, floor } = Math;
const wrap = a => atan2(sin(a), cos(a)), clamp = (v, m) => max(-m, min(m, v)), mix = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- textures: u runs around the body (0.25 = back, 0.75 = belly), v from nose to tail ---------- */
const TW = 512, TH = 1024;
let tone;   // the colour change for the creature being built, if any (see colors.js)
const tint = c => Colors.shade(c, tone);
function texture(paint, w = TW, h = TH, color = true, up = false) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ink = cv.getContext('2d', { willReadFrequently: color && !!tone }); paint(ink, w, h); if (color && tone) Colors.repaint(ink, w, h, tone);
  const t = new THREE.CanvasTexture(cv);
  t.flipY = up; if (!up) t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  if (color) t.encoding = THREE.sRGBEncoding;
  return t;
}
function around(c, back, side, belly) {
  const g = c.createLinearGradient(0, 0, TW, 0);
  [[0, side], [.25, back], [.5, side], [.62, belly], [.88, belly], [1, side]].forEach(s => g.addColorStop(...s));
  c.fillStyle = g; c.fillRect(0, 0, TW, TH);
}
function spot(c, u, v, rx, ry, color) {
  c.fillStyle = color;
  for (const k of [-1, 0, 1]) { c.beginPath(); c.ellipse((u + k) * TW, v * TH, rx, ry, 0, 0, 7); c.fill(); }
}
function speckle(c, n, color, size, alpha = .25) {
  c.globalAlpha = alpha;
  for (let i = 0; i < n; i++) { const r = size * (.4 + random()); spot(c, random(), random(), r, r, color); }
  c.globalAlpha = 1;
}
/* A stripe over the back, `reach` = how far down each side (0.25 is half way round). */
function stripe(c, v, thick, reach, color, slant = 0) {
  c.fillStyle = color; c.beginPath();
  c.moveTo((.25 - reach) * TW, (v + slant) * TH);
  c.quadraticCurveTo(.25 * TW, (v - thick) * TH, (.25 + reach) * TW, (v + slant) * TH);
  c.quadraticCurveTo(.25 * TW, (v + thick) * TH, (.25 - reach) * TW, (v + slant) * TH);
  c.fill();
}
function mouth(c, to, color = 'rgba(20,8,16,.75)') {
  c.strokeStyle = color; c.lineWidth = 6; c.lineCap = 'round';
  for (const u of [.035, .465]) { c.beginPath(); c.moveTo(u * TW, 0); c.lineTo(u * TW, to * TH); c.stroke(); }
}
const scales = (cols, rows) => texture((c, w, h) => {
  c.fillStyle = '#222'; c.fillRect(0, 0, w, h);
  const sx = w / cols, sy = h / rows;
  for (let r = 0; r <= rows; r++) for (let k = -1; k <= cols; k++) {
    const x = (k + (r % 2 ? .5 : 0)) * sx + sx / 2, y = r * sy;
    const g = c.createRadialGradient(x, y, 0, x, y, max(sx, sy) * .6);
    g.addColorStop(0, '#fff'); g.addColorStop(.7, '#aaa'); g.addColorStop(1, '#222');
    c.fillStyle = g; c.beginPath(); c.ellipse(x, y, sx * .5, sy * .6, 0, 0, 7); c.fill();
  }
}, TW, TH, false);
const lumps = (n, size) => texture(c => { c.fillStyle = '#777'; c.fillRect(0, 0, TW, TH); speckle(c, n, '#fff', size, .16); speckle(c, n, '#000', size, .16); }, TW, TH, false);
let strands;
const strandMap = () => strands ||= (() => {
  const t = texture((c, w, h) => {
    const d = c.createImageData(w, h);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = random() * 255; d.data[i + 3] = 255; }
    c.putImageData(d, 0, 0);
  }, 256, 512, false);
  t.minFilter = THREE.LinearFilter; return t;
})();

/* ---------- materials and simple shapes ---------- */
const mat = o => new THREE.MeshPhysicalMaterial({ roughness: .5, ...o, ...(o.color && { color: tint(o.color) }), ...(o.emissive && { emissive: tint(o.emissive) }) });
const wet = (color, o) => mat({ color, roughness: .22, clearcoat: 1, clearcoatRoughness: .08, ...o });
function mesh(geo, m, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o;
}
const egg = (x, y, z) => new THREE.SphereGeometry(1, 40, 28).scale(x, y, z);
const cone = (r, h) => new THREE.ConeGeometry(r, h, 14).translate(0, h / 2, 0);

/* Fur: the same surface drawn many times, each layer further out and with fewer strands. */
function fur(geo, map, length, color = '#fff', layers = 14) {
  const g = new THREE.Group();
  for (let k = 1; k <= layers; k++) {
    const f = k / layers, m = new THREE.MeshStandardMaterial({ map, alphaMap: strandMap(), alphaTest: .12 + f * .8, roughness: .95, envMapIntensity: .7 });
    m.color.set(color).multiplyScalar(.5 + .6 * f);
    m.onBeforeCompile = s => {
      s.uniforms.lift = { value: length * f };
      s.vertexShader = 'uniform float lift;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += objectNormal * lift;');
    };
    const o = new THREE.Mesh(geo, m); o.receiveShadow = true; o.frustumCulled = false; g.add(o);
  }
  return g;
}

/* Smooth curve through equally spaced numbers. */
function curve(a, s) {
  const n = a.length - 1, i = min(n - 1, max(0, floor(s))), t = s - i;
  const p0 = a[max(0, i - 1)], p1 = a[i], p2 = a[i + 1], p3 = a[min(n, i + 2)];
  return p1 + .5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
}

/* A smooth tube whose width and height change along its length. */
class Loft {
  constructor(m, rings = 24, sides = 14, cap = .06, tail = cap) {
    Object.assign(this, { rings, sides, cap, tail });
    const n = rings * (sides + 1), uv = new Float32Array(n * 2), idx = [];
    this.t = Array.from({ length: rings }, (_, i) => { const u = i / (rings - 1); return u - sin(2 * PI * u) / (2 * PI) * .85; });
    for (let r = 0; r < rings; r++) for (let k = 0; k <= sides; k++) {
      const a = r * (sides + 1) + k; uv[a * 2] = k / sides; uv[a * 2 + 1] = this.t[r];
      if (r < rings - 1 && k < sides) idx.push(a, a + 1, a + sides + 1, a + 1, a + sides + 2, a + sides + 1);
    }
    this.round = this.t.map(u => sqrt(max(0, 1 - max(0, 1 - u / cap) ** 2)) * sqrt(max(0, 1 - max(0, 1 - (1 - u) / tail) ** 2)));   // rounded ends
    this.cos = Array.from({ length: sides + 1 }, (_, k) => cos(k / sides * 2 * PI)); this.sin = Array.from({ length: sides + 1 }, (_, k) => sin(k / sides * 2 * PI));
    this.now = Array.from({ length: 5 }, () => new Float64Array(rings));   // x, y, z, width and height of every ring
    this.geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.geo.setAttribute('position', this.pos); this.geo.setAttribute('normal', this.nor);
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); this.geo.setIndex(idx);
    this.mesh = mesh(this.geo, m); this.mesh.frustumCulled = false;
  }
  /* X, Y, Z, W, H: numbers along the length. pole: rough "up"; may be one vector for the whole tube. */
  shape(X, Y, Z, W, H, pole = [0, 1, 0]) {
    const { rings, sides, t, round, now, cos: co, sin: si } = this, P = this.pos.array, N = this.nor.array, [CX, CY, CZ, RW, RH] = now;
    [X, Y, Z, W, H].forEach((a, i) => { const out = now[i], n = a.length - 1; for (let r = 0; r < rings; r++) { const v = curve(a, t[r] * n); out[r] = i < 3 ? v : max(.01, v * round[r]); } });
    let o = 0;
    for (let r = 0; r < rings; r++) {
      const a = max(0, r - 1), b = min(rings - 1, r + 1);
      let tx = CX[b] - CX[a], ty = CY[b] - CY[a], tz = CZ[b] - CZ[a]; const len = sqrt(tx * tx + ty * ty + tz * tz) || 1; tx /= len; ty /= len; tz /= len;
      let rx = pole[1] * tz - pole[2] * ty, ry = pole[2] * tx - pole[0] * tz, rz = pole[0] * ty - pole[1] * tx; const rl = sqrt(rx * rx + ry * ry + rz * rz) || 1; rx /= rl; ry /= rl; rz /= rl;
      const ux = ty * rz - tz * ry, uy = tz * rx - tx * rz, uz = tx * ry - ty * rx;
      const x = CX[r], y = CY[r], z = CZ[r], w = RW[r], h = RH[r], slope = -((RW[b] + RH[b]) - (RW[a] + RH[a])) / 2 / len;
      for (let k = 0; k <= sides; k++) {
        const c = co[k], s = si[k];
        P[o] = x + rx * c * w + ux * s * h; P[o + 1] = y + ry * c * w + uy * s * h; P[o + 2] = z + rz * c * w + uz * s * h;
        let nc = c * h, ns = s * w; const nl = sqrt(nc * nc + ns * ns) || 1; nc /= nl; ns /= nl;
        const nx = rx * nc + ux * ns + tx * slope, ny = ry * nc + uy * ns + ty * slope, nz = rz * nc + uz * ns + tz * slope, q = sqrt(nx * nx + ny * ny + nz * nz) || 1;
        N[o] = nx / q; N[o + 1] = ny / q; N[o + 2] = nz / q; o += 3;
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
    return this;
  }
}
const column = (pts, k) => pts.map(p => p[k]);
function horn(m, pts, radii, sides = 12) {
  const run = [0, 1, 2].map(k => max(...pts.slice(1).map((p, i) => abs(p[k] - pts[i][k]) / hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2]))));
  const pole = [0, 0, 0]; pole[run.indexOf(min(...run))] = 1;   // the direction the horn points in least
  return new Loft(m, 18, sides, .02, .02).shape(column(pts, 0), column(pts, 1), column(pts, 2), radii, radii, pole).mesh;
}

/* A sheet of skin stretched between two bones a0-a1 and b0-b1, with a scalloped far edge. */
function web(m, a0, a1, b0, b1, scallop = .2, sag = 6) {
  const n = 12, p = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
    const v = j / n, u = i / n * (1 - scallop * sin(PI * v));
    for (let k = 0; k < 3; k++) p.push(mix(mix(a0[k], a1[k], u), mix(b0[k], b1[k], u), v) - (k === 1 ? sag * sin(PI * v) * u : 0));
    uv.push(v, i / n);
    if (i < n && j < n) { const q = i * (n + 1) + j; idx.push(q, q + 1, q + n + 1, q + 1, q + n + 2, q + n + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return mesh(g, m);
}
/* A flat, slightly arched wing cut out of a painted picture: canvas right = out, canvas up = ahead. */
function wing(m, long, wide, arch) {
  const g = new THREE.PlaneGeometry(1, 1, 16, 8), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) + .5, v = p.getY(i); p.setXYZ(i, v * wide, sin(u * PI) * arch, u * long); }
  g.computeVertexNormals(); return mesh(g, m);
}

const eyeMap = (white, iris, rim, pupil) => { const kept = tone; tone = null; const t = texture((c, w, h) => {
  c.fillStyle = white; c.fillRect(0, 0, w, h);
  const x = w / 2, y = h / 2, r = h * .3, g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, iris); g.addColorStop(.6, iris); g.addColorStop(1, rim);
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 2;
  for (let i = 0; i < 60; i++) { const a = i / 60 * 2 * PI; c.beginPath(); c.moveTo(x + cos(a) * r * .4, y + sin(a) * r * .4); c.lineTo(x + cos(a) * r * .95, y + sin(a) * r * .95); c.stroke(); }
  c.fillStyle = '#08050a'; c.beginPath(); c.ellipse(x, y, r * pupil[0], r * pupil[1], 0, 0, 7); c.fill();
}, 512, 256); tone = kept; return t; };

/* ---------- movement ---------- */
class Pet {
  constructor(kind, x, z, scheme) {     // scheme: a set of colours, for creatures that offer several
    Object.assign(this, { gap: 15, bend: .32, top: 620, turn: 6, sway: () => 0, legs: [], arms: [] }, kind);
    this.kind = kind;
    this.group = new THREE.Group(); this.mounts = []; this.eyes = []; this.poses = [];
    this.spine = Array.from({ length: this.n }, (_, i) => ({ x: x - i * this.gap, z, a: 0 }));
    this.heading = this.speed = this.walk = 0; this.clock = random() * 9; this.mouse = [x + 99, z];
    this.legs = this.legs.map(l => ({ bone: 27, step: 24, lift: 9, hip: 10, hipY: 14, footY: 4, pole: [0, 1, .6], ...l, t: 1 }));
    this.legs.forEach(l => l.foot = this.home(l));
    this.arms = this.arms.map(a => ({ ...a, pts: Array.from({ length: a.n }, (_, i) => [x + cos(a.a) * i * a.seg, z + sin(a.a) * i * a.seg]) }));
    tone = scheme?.tone; const made = kind.kits ||= new Map(); if (!made.has(scheme)) made.set(scheme, kind.make(scheme)); this.kit = made.get(scheme);     // textures and materials, shared by every copy
    kind.build(this, this.kit); tone = null;
    this.pose();
  }
  at(i, side = 0, ahead = 0) {
    const j = this.spine[i], c = cos(j.a), s = sin(j.a), o = side + this.sway(i, this);
    return [j.x + c * ahead - s * o, j.z + s * ahead + c * o];
  }
  home(l, lead = 0) { return this.at(l.at, l.side * l.out, l.reach + lead); }

  update(dt, mx, mz) {
    const head = this.spine[0], dx = mx - head.x, dz = mz - head.z, dist = hypot(dx, dz);
    const off = wrap(atan2(dz, dx) - this.heading);
    let want = min(this.top * 5, max(0, dist - 34) * 9) * max(.15, cos(off));   // far away it sprints, close by it slows down if (want < 4) want = 0;
    this.speed += (want - this.speed) * min(1, dt * 16);
    if (want) this.heading += clamp(off, dt * this.turn * (dist > 90 ? 2.4 : 1.4));
    this.clock += dt; this.walk += min(this.speed, 900) * dt; this.mouse = [mx, mz];
    head.x += cos(this.heading) * this.speed * dt; head.z += sin(this.heading) * this.speed * dt; head.a = this.heading;
    for (let i = 1; i < this.spine.length; i++) {
      const p = this.spine[i - 1], j = this.spine[i];
      j.a = p.a + clamp(wrap(atan2(p.z - j.z, p.x - j.x) - p.a), this.bend);
      j.x = p.x - cos(j.a) * this.gap; j.z = p.z - sin(j.a) * this.gap;
    }
    if (this.flies) Flight.tick(this, dt);
    for (const l of this.legs) {
      if (this.air > .3) { l.foot = this.at(l.at, l.side * l.out * .55, l.reach - 20); l.t = 1; continue; }   // legs tucked in
      if (l.t < 1) { l.t = min(1, l.t + dt / .12 * (1 + this.speed / 700)); l.foot = l.from.map((v, k) => mix(v, l.to[k], l.t)); continue; }
      const h = this.home(l), stretch = hypot(h[0] - l.foot[0], h[1] - l.foot[1]);
      if (stretch > l.step * 1.9 || (stretch > l.step && this.legs.every(o => o.pair === l.pair || o.t === 1))) {
        l.from = l.foot; l.to = this.home(l, min(30, this.speed * .08)); l.t = 0;
      }
    }
    for (const arm of this.arms) {
      const j = this.spine[arm.at], dir = j.a + arm.a, pull = arm.push * dt;
      arm.pts[0] = this.at(arm.at, sin(arm.a) * arm.start, cos(arm.a) * arm.start);
      for (let i = 1; i < arm.n; i++) {
        const p = arm.pts[i - 1], q = arm.pts[i], drift = dir + sin(this.clock * 3 - i * .7 + arm.a * 5) * .9;
        const x = q[0] + cos(drift) * pull - p[0], z = q[1] + sin(drift) * pull - p[1], d = hypot(x, z) || 1;
        arm.pts[i] = [p[0] + x / d * arm.seg, p[1] + z / d * arm.seg];
      }
    }
  }

  /* ---------- building blocks used by the creatures ---------- */
  add(o) { this.group.add(o); return o; }
  each(f) { this.poses.push(f); }
  mount(joint, up, ahead = 0, side = 0) { const g = this.add(new THREE.Group()); this.mounts.push({ g, joint, up, ahead, side }); return g; }
  body(m, w, h, y, o = {}) {
    const { from = 0, rings = 76, sides = 28, cap = .05, tail = .02 } = o, loft = new Loft(m, rings, sides, cap, tail);
    this.add(loft.mesh); const n = w.length;
    this.each(() => { const p = w.map((_, i) => this.at(i + from)); loft.shape(column(p, 0), typeof y === 'function' ? w.map((_, i) => y(i)) : y, column(p, 1), w, h); });
    return loft;
  }
  eye(g, m, r, x, y, z, dir, look = .5) { const e = mesh(egg(r, r, r), m, x, y, z); g.add(e); this.eyes.push({ e, dir: V(...dir).normalize(), look }); return e; }
  limbs(m, radii, makeFoot, o = {}) {
    for (const l of this.legs) {
      const loft = new Loft(m, o.rings || 26, 14, .06), foot = makeFoot && this.add(makeFoot(l)); this.add(loft.mesh);
      this.each(() => {
        const [hx, hz] = this.at(l.at, l.side * l.hip), a = this.spine[l.at].a, hy = l.hipY, up = l.footY + sin(PI * (l.t % 1)) * l.lift + (this.air || 0) * 9;
        let ax = l.foot[0] - hx, ay = up - hy, az = l.foot[1] - hz; const d = hypot(ax, ay, az) || 1, r = min(d, l.bone * 2 - .5);
        ax /= d; ay /= d; az /= d;
        let px = cos(a) * l.pole[0] - sin(a) * l.side * l.pole[2], py = l.pole[1], pz = sin(a) * l.pole[0] + cos(a) * l.side * l.pole[2];
        const k = px * ax + py * ay + pz * az; px -= k * ax; py -= k * ay; pz -= k * az; const pl = hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
        const rise = sqrt(max(0, l.bone ** 2 - r * r / 4)), X = [], Y = [], Z = [];
        for (const [u, v] of [[0, 0], [.25, .5], [.5, 1], [.75, .5], [1, 0]]) { X.push(hx + ax * r * u + px * rise * v); Y.push(max(2, hy + ay * r * u + py * rise * v)); Z.push(hz + az * r * u + pz * rise * v); }
        loft.shape(X, Y, Z, radii, radii, [px, py, pz]);
        if (foot) { foot.position.set(X[4], Y[4], Z[4]); foot.rotation.y = -(a + l.side * (l.splay ?? .5)); }
      });
    }
  }
  tentacles(m, radii, y) {
    for (const arm of this.arms) {
      const loft = new Loft(m, 34, 14, .02, .02); this.add(loft.mesh);
      this.each(() => loft.shape(column(arm.pts, 0), arm.pts.map((_, i) => y(i / (arm.n - 1), arm)), column(arm.pts, 1), radii, radii));
    }
  }
  /* Many copies of one small shape riding on the body: [joint, side, up, size, lean back, ahead]. */
  studs(geo, m, list) {
    const inst = this.add(new THREE.InstancedMesh(geo, m, list.length)); inst.castShadow = inst.receiveShadow = true; inst.frustumCulled = false;
    const o = new THREE.Object3D(); o.rotation.order = 'YXZ';
    this.each(() => {
      list.forEach(([j, side, up, size, lean = 0, ahead = 0, roll = 0], n) => {
        const p = this.at(j, side, ahead); o.position.set(p[0], up, p[1]); o.rotation.set(roll, -this.spine[j].a, lean); o.scale.setScalar(size); o.updateMatrix(); inst.setMatrixAt(n, o.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
    });
  }
  pose() {
    if (this.flies) this.group.position.y = (this.air || 0) * (120 + 8 * sin(this.flap || 0));
    for (const m of this.mounts) {
      const p = this.at(m.joint, m.side, m.ahead); m.g.position.set(p[0], typeof m.up === 'function' ? m.up() : m.up, p[1]); m.g.rotation.y = -this.spine[m.joint].a;
    }
    for (const f of this.poses) f();
    const h = this.spine[0], dx = this.mouse[0] - h.x, dz = this.mouse[1] - h.z, d = hypot(dx, dz) || 1, c = cos(h.a), s = sin(h.a);
    const to = V((dx * c + dz * s) / d, 0, (dz * c - dx * s) / d);
    for (const { e, dir, look } of this.eyes) e.quaternion.setFromUnitVectors(V(1, 0, 0), dir.clone().addScaledVector(to, look).normalize());
  }
}

/* ---------- shared parts ---------- */
const both = f => { f(-1); f(1); };
const four = (front, back, o, f = {}, b = {}) => [
  { at: front, side: -1, reach: 18, pair: 0, pole: [-.7, .8, .3], ...o, ...f }, { at: front, side: 1, reach: 18, pair: 1, pole: [-.7, .8, .3], ...o, ...f },
  { at: back, side: -1, reach: -14, pair: 1, pole: [.7, .8, .3], splay: 1.1, ...o, ...b }, { at: back, side: 1, reach: -14, pair: 0, pole: [.7, .8, .3], splay: 1.1, ...o, ...b }];
const paw = (skin, claw, n, long, r, tip) => l => {
  const g = new THREE.Group(); g.add(mesh(egg(r * 2, r * 1.3, r * 2), skin));
  for (let i = 0; i < n; i++) {
    const a = (i - (n - 1) / 2) * .5, d = [cos(a), sin(a)];
    g.add(horn(skin, [[0, 1, 0], [d[0] * long * .5, 3, d[1] * long * .5], [d[0] * long, 0, d[1] * long]], [r, r * .8, r * .7]));
    if (tip) g.add(mesh(egg(r * 1.5, r * .7, r * 1.5), skin, d[0] * long, 0, d[1] * long));
    if (claw) g.add(horn(claw, [[d[0] * long * .9, 1, d[1] * long * .9], [d[0] * long * 1.25, 1, d[1] * long * 1.25], [d[0] * long * 1.5, -2, d[1] * long * 1.5]], [r * .7, r * .5, .2], 8));
  }
  return g;
};
const ivory = () => wet('#f3e6c8', { roughness: .35 });
const line = (n, from, to) => Array.from({ length: n }, (_, i) => mix(from, to, i / (n - 1)));

/* A pair of dragon wings: shoulder S, elbow E, wrist W, finger tips F and body point B. Half folded on the ground, wide open in the air. */
function wings(p, k, { joint, up, S, E, W, F, B, claw }) {
  both(s => {
    const root = p.mount(joint, up, 4, s * 9), hinge = new THREE.Group(); root.scale.z = s; root.add(hinge);
    F.slice(1).forEach((f, i) => hinge.add(web(k.web, W, F[i], W, f)));
    hinge.add(web(k.web, W, F.at(-1), S, B, .16), web(k.web, S, W, S, E, 0, 0));
    hinge.add(horn(k.arm, [S, S.map((v, i) => mix(v, E[i], .55) + (i === 1 ? 2 : 0)), E, E.map((v, i) => mix(v, W[i], .55) + (i === 1 ? 2 : 0)), W], [6, 5, 4.6, 4.2, 4]));
    F.forEach(f => hinge.add(horn(k.arm, [W, W.map((v, i) => mix(v, f[i], .5) + (i === 1 ? 4 : 0)), f], [3.6, 2.4, .8])));
    hinge.add(horn(claw, [W, [W[0] + 8, W[1] + 4, W[2] + 2], [W[0] + 14, W[1] + 2, W[2] + 4]], [2.6, 2, .3]));
    p.each(() => { const a = p.air || 0; hinge.rotation.x = mix(-.5 - .06 * sin(p.clock * 2), -.12 - .62 * sin(p.flap || 0), a); hinge.rotation.y = mix(.5, 0, a); hinge.scale.z = mix(.62, 1.08, a); });
  });
}

/* Colour schemes for the web runner. */
const SCHEMES = [
  ['Black and gold', '#17171d', '#2b2b35', '#34343f', '#f2b632', '#f2b632', '#f2b632', '#ffd97a'],
  ['White and orange', '#eeeeea', '#c9ccd2', '#23262e', '#ff6a13', '#ff6a13', '#ff6a13', '#ffb27a'],
  ['Purple and gold', '#5a2bb8', '#2a1558', '#1d1233', '#ffc933', '#1d1233', '#ffc933', '#ffe9a0'],
  ['Black and lime', '#15181f', '#262b36', '#2f3542', '#a8f520', '#a8f520', '#a8f520', '#d4ff80'],
  ['Emerald and silver', '#0b7a4b', '#07462c', '#0d1f18', '#cfd8dc', '#cfd8dc', '#0d1f18', '#b8ffe0'],
  ['Royal blue and white', '#1b58d6', '#0f2f7a', '#0b1a40', '#f5f8ff', '#f5f8ff', '#f5f8ff', '#a9d4ff'],
  ['Maroon and silver', '#74101f', '#3c0912', '#19151a', '#c9d0d8', '#19151a', '#c9d0d8', '#e8eef5'],
  ['Pink and cyan', '#ef2f7f', '#5e1140', '#1b1030', '#38e4f0', '#1b1030', '#38e4f0', '#b5fbff'],
  ['Teal and coral', '#0d8a8f', '#0a4a50', '#14242c', '#ff7d61', '#14242c', '#ff7d61', '#c9fbff'],
  ['Silver and red', '#9ba4b0', '#59616d', '#20242b', '#e0202c', '#20242b', '#e0202c', '#ffd0d0'],
].map(([name, suit, belly, dark, trim, glove, scarf, visor]) => ({ name, suit, belly, dark, trim, glove, scarf, visor, swatch: [suit, trim] }));

/* ---------- the creatures ---------- */
const KINDS = [
{ name: 'Tar fiend', tile: '#cfc7b8', n: 14, gap: 15, bend: .24, top: 760,
  legs: four(3, 9, { hipY: 38, footY: 6, step: 34, lift: 20 }, { out: 74, reach: 46, bone: 54, hip: 28, pole: [-.6, 1, .6], splay: .15 }, { out: 54, reach: -18, bone: 40, hip: 16, pole: [.5, 1, .6], splay: .7 }),
  arms: [-2.75, -2.35, -2, -1.6, 1.6, 2, 2.35, 2.75].map((a, i) => ({ a, at: 3 + i % 4, start: 20, n: 11, seg: 11, push: 260 })),
  make: () => {
    const face = lit => texture((c, w, h) => {
      c.fillStyle = lit ? '#000' : '#08070a'; c.fillRect(0, 0, w, h);
      for (const s of [-1, 1]) for (const [x, y, l, t] of [[40, .36, 120, 34], [62, .22, 84, 22], [150, .5, 52, 16]]) {   // three burning slits on each side
        const g = c.createLinearGradient(w / 2 + s * x, 0, w / 2 + s * (x + l), 0); g.addColorStop(0, '#fff2a8'); g.addColorStop(.45, '#ff7a10'); g.addColorStop(1, '#c80f00'); c.fillStyle = g;
        c.beginPath(); c.moveTo(w / 2 + s * x, h * y + t); c.quadraticCurveTo(w / 2 + s * (x + l * .4), h * y - t * .6, w / 2 + s * (x + l), h * y - t * 1.5); c.quadraticCurveTo(w / 2 + s * (x + l * .7), h * y + t * .7, w / 2 + s * x, h * y + t); c.fill();
      }
    }, 1024, 512, true, true);
    return { skin: wet('#08070a', { bumpMap: lumps(500, 26), bumpScale: 1.6, roughness: .17, envMapIntensity: 1.5 }), limb: wet('#08070a', { bumpMap: lumps(500, 26), bumpScale: 1.6, roughness: .17, envMapIntensity: 1.5 }),
      face: wet('#fff', { map: face(false), emissive: '#fff', emissiveMap: face(true), emissiveIntensity: 1.8, roughness: .17 }), gum: wet('#4d0310', { emissive: '#ff2200', emissiveIntensity: .25 }), tongue: wet('#6b1fa0', { bumpMap: lumps(900, 6), bumpScale: .8 }), tooth: wet('#efe2b8', { roughness: .3 }), bone: wet('#08070a', { roughness: .2 }) };
  },
  build(p, k) {
    p.body(k.skin, [16, 22, 38, 46, 42, 33, 28, 26, 25, 24, 16, 10, 6, 3], [15, 21, 29, 33, 30, 25, 22, 20, 20, 18, 13, 9, 5, 3], [44, 46, 46, 44, 40, 36, 33, 31, 30, 28, 24, 20, 16, 12]);
    p.limbs(k.limb, [19, 23, 12, 17, 10], paw(k.limb, k.bone, 4, 19, 5.2), { rings: 32 });
    p.tentacles(k.limb, [9, 7, 5.6, 4.6, 4, 3.4, 2.8, 2, .8], (u, a) => 46 + sin(u * 2.8) * 34 + sin(p.clock * 6 + a.a * 7 + u * 5) * 14 * u);
    const top = [58, 66, 74, 76, 69, 60, 54, 50, 49, 45, 36, 28, 20];
    p.studs(cone(5, 26).scale(1, 1, .7), k.bone, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].flatMap(i => [[i, 0, top[i] - 5, 1.35 - i * .07, .7], ...(i < 8 && i > 1 ? [[i, 17, top[i] - 9, .85, .7, 7, .5], [i, -17, top[i] - 9, .85, .7, 7, -.5]] : [])]));
    both(s => { const m = p.mount(3, 48, 4, s * 32); m.add(mesh(egg(23, 20, 21), k.limb)); for (let i = 0; i < 3; i++) m.add(horn(k.bone, [[8 - i * 11, 12, s * 8], [4 - i * 12, 26, s * 15], [-8 - i * 12, 38, s * 17]], [5, 3.4, .3])); });
    const h = p.mount(0, 58, 14); h.add(mesh(egg(35, 24, 27), k.face), mesh(egg(27, 15, 21), k.gum, 6, -15, 0));
    both(s => { h.add(horn(k.bone, [[-8, 14, s * 16], [-22, 30, s * 26], [-44, 40, s * 30], [-62, 36, s * 22]], [7, 6, 4, .3]), horn(k.bone, [[-6, 0, s * 23], [-20, 6, s * 36], [-38, 8, s * 40]], [5, 3.6, .3])); });
    const jaw = new THREE.Group(); jaw.position.set(-14, -16, 0); h.add(jaw); jaw.add(mesh(egg(33, 9, 22), k.limb, 16, -14, 0));
    for (let i = -8; i <= 8; i++) {
      const a = i * .17, long = [22, 11, 16, 9][abs(i) % 4] * (abs(i) > 6 ? .7 : 1), up = mesh(cone(3, long), k.tooth, 5 + cos(a) * 29, -9, sin(a) * 23), low = mesh(cone(2.8, long * .85), k.tooth, 18 + cos(a) * 28, -11, sin(a) * 20);
      up.rotation.set(PI, 0, .12); low.rotation.z = -.12; h.add(up); jaw.add(low);
    }
    const tongue = new Loft(k.tongue, 30, 14, .03, .05), tips = [-1, 1].map(() => new Loft(k.tongue, 12, 10, .05, .05)); h.add(tongue.mesh, ...tips.map(t => t.mesh));
    p.each(() => {
      const near = max(0, 1 - hypot(p.mouse[0] - p.spine[0].x, p.mouse[1] - p.spine[0].z) / 260), w = u => sin(p.clock * 7 - u * 5) * 15 * u;
      jaw.rotation.z = -.2 - .34 * near - .1 * sin(p.clock * 3.4);
      const X = [8, 26, 42, 56, 68, 78], Y = [-20, -20, -28, -38, -38, -28], Z = [0, .2, .4, .6, .8, 1].map(w);
      tongue.shape(X, Y, Z, [7, 7.5, 6.5, 5.5, 4.5, 3], [3, 3, 2.8, 2.6, 2.4, 2]);
      tips.forEach((t, i) => { const s = i ? 1 : -1; t.shape([75, 84, 95], [-31, -22, -20], [Z[5] * .9, Z[5] + s * 6, Z[5] * 1.15 + s * 13], [3, 2, .3], [2, 1.6, .3]); });
    });
  } },

{ name: 'Night dragon', tile: '#9ad4ea', n: 20, gap: 14, bend: .34, top: 760, turn: 6.5, flies: true, legs: four(6, 11, { out: 34, hipY: 18, hip: 10 }),
  make: () => {
    const skin = o => wet('#2a2470', { roughness: .45, clearcoat: .35, clearcoatRoughness: .4, envMapIntensity: .85, ...o });
    return { skin: skin({ color: '#ffffff', map: texture(c => around(c, '#2a2470', '#352d8a', '#8f86d8')) }), limb: skin(), arm: skin({ color: '#1f1a58' }), plate: skin({ color: '#7feaff' }), bone: wet('#f1e7d2', { roughness: .35 }),
      web: mat({ color: '#5b4cc4', side: THREE.DoubleSide, roughness: .75, envMapIntensity: .6 }), eye: wet('#fff', { map: eyeMap('#ffb52e', '#ffe27a', '#e06a00', [.2, .8]) }),
      fire: ['#ff6a12', '#ffb020', '#fff0a0'].map(color => new THREE.MeshBasicMaterial({ color })) };
  },
  build(p, k) {
    const W = [11, 18, 22, 19, 14, 15, 20, 24, 25, 23, 20, 17, 14, 12, 10, 8, 6.5, 5.4, 4.4, 3.4], H = [8, 14, 18, 16, 13, 14, 18, 21, 22, 20, 18, 15, 13, 11, 9, 7.6, 6.2, 5.2, 4.3, 3.4], Y = [31, 34, 36, 35, 31, 28, 27, 27, 27, 26, 25, 24, 22, 20, 19, 18, 18, 19, 21, 24];
    p.body(k.skin, W, H, Y, { rings: 70, sides: 24 });
    p.limbs(k.limb, [9, 8, 6, 6, 5], paw(k.limb, k.bone, 3, 10, 3.6));
    p.studs(cone(4.5, 15).scale(1.5, 1, .5), k.plate, [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map(i => [i, 0, Y[i] + H[i] - 3, [.7, .9, 1.1, 1.25, 1.25, 1.15, 1.05, .95, .85, .75, .65, .6, .5, .45][i - 4], .7]));
    const h = p.mount(2, 38); both(s => {
      h.add(horn(k.bone, [[-6, 10, s * 9], [-20, 20, s * 13], [-36, 24, s * 15], [-50, 33, s * 13]], [5.2, 4.6, 3, .5]));
      p.eye(h, k.eye, 8.4, 8, 5, s * 13, [.65, .6, s], .45); });
    const nose = p.mount(0, 36, 4); both(s => nose.add(mesh(egg(2.4, 1.6, 1.8), k.arm, 0, 0, s * 4.5)));
    const tail = p.mount(19, 24, 0); tail.add(horn(k.plate, [[4, 0, 0], [-8, 2, 0], [-20, 5, 0], [-34, 9, 0]], [3, 9, 6, .5]));
    wings(p, k, { joint: 7, up: 40, S: [0, 0, 0], E: [-4, 10, 30], W: [20, 14, 62], F: [[4, 8, 142], [-40, 2, 122], [-72, 0, 82]], B: [-72, -8, 4], claw: k.bone });
    // a click makes it breathe a little fire
    const mouth = p.mount(0, 28, 12), puffs = Array.from({ length: 9 }, (_, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), k.fire[i % 3]); m.visible = false; mouth.add(m); return m; });
    p.each(() => puffs.forEach((m, i) => { const t = (p.fire || 0) * 1.6 - i * .07; m.visible = p.fire > 0 && t > 0 && t < 1; if (!m.visible) return;
      const size = 13 * sin(PI * t ** .7) * (1 - i * .03) + .1; m.position.set(t * 105, t * 10 + sin(i * 2.4) * 5 * t, sin(i * 4.1) * 16 * t); m.scale.setScalar(size); }));
  } },

{ name: 'Web runner', tile: '#f0a08c', schemes: SCHEMES, n: 8, gap: 13, bend: .26, top: 760, turn: 7,
  legs: four(2, 6, { hipY: 28, footY: 6, step: 30, lift: 18 }, { out: 40, reach: 36, bone: 37, hip: 19, pole: [-.7, .6, .9], splay: .1 }, { out: 42, reach: -24, bone: 42, hip: 10, pole: [.9, .7, .9], splay: .9 }),
  arms: [-.13, .13].map(a => ({ a: PI + a, at: 1, start: 10, n: 9, seg: 9, push: 120 })),
  make: ({ suit: A, belly, dark: D, trim: T, glove, scarf: Q, visor } = SCHEMES[0]) => {
    const weave = scales(70, 140);
    const suit = texture(c => { around(c, A, A, belly); c.fillStyle = D; for (const u of [0, 1, .5]) c.fillRect(u * TW - 34, 0, 68, TH);
      c.strokeStyle = T; c.lineWidth = 5; for (const u of [.066, .434]) { c.beginPath(); c.moveTo(u * TW, 0); c.lineTo(u * TW, TH); c.stroke(); }
      c.fillStyle = T; const x = .25 * TW, y = .3 * TH; for (const o of [0, 74, 148]) { c.beginPath(); [[-74, 60], [0, 0], [74, 60], [74, 92], [0, 32], [-74, 92]].forEach(([a, b]) => c.lineTo(x + a * (1 - o / 260), y + o + b)); c.fill(); } });
    const limb = texture(c => { c.fillStyle = A; c.fillRect(0, 0, TW, TH); c.fillStyle = D; c.fillRect(.6 * TW, 0, .3 * TW, TH); c.fillRect(0, .44 * TH, TW, 120); c.fillStyle = D; c.fillRect(0, .72 * TH, TW, TH); c.fillStyle = T; c.fillRect(0, .72 * TH, TW, 14); });
    const face = texture((c, w, h) => { c.fillStyle = A; c.fillRect(0, 0, w, h); c.fillStyle = D; c.beginPath(); c.ellipse(w / 2, h * .58, 168, 178, 0, 0, 7); c.fill();
      const v = grow => { c.beginPath(); c.moveTo(w / 2 - 150 - grow, h * .34 - grow); c.quadraticCurveTo(w / 2, h * .42 - grow, w / 2 + 150 + grow, h * .34 - grow); c.lineTo(w / 2 + 112 + grow, h * .55 + grow); c.quadraticCurveTo(w / 2, h * .5 + grow * 2.4, w / 2 - 112 - grow, h * .55 + grow); c.closePath(); c.fill(); };
      c.fillStyle = T; v(9); const g = c.createLinearGradient(0, h * .32, 0, h * .56); g.addColorStop(0, '#ffffff'); g.addColorStop(1, visor); c.fillStyle = g; v(0); }, 1024, 512, true, true);
    const cloth = map => mat({ map, roughness: .55, bumpMap: weave, bumpScale: .5, sheen: .5, clearcoat: .15 });
    return { suit: cloth(suit), limb: cloth(limb), face: mat({ map: face, roughness: .22, clearcoat: 1 }), glove: mat({ color: glove, roughness: .5 }), hood: mat({ color: A, roughness: .6 }), scarf: mat({ color: Q, roughness: .7, side: THREE.DoubleSide }), silk: mat({ color: '#fff', roughness: .3, emissive: '#fff', emissiveIntensity: .3 }) };
  },
  build(p, k) {
    p.body(k.suit, [10, 21, 25, 20, 15.5, 16.5, 17, 11], [10, 15, 16, 14, 12, 13, 14, 10], [42, 41, 39, 37, 35, 34, 32, 30], { cap: .1, tail: .12, rings: 60 });
    p.limbs(k.limb, [9.5, 10, 7, 8, 5.5], l => paw(k.glove, null, l.reach > 0 ? 5 : 3, l.reach > 0 ? 12 : 9, l.reach > 0 ? 2.3 : 4)(l), { rings: 32 });
    both(s => { p.mount(2, 38, 1, s * 21).add(mesh(egg(12, 11, 11), k.hood)); });
    const h = p.mount(0, 55, 8); h.add(mesh(egg(18, 17, 15.5), k.face), horn(k.hood, [[-6, 6, 0], [-18, 10, 0], [-28, 4, 0]], [12, 8, 1]));
    for (const arm of p.arms) { const f = new Loft(k.scarf, 30, 12, .02, .02); p.add(f.mesh); p.each(() => f.shape(column(arm.pts, 0), arm.pts.map((_, i) => 54 + sin(p.clock * 6 - i * .8 + arm.a) * 1.1 * i - i * 1.5), column(arm.pts, 1), [3, 4, 4.6, 5, 5.4, 4], [2.4, 1.2, 1, 1, 1, .8])); }
    p.mount(1, 50, -2).add(mesh(new THREE.TorusGeometry(11, 4.5, 14, 30).rotateY(PI / 2), k.scarf));
    // A silk line shot from one hand to the mouse whenever it is far away.
    const silk = new Loft(k.silk, 30, 8, .01, .01); p.add(silk.mesh);
    p.each(() => { const f = p.legs[1].foot, [mx, mz] = p.mouse, d = hypot(mx - f[0], mz - f[1]); silk.mesh.visible = d > 90; if (d > 90) silk.shape([f[0], mix(f[0], mx, .5), mx], [10, 22 + 5 * sin(p.clock * 20), 3], [f[1], mix(f[1], mz, .5), mz], [1.5, 1, 1.5], [1.5, 1, 1.5]); });
  } },

{ name: 'Butterfly', tile: '#ffd35c', n: 8, gap: 10, bend: .2, top: 540, turn: 7, sway: (i, c) => 9 * sin(c.clock * 2.6),
  make: () => {
    const paint = (fore, lit) => texture((c, w, h) => {
      const P = new Path2D(), q = (...a) => P.bezierCurveTo(...a.map((v, i) => v * (i % 2 ? h : w)));
      if (fore) { P.moveTo(0, .7 * h); q(.22, .4, .6, .08, .93, .04); q(1, .03, 1, .12, .97, .2); q(.9, .4, .9, .58, .84, .78); q(.8, .9, .64, .93, .46, .9); q(.28, .87, .12, .86, 0, .8); }
      else { P.moveTo(0, .16 * h); q(.2, .02, .62, .02, .86, .18); q(1, .28, .96, .42, .9, .5); q(.92, .58, .82, .62, .8, .68); q(.8, .76, .76, .9, .72, .985); q(.68, 1, .62, .9, .62, .78); q(.5, .8, .46, .74, .4, .74); q(.24, .7, .1, .58, .05, .46); q(0, .38, 0, .3, 0, .24); }
      const root = [0, fore ? .74 * h : .2 * h];
      c.save(); c.clip(P);
      const g = c.createRadialGradient(...root, 20, ...root, w * 1.02);
      [[0, '#06123c'], [.16, '#0a3ea8'], [.45, '#0f7ff0'], [.72, '#29c4ff'], [1, '#0a4fc0']].forEach(s => g.addColorStop(...s)); c.fillStyle = g; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) { c.fillStyle = i % 2 ? 'rgba(190,240,255,.10)' : 'rgba(0,10,60,.13)'; c.fillRect(random() * w, random() * h, 5, 2); }   // wing dust
      const ends = fore ? [[.95, .05], [.97, .2], [.92, .38], [.89, .55], [.83, .78], [.66, .9], [.4, .89]] : [[.86, .18], [.95, .34], [.88, .52], [.79, .7], [.62, .78], [.38, .73], [.12, .58]];
      c.lineCap = 'round'; c.strokeStyle = 'rgba(3,8,30,.85)';
      const cell = [w * .42, fore ? h * .52 : h * .32];
      ends.forEach(([x, y], i) => { c.lineWidth = 6; c.beginPath(); c.moveTo(...(i < 5 ? cell : root)); c.quadraticCurveTo(mix(cell[0], x * w, .5), mix(cell[1], y * h, .5) + (i - 3) * 9, x * w, y * h); c.stroke(); });
      c.lineWidth = 9; c.beginPath(); c.ellipse(w * .21, mix(root[1], cell[1], .5), w * .25, h * .07, atan2(cell[1] - root[1], cell[0]), 0, 7); c.stroke();
      c.strokeStyle = '#05060f'; c.lineWidth = 120; c.stroke(P);
      if (fore) { const t = c.createRadialGradient(w, 0, 60, w, 0, w * .5); t.addColorStop(0, '#05060f'); t.addColorStop(.7, 'rgba(5,6,15,.85)'); t.addColorStop(1, 'rgba(5,6,15,0)'); c.fillStyle = t; c.fillRect(0, 0, w, h); }
      const gem = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.ellipse(x * w, y * h, r, r * .8, 0, 0, 7); c.fill(); };
      if (fore) { [[.84, .15, 20], [.9, .22, 13], [.75, .2, 15], [.86, .32, 14], [.84, .45, 13], [.82, .58, 13], [.77, .72, 13], [.63, .83, 12], [.49, .84, 11]].forEach(([x, y, r]) => gem(x, y, r, '#f4fbff')); }
      else { [[.86, .3], [.83, .42], [.73, .57], [.55, .7], [.4, .67]].forEach(([x, y]) => gem(x, y, 14, '#bdefff')); for (const [x, y, r] of [[.68, .66, 46], [.24, .55, 34]]) { gem(x, y, r, '#05060f'); gem(x, y, r * .8, '#ff5a1c'); gem(x, y, r * .45, '#0b1030'); gem(x - .012, y - .012, r * .16, '#fff'); } }
      c.restore();
    }, 1024, 1024, true, true);
    const m = map => mat({ map, alphaTest: .5, side: THREE.DoubleSide, roughness: .72, iridescence: .35, iridescenceIOR: 1.4, envMapIntensity: .7 });
    const coat = texture(c => { c.fillStyle = '#10131f'; c.fillRect(0, 0, TW, TH); speckle(c, 500, '#3f63a8', 7, .5); for (let v = .5; v < 1; v += .09) { c.fillStyle = '#5f7fc0'; c.fillRect(0, v * TH, TW, 9); } });
    return { fore: m(paint(true)), hind: m(paint(false)), coat, skin: mat({ map: coat, roughness: .7 }), dark: wet('#0a0c16') };
  },
  build(p, k) {
    const y = () => 62 + sin(p.clock * 2.6) * 8, b = p.body(k.skin, [7, 9.5, 9, 6.5, 6, 5.4, 4.4, 2.6], [7, 9.5, 9, 6.5, 6, 5.4, 4.4, 2.6], y, { rings: 50, cap: .1, tail: .1 }); p.add(fur(b.geo, k.coat, 2.6, '#fff', 8));
    const h = p.mount(0, y, 3); both(s => {
      h.add(mesh(egg(4.6, 5, 4), k.dark, 1, 2, s * 6), horn(k.dark, [[4, 5, s * 2], [22, 14, s * 11], [42, 12, s * 20]], [.9, .7, .7]), mesh(egg(3.4, 1.9, 1.9), k.dark, 43, 12, s * 20.5));
      const m = p.mount(2, () => y() + 6, 0, s * 4), g = new THREE.Group(), g2 = new THREE.Group(); m.scale.z = s; m.add(g2, g);
      const a = wing(k.fore, 122, 104, 3), c = wing(k.hind, 96, 104, 2); a.position.set(27, 1.5, 0); c.position.set(-34, 0, 0); g.add(a); g2.add(c);
      const bend = (o, long, amount) => { const q = o.geometry.attributes.position; for (let i = 0; i < q.count; i++) { const u = q.getZ(i) / long; q.setY(i, sin(u * PI) * 3 + amount * u * u); } q.needsUpdate = true; o.geometry.computeVertexNormals(); };
      p.each(() => { const f = t => sin(t) + .28 * sin(2 * t + .6), t = p.clock * 8; g.rotation.x = -.42 - .62 * f(t); g2.rotation.x = -.36 - .52 * f(t - .4); bend(a, 122, 20 * cos(t)); bend(c, 96, 14 * cos(t - .4)); });
    });
    const curl = p.mount(0, () => y() - 3, 7); curl.add(horn(k.dark, [[0, 0, 0], [8, -5, 0], [12, -12, 0], [7, -15, 0], [5, -11, 0]], [1, .9, .8, .7, .5], 8));
  } },

{ name: 'Sea turtle', tile: '#2aa7b5', ink: '#fff', n: 9, gap: 14, bend: .1, top: 460, turn: 3.6,
  make: () => {
    const half = x => max(0, 1 - ((x - .12) / (x > .12 ? .88 : 1.12)) ** 2) ** .5 * (x < .1 ? 1 - .22 * ((.1 - x) / 1.1) : 1);   // shell outline, nose end at x = 1
    const S = 1024, plates = [], xs = [.8, .46, .12, -.22, -.54, -.82], xm = xs.slice(0, 5).map((v, i) => (v + xs[i + 1]) / 2), rim = x => .82 * half(x);
    xm.forEach((m, i) => plates.push([[xs[i], -.13], [m, -.27], [xs[i + 1], -.13], [xs[i + 1], .13], [m, .27], [xs[i], .13]]));
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) plates.push([[xm[i], s * .27], [xs[i + 1], s * .13], [xm[i + 1], s * .27], [xm[i + 1] + .02, s * rim(xm[i + 1])], [(xm[i] + xm[i + 1]) / 2, s * rim(xs[i + 1])], [xm[i] + .02, s * rim(xm[i])]]);
      plates.push([[xs[0], s * .13], [xm[0], s * .27], [xm[0] + .02, s * rim(xm[0])], [xs[0] + .02, s * rim(xs[0])]], [[xm[4], s * .27], [xs[5], s * .13], [xs[5] - .04, s * rim(xs[5])], [xm[4] + .02, s * rim(xm[4])]]);
      const cut = Array.from({ length: 13 }, (_, i) => cos(i / 12 * PI)); for (let i = 0; i < 12; i++) plates.push([[cut[i] * .9, s * rim(cut[i] * .9)], [cut[i + 1] * .9, s * rim(cut[i + 1] * .9)], [cut[i + 1], s * half(cut[i + 1])], [cut[i], s * half(cut[i])]]);
    }
    const shell = bump => texture((c, w, h) => {
      const at = ([x, y]) => [(x + 1) / 2 * w, (y + 1) / 2 * h]; c.fillStyle = bump ? '#000' : '#f0dfa6'; c.fillRect(0, 0, w, h);
      for (const pl of plates) { const pts = pl.map(at), cx = pts.reduce((a, q) => a + q[0], 0) / pts.length, cy = pts.reduce((a, q) => a + q[1], 0) / pts.length, sh = pts.map(([x, y]) => { const d = hypot(x - cx, y - cy) || 1, k = max(.3, 1 - 7 / d); return [cx + (x - cx) * k, cy + (y - cy) * k]; });
        const R = max(...sh.map(([x, y]) => hypot(x - cx, y - cy))), ox = cx - R * .3, g = c.createRadialGradient(ox, cy, 2, cx, cy, R);
        (bump ? [[0, '#fff'], [.8, '#ccc'], [1, '#777']] : [[0, '#f2b04a'], [.35, '#b4631c'], [.75, '#6b3210'], [1, '#3c1a08']]).forEach(s => g.addColorStop(...s));
        c.save(); c.beginPath(); sh.forEach(q => c.lineTo(...q)); c.closePath(); c.fillStyle = g; c.lineJoin = 'round'; c.fill(); c.clip();
        for (let i = 0; i < 46; i++) { const a = random() * 7, r0 = R * (.1 + random() * .3), r1 = R * (.5 + random() * .6); c.strokeStyle = bump ? 'rgba(0,0,0,.16)' : i % 3 ? 'rgba(45,18,4,.45)' : 'rgba(255,206,110,.55)'; c.lineWidth = 2 + random() * 5; c.beginPath(); c.moveTo(ox + cos(a) * r0, cy + sin(a) * r0); c.lineTo(ox + cos(a) * r1, cy + sin(a) * r1); c.stroke(); }
        c.restore(); }
    }, S, S, !bump);
    const plated = (cols, rows) => ({ map: texture((c, w, h) => { c.fillStyle = '#f0e2b4'; c.fillRect(0, 0, w, h); const sx = w / cols, sy = h / rows; for (let r = 0; r <= rows; r++) for (let k = -1; k <= cols; k++) { const x = (k + (r % 2 ? .5 : 0)) * sx + sx / 2, y = r * sy, g = c.createRadialGradient(x, y, 0, x, y, max(sx, sy) * .6); g.addColorStop(0, '#6a8a4a'); g.addColorStop(1, '#2f4a2a'); c.fillStyle = g; c.beginPath(); for (let a = 0; a < 6; a++) c.lineTo(x + cos(a * PI / 3 + .5) * sx * .5, y + sin(a * PI / 3 + .5) * sy * .52); c.fill(); } }), bumpMap: scales(cols, rows), bumpScale: 1, roughness: .35, clearcoat: .7, clearcoatRoughness: .2 });
    return { half, shell: wet('#fff', { map: shell(false), bumpMap: shell(true), bumpScale: 1.6, roughness: .28, clearcoat: .9 }), skin: mat(plated(11, 22)), flip: mat(plated(8, 17)), beak: wet('#e6cf95', { roughness: .4 }), eye: wet('#fff', { map: eyeMap('#1b130c', '#5a3a14', '#0c0805', [.6, .6]) }), lid: mat({ color: '#3f5c35', roughness: .4, clearcoat: .6 }) };
  },
  build(p, k) {
    const y = () => 36 + sin(p.clock * 1.8) * 5;
    p.body(k.skin, [9, 15, 16, 13, 14, 20, 20, 12, 4], [8, 13, 13, 11, 12, 12, 10, 7, 3], y, { rings: 60, cap: .07 });
    const xs = line(25, 1, -1), loft = new Loft(k.shell, 70, 56, .02, .02).shape(xs.map(x => x * 66), xs.map(() => 0), xs.map(() => 0), xs.map(x => k.half(x) * 53), xs.map(x => k.half(x) * 27)), q = loft.pos, uv = loft.geo.attributes.uv;
    for (let i = 0; i < q.count; i++) { uv.setXY(i, q.getX(i) / 132 + .5, q.getZ(i) / 106 + .5); if (q.getY(i) < 0) q.setY(i, q.getY(i) * .35); }
    p.mount(5, () => y() + 3, -4).add(loft.mesh);
    const h = p.mount(0, () => y() + 4, 2); h.add(new Loft(k.beak, 20, 18, .1, .1).shape([15, 9, 0], [-5, -3, -2], [0, 0, 0], [3, 7, 9], [3, 6, 7]).mesh);
    both(s => { h.add(mesh(egg(6.5, 5, 4), k.lid, -5, 5, s * 11)); p.eye(h, k.eye, 5, -4, 3, s * 12, [.4, .3, s], .25);
      const flipper = (j, ahead, side, pts, W, H) => { const m = p.mount(j, () => y() - 2, ahead, s * side), g = new THREE.Group(); m.scale.z = s; m.add(g); g.add(new Loft(k.flip, 44, 22, .05, .08).shape(column(pts, 0), column(pts, 1), column(pts, 2), W, H).mesh); return g; };
      const a = flipper(3, 0, 20, [[0, 0, 0], [12, 2, 24], [8, 1, 52], [-14, -2, 78], [-44, -5, 98]], [13, 16, 17, 13, 4], [7, 6, 4, 3, 1.5]), b = flipper(8, 12, 14, [[0, 0, 0], [-14, 0, 16], [-34, -2, 28]], [9, 13, 7], [5, 4, 2]);
      p.each(() => { const t = p.clock * 3.4; a.rotation.x = -.1 - .5 * sin(t); a.rotation.y = .25 * cos(t); a.rotation.z = .25 * cos(t); b.rotation.x = .2 * sin(t * .5 + s); b.rotation.y = .3 * sin(t * .5 + s); }); });
  } },

{ name: 'Gecko', tile: '#ffb3a7', n: 23, legs: four(5, 11, { out: 44, hipY: 15, hip: 11 }),
  make: () => ({ skin: mat({ roughness: .42, clearcoat: .5, clearcoatRoughness: .3, bumpMap: scales(40, 110), bumpScale: .7, map: texture(c => {
      around(c, '#3f86cc', '#2a62a4', '#cfe3ee'); speckle(c, 900, '#8fc6f2', 4); speckle(c, 500, '#123a6b', 4);
      for (let i = 0; i < 90; i++) { const u = .02 + random() * .46, v = .06 + i / 90 * .9, r = mix(15, 7, v) * (.7 + random() * .6); spot(c, u, v, r * 1.25, r * 1.25, '#7a2a10'); spot(c, u, v, r, r, '#ff7422'); }
      mouth(c, .1);
    }) }), limb: mat({ color: '#2d68ab', roughness: .45, clearcoat: .4, bumpMap: scales(18, 40), bumpScale: .6 }), eye: wet('#fff', { map: eyeMap('#d98a12', '#ffc93a', '#a14e00', [.16, .85]) }) }),
  build(p, k) {
    p.body(k.skin, [9, 16, 21, 20, 14, 15, 20, 23, 24, 23, 21, 17, 13, 12, 12, 11, 10, 9, 8, 6, 4.5, 3, 1.5], [6, 10, 13, 13, 11, 12, 14, 16, 16, 15, 14, 12, 10, 10, 10, 9.5, 8.5, 7.5, 6.5, 5.5, 4, 3, 1.5], [15, 17, 18, 18, 17, 17, 18, 18, 18, 17, 17, 16, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4]);
    p.limbs(k.limb, [8, 7.5, 5.5, 6, 4.5], paw(k.limb, null, 5, 13, 2.2, true));
    const h = p.mount(2, 26); both(s => { h.add(mesh(egg(10, 9, 9), k.limb, 0, -1, s * 13)); p.eye(h, k.eye, 8.5, 1, 2, s * 14.5, [.35, .55, s], .35); });
  } },

{ name: 'Coral snake', tile: '#8ed6a4', n: 36, gap: 12, bend: .3,
  sway: (i, c) => min(1, i / 6) * 13 * sin(i * .46 - c.walk * .042),
  make: () => ({ skin: wet('#fff', { roughness: .32, clearcoat: .8, clearcoatRoughness: .2, bumpMap: scales(26, 150), bumpScale: 1, map: texture(c => {
      c.fillStyle = '#c91f33'; c.fillRect(0, 0, TW, TH);
      for (let v = .12, i = 0; v < 1; v += .058, i++) { c.fillStyle = '#17101c'; c.fillRect(0, v * TH, TW, 30); c.fillStyle = '#ffe9b0'; c.fillRect(0, v * TH + 9, TW, 12); }
      c.fillStyle = '#17101c'; c.fillRect(0, 0, TW, 34); speckle(c, 900, '#000', 3, .15); mouth(c, .06);
    }) }), eye: wet('#fff', { map: eyeMap('#c98d12', '#ffd84a', '#8a4b00', [.18, .9]) }), tongue: wet('#8d1030') }),
  build(p, k) {
    p.body(k.skin, [8, 14, 16, 12, 11, ...line(16, 11, 14), ...line(15, 13.5, 1)], [6, 9, 10, 9, 10, ...line(16, 10, 13), ...line(15, 12.5, 1)], [13, 15, 15, 12, ...line(32, 11.5, 3)], { rings: 120, cap: .025 });
    const h = p.mount(1, 21); both(s => p.eye(h, k.eye, 5, 0, 0, s * 9.5, [.4, .4, s], .3));
    const t = p.mount(0, 13, 7), f = new THREE.Group(); t.add(f); f.add(horn(k.tongue, [[0, 0, 0], [9, 1, 0], [18, 0, 0]], [1.6, 1.5, 1.4])); both(s => f.add(horn(k.tongue, [[17, 0, 0], [23, 1, s * 3], [29, 3, s * 7]], [1.3, 1, .4])));
    p.each(() => { const q = p.clock % 1.5; f.scale.x = max(.01, q < .6 ? sin(q / .6 * PI) : 0); f.rotation.z = sin(p.clock * 30) * .15; });
  } },

{ name: 'Tarantula', tile: '#ffcf4a', n: 5, gap: 16, bend: .25, turn: 7,
  legs: [[62, 46], [26, 74], [-18, 76], [-60, 54]].flatMap(([reach, out], n) => [-1, 1].map(side => ({ at: 1, side, reach, out, pair: (n + (side > 0)) % 2, bone: 52, hip: 9, hipY: 22, footY: 3, step: 26, lift: 14, pole: [0, 1, .15] }))),
  make: () => ({ coat: texture(c => { c.fillStyle = '#3a2219'; c.fillRect(0, 0, TW, TH); speckle(c, 1500, '#8a5a3c', 5, .35); speckle(c, 700, '#120806', 5, .4); }),
    leg: texture(c => { c.fillStyle = '#2a1610'; c.fillRect(0, 0, TW, TH); for (const [v, t] of [[.42, 120], [.7, 60], [.18, 50]]) { c.fillStyle = '#ff6a1c'; c.fillRect(0, v * TH, TW, t); } speckle(c, 900, '#000', 4, .25); }),
    eye: wet('#050308'), fang: wet('#1a0a0a') }),
  build(p, k) {
    const skin = mat({ map: k.coat, roughness: .9 }), leg = mat({ map: k.leg, roughness: .8 });
    const furry = (g, geo, map, len, x = 0) => { const o = new THREE.Group(); o.position.x = x; o.add(mesh(geo, skin), fur(geo, map, len)); g.add(o); };
    furry(p.mount(0, 21, -10), egg(23, 12, 18), k.coat, 4); furry(p.mount(3, 27, 0), egg(32, 21, 26), k.coat, 8);
    p.limbs(leg, [6.5, 6, 5, 5, 3.5, 3]); 
    p.group.children.filter(o => o.isMesh && o.material === leg).forEach(o => p.add(fur(o.geometry, k.leg, 3.2, '#fff', 7)));
    const h = p.mount(0, 30, 8); both(s => { h.add(mesh(egg(4, 4, 4), k.eye, 2, 1, s * 4), mesh(egg(2.4, 2.4, 2.4), k.eye, 0, 2, s * 9.5), mesh(egg(2, 2, 2), k.eye, -4, 3, s * 7));
      const f = p.mount(0, 17, 14, s * 6); furry(f, egg(9, 6, 5), k.coat, 3); f.add(horn(k.fang, [[7, -2, 0], [11, -6, 0], [9, -12, 0]], [2.6, 2, .3])); });
  } },

{ name: 'Koi fish', tile: '#1780a8', ink: '#fff', n: 12, gap: 14, bend: .22, turn: 4.5,
  sway: (i, c) => (i / 11) ** 1.6 * 17 * sin(c.clock * 7 - i * .45),
  make: () => {
    const rays = texture((c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,170,130,1)'); g.addColorStop(1, 'rgba(255,240,230,.55)'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(200,80,40,.45)'; c.lineWidth = 2; for (let x = 6; x < w; x += 13) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } }, 256, 256);
    return { skin: wet('#fff', { roughness: .2, sheen: .4, bumpMap: scales(24, 44), bumpScale: 1.1, map: texture(c => {
      around(c, '#fffaf0', '#fff4ea', '#fff'); 
      const patch = (u, v, r, col) => { for (let i = 0; i < 16; i++) spot(c, u + (random() - .5) * r * .0032, v + (random() - .5) * r * .0016, r * (.35 + random() * .35), r * (.35 + random() * .35), col); };
      patch(.25, .2, 100, '#f2410f'); patch(.2, .47, 110, '#f2410f'); patch(.32, .7, 70, '#f2410f'); patch(.05, .42, 40, '#1d1620'); patch(.42, .3, 34, '#1d1620'); patch(.3, .84, 30, '#1d1620');
      c.strokeStyle = 'rgba(120,60,40,.35)'; c.lineWidth = 3; for (const k of [0, 1]) { c.beginPath(); c.ellipse(k ? .5 * TW : 0, .2 * TH, 44, 60, 0, 0, 7); c.stroke(); } }) }),
      fin: mat({ map: rays, transparent: true, side: THREE.DoubleSide, roughness: .3, clearcoat: .6, depthWrite: false }), eye: wet('#fff', { map: eyeMap('#f3ead6', '#2a1d18', '#c98a3a', [.6, .6]) }), lip: wet('#ffb49a') };
  },
  build(p, k) {
    const y = i => 34 + sin(p.clock * 2) * 3;
    p.body(k.skin, [9, 16, 21, 24, 25, 24, 22, 18, 14, 10, 7, 5], [9, 15, 20, 23, 25, 24, 22, 18, 15, 12, 10, 9], y, { cap: .07, tail: .03, rings: 60 });
    const fin = (j, up, ahead, side, s, list) => { const m = p.mount(j, () => y() + up, ahead, side), g = new THREE.Group(); m.scale.z = s; m.add(g); list.forEach(l => g.add(web(k.fin, ...l, .06, 2))); return g; };
    both(s => {
      const a = fin(3, -10, 4, s * 17, s, [[[0, 0, 0], [6, -4, 44], [-10, 0, 0], [-24, -6, 40]]]), b = fin(7, -8, 0, s * 12, s, [[[0, 0, 0], [-4, -4, 26], [-9, 0, 0], [-24, -6, 20]]]);
      p.each(() => { a.rotation.y = .25 * sin(p.clock * 5); a.rotation.x = .3 * sin(p.clock * 5 + 1); b.rotation.x = .25 * sin(p.clock * 5 + 2); });
      const h = p.mount(1, () => y() + 5); p.eye(h, k.eye, 4.6, 0, 0, s * 13, [.3, .5, s], .3); h.add(horn(k.lip, [[9, -8, s * 7], [14, -9, s * 12], [16, -13, s * 17]], [1.4, 1.1, .4]));
    });
    fin(5, 19, 16, 0, 1, [[[0, 0, 0], [-10, 24, 4], [-44, -3, 0], [-58, 14, 5]]]);
    const t = fin(11, 0, 2, 0, 1, [[[0, 7, 0], [-58, 34, 14], [-2, 0, 0], [-36, 0, 0]], [[-2, 0, 0], [-36, 0, 0], [0, -7, 0], [-54, -14, -22]]]); t.rotation.x = .75;
    p.each(() => { t.rotation.y = .35 * sin(p.clock * 7 - 5.6); });
  } },

{ name: 'Octopus', tile: '#bfe3ff', n: 4, gap: 13, bend: .2,
  arms: line(8, -1.45, 1.45).map(a => ({ a: PI + a, at: 0, start: 17, n: 11, seg: 12, push: 100 })),
  make: () => ({ skin: wet('#fff', { roughness: .3, clearcoat: .9, bumpMap: lumps(1600, 9), bumpScale: 1.2, map: texture(c => { around(c, '#d93a6e', '#e8557f', '#ffd0d0'); speckle(c, 700, '#ff9db0', 9, .3); speckle(c, 700, '#8f1244', 8, .3); }) }),
    sucker: wet('#ffdcd8'), eye: wet('#fff', { map: eyeMap('#f6d365', '#f7b52c', '#a85a00', [.85, .3]) }) }),
  build(p, k) {
    const m = p.mount(2, () => 42 + sin(p.clock * 2.4) * 1.5, -8), bulb = mesh(egg(38, 27, 29), k.skin); bulb.rotation.z = -.2; m.add(bulb);
    p.mount(0, 27, -2).add(mesh(egg(25, 19, 24), k.skin));
    p.tentacles(k.skin, [12, 11, 9, 7.5, 6.5, 5.5, 4.5, 3.5, 2.4, 1.2], (u, a) => mix(19, 5, min(1, u * 2)) + max(0, u - .55) * 40 * (.5 + .5 * sin(p.clock * 2 + a.a * 9)));
    p.each(() => { bulb.scale.set(1, 1 + .04 * sin(p.clock * 2.4), 1 + .04 * sin(p.clock * 2.4)); });
    const h = p.mount(0, 42, 6); both(s => { h.add(mesh(egg(11, 10, 10), k.skin, 0, -2, s * 13)); p.eye(h, k.eye, 8.5, 3, 2, s * 15, [.7, .5, s * .7], .5); });
  } },

{ name: 'Centipede', tile: '#e6dd55', n: 23, gap: 13, bend: .3, sway: (i, c) => min(1, i / 6) * 5 * sin(i * .45 - c.walk * .03),
  make: () => ({ shell: wet('#5a1424', { bumpMap: lumps(300, 20), bumpScale: .5 }), edge: wet('#b13a1c'), leg: wet('#ff8a1e'), head: wet('#d2401a'), eye: wet('#0a0508') }),
  build(p, k) {
    const legGeo = horn(k.leg, [[0, 0, 0], [2, 7, 11], [0, 5, 22], [-6, -9, 32]], [3, 2.6, 2, .5], 8).geometry, plate = egg(10.5, 7, 14), rim = egg(8.5, 5, 15);
    for (let i = 1; i < 23; i++) {
      const s = i > 18 ? 1 - (i - 18) * .13 : 1, m = p.mount(i, 13), a = mesh(plate, k.shell, 0, 1, 0), b = mesh(rim, k.edge, -3, -1, 0); a.scale.setScalar(s); b.scale.setScalar(s); m.add(a, b);
      both(q => { const g = new THREE.Group(), l = mesh(legGeo, k.leg, 0, 0, 9 * s); g.scale.z = q; l.scale.setScalar(s); g.add(l); m.add(g); p.each(() => { const f = p.walk * .11 + i * .8 + (q > 0 ? PI : 0); l.rotation.y = sin(f) * .4; l.rotation.x = -max(0, cos(f)) * .25; }); });
    }
    const h = p.mount(0, 13); h.add(mesh(egg(15, 8, 14), k.head)); both(s => {
      h.add(mesh(egg(3.4, 3.4, 3.4), k.eye, 6, 5, s * 8), horn(k.head, [[9, -2, s * 9], [20, -3, s * 11], [24, -4, s * 3]], [4, 3, .4]));
      const a = horn(k.leg, [[10, 3, s * 5], [26, 12, s * 16], [44, 10, s * 26], [62, 4, s * 42]], [2.4, 2, 1.5, .5]); h.add(a); p.each(() => { a.rotation.y = sin(p.clock * 4 + s) * .15; });
      p.mount(22, 11).add(horn(k.leg, [[-4, 0, s * 3], [-18, 6, s * 9], [-36, 0, s * 15]], [2.8, 2.2, .5]));
    });
  } },

{ name: 'Bee', tile: '#f7a8cf', n: 6, gap: 13, bend: .2, top: 560, turn: 8, sway: (i, c) => 6 * sin(c.clock * 4),
  make: () => {
    const coat = texture(c => { c.fillStyle = '#ffb80f'; c.fillRect(0, 0, TW, TH); c.fillStyle = '#1c100a'; for (const v of [.2, .42, .64, .84]) c.fillRect(0, v * TH, TW, .115 * TH); });
    const glass = texture((c, w, h) => { c.fillStyle = 'rgba(225,244,255,.42)'; c.beginPath(); c.moveTo(0, h * .5); c.bezierCurveTo(w * .4, -h * .1, w, h * .05, w * .98, h * .5); c.bezierCurveTo(w * .95, h * .95, w * .4, h * .9, 0, h * .56); c.fill(); c.strokeStyle = 'rgba(70,45,30,.75)'; c.lineWidth = 3; c.stroke(); c.lineWidth = 2; for (const y of [.25, .4, .55, .7]) { c.beginPath(); c.moveTo(0, h * .52); c.quadraticCurveTo(w * .45, h * (y - .05), w * .9, h * y); c.stroke(); } for (const x of [.4, .6, .78]) { c.beginPath(); c.moveTo(w * x, h * .2); c.lineTo(w * (x - .05), h * .75); c.stroke(); } }, 512, 256, true, true);
    const gold = texture(c => { c.fillStyle = '#f0a61c'; c.fillRect(0, 0, TW, TH); speckle(c, 900, '#fff0a0', 6, .3); });
    return { coat, gold, skin: wet('#fff', { map: coat, roughness: .35 }), under: mat({ map: gold }), dark: wet('#1c100a'), eye: wet('#1a0d0a', { iridescence: 1, iridescenceIOR: 1.6 }), wing: wet('#fff', { map: glass, transparent: true, side: THREE.DoubleSide, iridescence: 1, depthWrite: false }) };
  },
  build(p, k) {
    const y = () => 62 + sin(p.clock * 3.3) * 5, b = p.body(k.skin, [16, 23, 25, 22, 14], [15, 21, 23, 20, 12], y, { from: 1, rings: 44, cap: .2, tail: .25 }); p.add(fur(b.geo, k.coat, 3.4, '#fff', 9));
    const t = p.mount(1, y, 4), chest = egg(19, 18, 19); t.add(mesh(chest, k.under), fur(chest, k.gold, 8));
    const h = p.mount(0, y, 9); h.add(mesh(egg(13, 13, 15), k.dark)); 
    both(s => {
      h.add(mesh(egg(8, 10, 6), k.eye, 4, 3, s * 11), horn(k.dark, [[9, 8, s * 4], [18, 18, s * 9], [30, 17, s * 14]], [1.6, 1.4, 1.6]));
      for (let i = 0; i < 3; i++) t.add(horn(k.dark, [[6 - i * 9, -12, s * 9], [8 - i * 12, -20, s * 20], [2 - i * 14, -34, s * 19]], [2.6, 2, .8]));
      const m = p.mount(1, () => y() + 14, 0, s * 9), g = new THREE.Group(); m.scale.z = s; m.add(g); const a = wing(k.wing, 70, 34, 4), c = wing(k.wing, 46, 24, 3); a.rotation.y = .25; c.rotation.y = .75; c.position.set(-10, -2, 0); a.castShadow = c.castShadow = false; g.add(a, c);
      p.each(() => { g.rotation.x = -.35 - .5 * sin(p.clock * 48); });
    });
    p.mount(5, y, -6).add(horn(k.dark, [[0, 0, 0], [-8, -1, 0], [-15, -4, 0]], [3, 1.8, .2]));
  } },

{ name: 'Crocodile', tile: '#a9c98a', n: 27, gap: 14, bend: .2, top: 600, legs: four(8, 15, { out: 50, hipY: 17, hip: 16, bone: 29 }),
  sway: (i, c) => i < 14 ? 0 : (i - 13) * 1.1 * sin(c.walk * .025 + c.clock * 1.5 - i * .3),
  make: () => ({ skin: mat({ roughness: .5, clearcoat: .45, clearcoatRoughness: .35, bumpMap: scales(22, 64), bumpScale: 2.6, map: texture(c => { around(c, '#39451f', '#5b6630', '#e4d6a0'); speckle(c, 1300, '#1f2810', 8, .3); speckle(c, 700, '#8b9550', 6, .3); for (let v = .28; v < .98; v += .058) stripe(c, v, .022, .2, 'rgba(22,28,10,.55)', .01); mouth(c, .23, 'rgba(15,10,5,.9)'); }) }),
    limb: mat({ color: '#4a5628', roughness: .55, clearcoat: .3, bumpMap: scales(12, 24), bumpScale: 2 }), scute: mat({ color: '#2f3a18', roughness: .45, clearcoat: .5 }), tooth: ivory(), claw: wet('#2a2416'), eye: wet('#fff', { map: eyeMap('#a8a020', '#e6d23a', '#6d6a10', [.13, .9]) }) }),
  build(p, k) {
    const w = [11, 13, 12, 13, 16, 21, 22, 22, 28, 33, 35, 35, 33, 30, 26, 22, 18, 16, 14, 13, 11.5, 10, 8.5, 7, 5, 3.5, 2], h = [6, 7, 7, 8, 10, 13, 14, 15, 17, 19, 20, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 7.5, 6, 4, 2], y = [15, 15, 15, 16, 18, 20, 20, 20, 21, 21, 21, 21, 21, 20, 19, 18, 17, 16, 15, 14, 12, 11, 10, 8.5, 7, 6, 5];
    p.body(k.skin, w, h, y, { rings: 96, cap: .03 });
    p.limbs(k.limb, [12, 11, 8, 8, 6], paw(k.limb, k.claw, 4, 11, 3.2));
    const rows = []; for (let i = 7; i < 26; i++) for (const [f, z] of i < 18 ? [[.18, 1], [.5, .85], [.76, .6]] : [[.32, .9]]) both(s => rows.push([i, s * f * w[i], y[i] + h[i] * sqrt(1 - f * f) - 1.5, z * (i < 18 ? 1.15 : 1.25 - (i - 18) * .08), .55, 0, s * f * .8]));
    p.studs(cone(5, 9).scale(1.3, 1, .6), k.scute, rows);
    const teeth = []; for (let i = 0; i < 5; i++) for (const a of [-5, 0, 5]) both(s => teeth.push([i, s * (w[i] - .6), y[i] + 1, .8 + (a === 0) * .45, 0, a, PI + s * -.35]));
    p.studs(cone(1.9, 6.5), k.tooth, teeth);
    const e = p.mount(5, 32); both(s => { e.add(mesh(egg(10, 7, 7.5), k.limb, -2, 0, s * 11)); p.eye(e, k.eye, 5.6, 1, 2, s * 13, [.5, .5, s], .3); });
    const n = p.mount(0, 21, 2); both(s => n.add(mesh(egg(4.5, 3, 3.4), k.limb, 0, 0, s * 4.5), mesh(egg(1.6, 1.2, 1.2), k.claw, 1.5, 2.4, s * 5)));
  } },
];

/* ---------- drawing: each creature gets its own pass, light and soft ground shadow ---------- */
const TILT = .62, SQUASH = cos(TILT);   // camera leans back this far from straight down
class Stage {
  constructor(canvas, keep = false) {     // keep: leave the last picture standing, for pages that redraw one box at a time
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: keep });
    r.outputEncoding = THREE.sRGBEncoding; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = .82;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.autoClear = false; r.setClearColor(0, 0);
    this.scene = new THREE.Scene(); this.scene.environment = this.studio();
    this.sun = new THREE.DirectionalLight('#fff4e2', 1.7); this.sun.castShadow = true; this.sun.shadow.mapSize.set(1024, 1024); this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = 1.2; this.sun.shadow.radius = 3;
    Object.assign(this.sun.shadow.camera, { left: -330, right: 330, top: 330, bottom: -330, near: 100, far: 1100 });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-PI / 2), new THREE.ShadowMaterial({ opacity: .34 })); this.floor.receiveShadow = true;
    this.scene.add(this.sun, this.sun.target, this.floor);
    this.cam = new THREE.OrthographicCamera(0, 1, 0, -1, -4000, 6000); this.cam.rotation.x = -(PI / 2 - TILT);
  }
  studio() {   // softboxes that give glossy skin something to reflect
    const s = new THREE.Scene(), box = (c, i, sx, sy, sz, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) })); m.position.set(x, y, z); s.add(m); };
    s.background = new THREE.Color('#4a4d58'); box('#fff', 9, 5, .1, 3, -3, 6, -2); box('#ffe6c4', 5, .1, 4, 5, -7, 2, 2); box('#bcd4ff', 6, 6, 1.6, .1, 2, 4, 7); box('#fff', 5, .1, 2, 6, 7, 4, -1); box('#8d8478', 1, 20, .1, 20, 0, -5, 0);
    const g = new THREE.PMREMGenerator(this.renderer), t = g.fromScene(s, .03).texture; g.dispose(); return t;
  }
  begin(dpr) {
    const c = this.renderer.domElement, w = c.clientWidth, h = c.clientHeight;
    if (this.w !== w || this.h !== h || this.dpr !== dpr) { this.w = w; this.h = h; this.dpr = dpr; this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false); }
    this.renderer.setScissorTest(false); this.renderer.clear();
  }
  wipe(x, y, w, h) { const r = this.renderer; r.setScissorTest(true); r.setScissor(x, this.h - y - h, w, h); r.clear(); }
  /* Draw one pet inside a box on the page. unit = page pixels per creature pixel. (left, top): where the box starts on the ground, in page pixels. */
  draw(pet, x, y, w, h, unit, left = 0, top = 0) {
    const r = this.renderer, cx = pet.spine[floor(pet.spine.length * .4)];
    this.floor.position.set(cx.x, 0, cx.z); this.sun.target.position.set(cx.x, 0, cx.z); this.sun.position.set(cx.x - 210, 520, cx.z - 170);
    this.cam.left = left / unit; this.cam.right = (left + w) / unit; this.cam.top = -top / unit; this.cam.bottom = -(top + h) / unit; this.cam.updateProjectionMatrix();
    pet.pose(); this.scene.add(pet.group);
    r.setScissorTest(true); r.setViewport(x, this.h - y - h, w, h); r.setScissor(x, this.h - y - h, w, h);
    r.clearDepth(); r.render(this.scene, this.cam); this.scene.remove(pet.group);
  }
}
/* The part of a w x h page that a pet and its shadow can touch: its joints, feet and arms plus room for wings. */
function reach(pet, w, h, unit) {
  let l = 1e9, t = 1e9, r = -1e9, b = -1e9; const see = (x, z) => { x *= unit; z *= unit * SQUASH; l = min(l, x); r = max(r, x); t = min(t, z); b = max(b, z); };
  for (const j of pet.spine) see(j.x, j.z); for (const g of pet.legs) see(...g.foot); for (const a of pet.arms) for (const q of a.pts) see(...q);
  const room = (260 + 110 * (pet.air || 0)) * unit; l = max(0, floor(l - room)); t = max(0, floor(t - room)); r = min(w, floor(r + room)); b = min(h, floor(b + room));
  return r > l && b > t ? [l, t, r - l, b - t] : null;
}
/* Where a page point sits on the ground. */
const ground = (x, y, unit) => [x / unit, y / unit / SQUASH];
const ORDER = ['Night dragon', 'Tar fiend', 'Web runner', 'Coral snake', 'Gecko', 'Crocodile', 'Tarantula', 'Centipede', 'Sea turtle', 'Butterfly', 'Koi fish', 'Octopus', 'Bee'];
KINDS.forEach(k => { k.schemes ||= Colors.list(k.name); });
KINDS.sort((a, b) => ORDER.indexOf(a.name) - ORDER.indexOf(b.name));
/* Free the graphics memory of a removed pet, and of custom colours that nobody wears any more. */
const discard = pet => pet.group.traverse(o => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); });
function tidy(kind, worn) {
  for (const [scheme, kit] of kind.kits || []) if (scheme.own && !worn.includes(scheme)) {
    for (const part of Object.values(kit).flat()) { if (part?.isMaterial) Object.values(part).forEach(v => v?.isTexture && v.dispose()); part?.dispose?.(); }
    kind.kits.delete(scheme);
  }
}
return { KINDS, Pet, Stage, ground, reach, discard, tidy };
})();
