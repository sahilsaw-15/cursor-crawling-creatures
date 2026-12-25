/* Basic creatures: flat drawings that chase a point. Same names and same methods as creatures.js. */
const Basic = (() => {
const { sin, cos, hypot, atan2, max, min, sqrt, abs, PI } = Math;
const wrap = a => atan2(sin(a), cos(a)), clamp = (v, m) => max(-m, min(m, v));
let g, memo;   // memo: colours already changed for the creature being drawn (see colors.js)
const tint = c => { if (!memo) return c; let v = memo.known.get(c); if (!v) memo.known.set(c, v = Colors.shade(c, memo.tone)); return v; };
const line = (w, color, ...pts) => { g.strokeStyle = tint(color); g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); pts.forEach(p => g.lineTo(...p)); g.stroke(); };
const dot = (p, r, color) => { g.fillStyle = tint(color); g.beginPath(); g.arc(...p, r, 0, 7); g.fill(); };
const poly = (color, ...pts) => { g.fillStyle = tint(color); g.beginPath(); pts.forEach(p => g.lineTo(...p)); g.fill(); };
const blob = (color, ...pts) => {
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  g.fillStyle = tint(color); g.beginPath(); g.moveTo(...mid(pts.at(-1), pts[0]));
  pts.forEach((p, i) => g.quadraticCurveTo(...p, ...mid(p, pts[(i + 1) % pts.length]))); g.fill();
};

class Pet {
  constructor(kind, x, y, scheme) {
    this.scheme = scheme;
    Object.assign(this, { gap: 15, bend: .32, top: 620, turn: 6, sway: () => 0, legs: [], arms: [] }, kind);
    this.kind = kind;
    this.spine = this.w.map((_, i) => ({ x: x - i * this.gap, y, a: 0 }));
    this.heading = this.speed = this.walk = 0; this.clock = Math.random() * 9; this.mouse = [x + 99, y];
    this.legs = this.legs.map(l => ({ bone: 27, thick: 11, step: 24, ...l, t: 1 }));
    this.legs.forEach(l => l.foot = this.home(l));
    this.arms = this.arms.map(a => ({ ...a, pts: Array.from({ length: a.n }, (_, i) => [x + cos(a.a) * i * 11, y + sin(a.a) * i * 11]) }));
  }
  /* A point beside spine joint i: `side` to its right, `ahead` in front. */
  at(i, side = 0, ahead = 0) {
    const j = this.spine[i], c = cos(j.a), s = sin(j.a), o = side + this.sway(i, this);
    return [j.x + c * ahead - s * o, j.y + s * ahead + c * o];
  }
  home(l, lead = 0) { return this.at(l.at, l.side * l.out, l.reach + lead); }
  update(dt, mx, my) {
    const head = this.spine[0], dx = mx - head.x, dy = my - head.y, dist = hypot(dx, dy), off = wrap(atan2(dy, dx) - this.heading);
    let want = min(this.top * 5, max(0, dist - 28) * 9) * max(.15, cos(off));   // far away it sprints, close by it slows down if (want < 4) want = 0;
    this.speed += (want - this.speed) * min(1, dt * 16);
    if (want) this.heading += clamp(off, dt * this.turn * (dist > 90 ? 2.4 : 1.4));
    this.clock += dt; this.walk += min(this.speed, 900) * dt; this.mouse = [mx, my];
    head.x += cos(this.heading) * this.speed * dt; head.y += sin(this.heading) * this.speed * dt; head.a = this.heading;
    for (let i = 1; i < this.spine.length; i++) {
      const p = this.spine[i - 1], j = this.spine[i];
      j.a = p.a + clamp(wrap(atan2(p.y - j.y, p.x - j.x) - p.a), this.bend);
      j.x = p.x - cos(j.a) * this.gap; j.y = p.y - sin(j.a) * this.gap;
    }
    if (this.flies) Flight.tick(this, dt);
    for (const l of this.legs) {
      if (this.air > .3) { l.foot = this.home(l); l.t = 1; continue; }
      if (l.t < 1) { l.t = min(1, l.t + dt / .11 * (1 + this.speed / 700)); l.foot = l.from.map((v, k) => v + (l.to[k] - v) * l.t); continue; }
      const h = this.home(l), stretch = hypot(h[0] - l.foot[0], h[1] - l.foot[1]);
      if (stretch > l.step * 1.9 || (stretch > l.step && this.legs.every(o => o.pair === l.pair || o.t === 1))) { l.from = l.foot; l.to = this.home(l, min(30, this.speed * .08)); l.t = 0; }
    }
    for (const arm of this.arms) {
      const dir = this.spine[arm.at].a + arm.a;
      arm.pts[0] = this.at(arm.at, sin(arm.a) * arm.start, cos(arm.a) * arm.start);
      for (let i = 1; i < arm.n; i++) {
        const p = arm.pts[i - 1], q = arm.pts[i], drift = dir + sin(this.clock * 3 - i * .7 + arm.a * 5) * .9;
        const x = q[0] + cos(drift) * 90 * dt - p[0], y = q[1] + sin(drift) * 90 * dt - p[1], d = hypot(x, y) || 1;
        arm.pts[i] = [p[0] + x / d * 11, p[1] + y / d * 11];
      }
    }
  }
  /* Hip, knee and foot. Two equal bones; `knee` says which way the joint points. */
  joints(l) {
    const [x, y] = this.at(l.at, l.side * this.w[l.at] * .6); let dx = l.foot[0] - x, dy = l.foot[1] - y;
    const d = hypot(dx, dy) || 1, r = min(d, l.bone * 2 - .5); dx *= r / d; dy *= r / d;
    const lift = sqrt(l.bone ** 2 - r * r / 4) * l.side * l.knee;
    return [[x, y], [x + dx / 2 - dy / r * lift, y + dy / 2 + dx / r * lift], [x + dx, y + dy]];
  }
  feet(color, toes = 0, long = 14, claw = color) {
    for (const l of this.legs) {
      const p = this.joints(l), f = p[2], out = this.spine[l.at].a + l.side * (l.knee > 0 ? .7 : 1.5); line(l.thick, color, ...p);
      for (let n = 0; n < toes; n++) { const a = out + (n - (toes - 1) / 2) * .55, tip = [f[0] + cos(a) * long, f[1] + sin(a) * long]; line(4, claw, f, tip); if (toes > 4) dot(tip, 3.6, claw); }
    }
  }
  tube(color, size = 1, from = 0, to = this.w.length - 1) {
    for (let i = from; i < to; i++) {
      const c = typeof color === 'function' ? color(i) : color, a = this.at(i), b = this.at(i + 1), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      line(2 * this.w[i] * size, c, a, m); line((this.w[i] + this.w[i + 1]) * size, c, m, b);
    }
  }
  tentacles(color, thick) { for (const arm of this.arms) arm.pts.slice(1).forEach((p, i) => line(max(1.5, thick * (1 - i / arm.n)), color, arm.pts[i], p)); }
  eyes(i, side, r, white, black = '#1a1024', ahead = 0) {
    const kept = memo; memo = null;   // eyes keep their own colours
    for (const s of [-1, 1]) { const e = this.at(i, side * s, ahead), a = atan2(this.mouse[1] - e[1], this.mouse[0] - e[0]); dot(e, r, white); dot([e[0] + cos(a) * r * .36, e[1] + sin(a) * r * .36], r * .56, black); }
    memo = kept;
  }
}

const both = f => { f(-1); f(1); };
const four = (front, back, o, f, b) => [
  { at: front, side: -1, reach: 18, pair: 0, knee: 1, ...o, ...f }, { at: front, side: 1, reach: 18, pair: 1, knee: 1, ...o, ...f },
  { at: back, side: -1, reach: -14, pair: 1, knee: -1, ...o, ...b }, { at: back, side: 1, reach: -14, pair: 0, knee: -1, ...o, ...b }].map(l => ({ out: 42, ...l }));
const taper = (n, from, to) => Array.from({ length: n }, (_, i) => from + (to - from) * i / (n - 1));

/* Dragon wings, half folded on the ground and flapping in the air. j = joint at the shoulder. */
function wings(c, j, skin, bone) {
  const air = c.air || 0, f = (.5 + .04 * sin(c.clock * 2)) * (1 - air) + (.95 + .25 * sin(c.flap || 0)) * air, back = -34 * (1 - air);
  both(s => {
    const root = c.at(j, s * 10), wrist = c.at(j - 1, s * 66 * f, 12 + back * .4), tips = [c.at(j, s * 140 * f, -6 + back), c.at(j + 3, s * 104 * f, back * .6), c.at(j + 5, s * 12)];
    poly(skin, root, wrist, tips[0], c.at(j + 2, s * 92 * f, back * .7), tips[1], c.at(j + 3, s * 52 * f), tips[2]);
    line(6, bone, root, wrist, tips[0]); line(4, bone, wrist, tips[1]);
  });
}
const KINDS = {
  'Night dragon': { gap: 13, bend: .34, top: 760, turn: 6.5, flies: true, legs: four(5, 10, { thick: 11, out: 36 }), w: [12, 18, 21, 17, 15, 19, 23, 24, 22, 19, 16, 14, 12, 10, 8, 7, 6, 5, 4],
    draw(c) {
      const air = c.air || 0;
      if (air > .02) { g.save(); g.globalAlpha = .22 * air; g.translate(34 * air, 46 * air); wings(c, 6, '#000', '#000'); line(30, '#000', ...c.w.map((_, i) => c.at(i))); g.restore(); g.translate(0, -52 * air); }
      if (air < .5) c.feet('#2a2470', 3, 12, '#f1e7d2'); wings(c, 6, '#5b4cc4', '#1f1a58');
      poly('#7feaff', c.at(18, 0, 6), c.at(18, 11, -10), c.at(18, 0, -34), c.at(18, -11, -10));
      c.tube('#2a2470'); for (let i = 4; i < 17; i++) { const r = c.w[i] * .36; poly('#7feaff', c.at(i, r, 5), c.at(i, 0, -9), c.at(i, -r, 5)); }
      both(s => line(6, '#f1e7d2', c.at(2, s * 9, -2), c.at(3, s * 15, -6), c.at(5, s * 14, -4)));
      c.eyes(1, 12, 7.5, '#ffe27a');
      if (c.fire > 0) memo = null; if (c.fire > 0) for (let i = 0; i < 9; i++) { const t = c.fire * 1.6 - i * .07; if (t > 0 && t < 1) dot(c.at(0, sin(i * 4.1) * 16 * t, 14 + t * 100), 13 * sin(PI * t ** .7), ['#ff6a12', '#ffb020', '#fff0a0'][i % 3]); }
    } },
  'Tar fiend': { gap: 14, bend: .24, top: 760, w: [22, 25, 30, 36, 33, 27, 23, 21, 20, 18, 12, 7, 3],
    legs: four(3, 8, { step: 30 }, { out: 68, reach: 42, bone: 46, thick: 24 }, { out: 48, bone: 36, thick: 19 }),
    arms: [-2.7, -2.2, -1.7, 1.7, 2.2, 2.7].map((a, i) => ({ a, at: 3 + i % 3, start: 20, n: 10 })),
    draw(c) {
      c.tentacles('#17131b', 13); c.feet('#17131b', 4, 24, '#17131b'); for (const l of c.legs) dot(c.joints(l)[2], 11, '#17131b');
      c.tube('#17131b'); c.tube('#2b2431', .55);
      for (let i = 3; i < 11; i++) poly('#000', c.at(i, 6, 5), c.at(i, 0, -14), c.at(i, -6, 5));
      const near = max(0, 1 - hypot(c.mouse[0] - c.spine[0].x, c.mouse[1] - c.spine[0].y) / 260), o = 8 + 10 * near;
      blob('#6d0718', c.at(0, 22, 0), c.at(0, 20, 18 + o), c.at(0, 0, 26 + o), c.at(0, -20, 18 + o), c.at(0, -22, 0));
      const w = sin(c.clock * 7) * 10; line(9, '#9a3fe0', c.at(0, 0, 14), c.at(0, w * .4, 32 + o), c.at(0, w, 50 + o)); both(s => line(4, '#9a3fe0', c.at(0, w, 50 + o), c.at(0, w + s * 7, 60 + o)));
      dot(c.at(0, 0, 0), 26, '#17131b');
      for (let i = -3; i <= 3; i++) { const a = i * .33, p = (r, d) => c.at(0, sin(a + d) * r, cos(a + d) * r); poly('#efe2b8', p(24, -.13), p(i % 2 ? 40 : 34, 0), p(24, .13)); }
      both(s => { line(7, '#000', c.at(0, s * 14, -12), c.at(1, s * 32, -8), c.at(2, s * 30, -14)); poly('#ff7a10', c.at(0, s * 4, 15), c.at(0, s * 20, 2), c.at(0, s * 10, 4)); poly('#ffd34a', c.at(0, s * 5, 3), c.at(0, s * 16, -8), c.at(0, s * 7, -5)); });
    } },
  'Web runner': { gap: 13, bend: .26, top: 760, turn: 7, w: [16, 17, 20, 16, 12, 13, 13, 9],
    legs: four(2, 6, { step: 28 }, { out: 40, reach: 34, bone: 33, thick: 15 }, { out: 40, reach: -22, bone: 36, thick: 16 }), arms: [-.13, .13].map(a => ({ a: PI + a, at: 1, start: 8, n: 8 })),
    draw(c) {
      const { suit, dark, trim, glove, scarf, visor } = c.scheme;
      const hand = c.legs[1].foot; if (hypot(c.mouse[0] - hand[0], c.mouse[1] - hand[1]) > 90) line(2.5, '#fff', hand, c.mouse);
      c.feet(suit); for (const l of c.legs) { const p = c.joints(l), m = [(p[1][0] + p[2][0]) / 2, (p[1][1] + p[2][1]) / 2]; line(16, glove, m, p[2]); }
      c.tube(suit, 1, 1); for (const i of [2, 3, 4]) line(4.5, trim, c.at(i, -10, -6), c.at(i, 0, 3), c.at(i, 10, -6));
      for (const arm of c.arms) line(10, scarf, ...arm.pts); 
      dot(c.at(0, 0, 4), 18, suit); blob(dark, c.at(0, 14, 4), c.at(0, 14, 18), c.at(0, 0, 24), c.at(0, -14, 18), c.at(0, -14, 4), c.at(0, 0, 9)); poly(visor, c.at(0, 13, 7), c.at(0, 8, 18), c.at(0, 0, 15), c.at(0, -8, 18), c.at(0, -13, 7), c.at(0, 0, 11));
    } },
  'Coral snake': { gap: 13, bend: .3, w: [9, 14, 16, 12, ...taper(16, 12, 14), ...taper(14, 13, 1)], sway: (i, c) => min(1, i / 6) * 13 * sin(i * .5 - c.walk * .045),
    draw(c) {
      if (c.clock % 1.4 < .5) { const m = c.at(0, 0, 24); line(3, '#7a1030', c.at(0), m); both(s => line(3, '#7a1030', m, c.at(0, s * 6, 33))); }
      c.tube(i => i < 4 ? '#d8263c' : ['#d8263c', '#d8263c', '#241a2b', '#fff1cf', '#241a2b'][i % 5]); c.eyes(1, 10, 5.5, '#ffe27a');
    } },
  'Gecko': { legs: four(5, 11), w: [9, 15, 20, 19, 13, 14, 19, 22, 23, 22, 20, 16, 12, 11, 11, 10, 9, 8, 7, 5.5, 4, 2.5, 1],
    draw(c) { c.feet('#285f9b', 5); c.tube('#2f6fb3'); c.tube('#4b8fd0', .62); for (let i = 4; i < 21; i++) dot(c.at(i, (i % 2 ? 1 : -1) * c.w[i] * .42), max(1.2, c.w[i] * .2), '#ff7a2f'); c.eyes(2, 16, 8.5, '#ffd23f'); } },
  'Crocodile': { gap: 14, bend: .2, top: 600, legs: four(8, 15, { out: 50, thick: 14, bone: 29 }), w: [11, 13, 12, 13, 16, 21, 22, 22, 28, 32, 34, 34, 32, 29, 25, 21, 18, 16, 14, 13, 11.5, 10, 8.5, 7, 5, 3.5, 2],
    draw(c) {
      c.feet('#4a5b26', 4, 15, '#2a3014'); for (let i = 0; i < 5; i++) for (const a of [0, 7]) both(s => dot(c.at(i, s * c.w[i], a), 3, '#fff6dc'));
      c.tube('#4f6129'); c.tube('#6d8239', .7);
      for (let i = 7; i < 26; i++) for (const f of i < 18 ? [-.6, -.2, .2, .6] : [-.35, .35]) { const o = f * c.w[i], q = max(2, c.w[i] * .13); poly('#34421a', c.at(i, o + q, 5), c.at(i, o, -7), c.at(i, o - q, 5)); }
      both(s => dot(c.at(0, s * 5, 2), 2, '#1c2408')); c.eyes(5, 12, 7, '#f2d93a');
    } },
  'Tarantula': { gap: 17, bend: .25, turn: 7, w: [11, 17, 14, 27, 20],
    legs: [[62, 46], [26, 72], [-18, 74], [-58, 52]].flatMap(([reach, out], n) => [-1, 1].map(side => ({ at: 1, side, reach, out, pair: (n + (side > 0)) % 2, knee: n < 2 ? -1 : 1, bone: 46, thick: 9, step: 26 }))),
    draw(c) { c.feet('#3a2219'); for (const l of c.legs) { const p = c.joints(l); line(10, '#ff7a22', p[1], [(p[1][0] * 2 + p[2][0]) / 3, (p[1][1] * 2 + p[2][1]) / 3]); } c.tube('#3a2219'); dot(c.at(3, 0, -4), 17, '#5a3626'); c.eyes(0, 7, 6, '#fff', '#1a1024', 3); both(s => dot(c.at(1, s * 11, 4), 3, '#fff')); } },
  'Centipede': { gap: 13, bend: .3, w: [13, 14, ...taper(17, 13, 12), 11, 10, 8, 6], sway: (i, c) => min(1, i / 6) * 5 * sin(i * .45 - c.walk * .03),
    draw(c) {
      for (let i = 1; i < 22; i++) both(s => { const k = sin(c.walk * .11 + i * .8 + (s > 0 ? PI : 0)) * 9; line(4.5, '#f0642a', c.at(i, s * 8), c.at(i, s * 23, k * .4 + 3), c.at(i, s * 33, k - 5)); });
      both(s => { line(4, '#f0642a', c.at(0, s * 6), c.at(0, s * 20, 26), c.at(0, s * 34, 30 + 5 * sin(c.clock * 5 + s))); line(4, '#f0642a', c.at(22, s * 3), c.at(22, s * 12, -26)); });
      for (let i = 22; i >= 0; i--) { dot(c.at(i), c.w[i], '#5c1f3a'); dot(c.at(i, 0, 2), c.w[i] * .55, '#8f3358'); } c.eyes(0, 7, 5, '#fff', '#1a1024', 4);
    } },
  'Sea turtle': { gap: 14, bend: .1, top: 460, turn: 3.6, w: [12, 14, 10, 12, 14, 14, 14, 9, 4],
    draw(c) {
      const t = c.clock * 3.4, f = sin(t) * 12;
      both(s => { blob('#4f8f4a', c.at(3, s * 22, 14), c.at(3, s * 60, 30 + f), c.at(4, s * 104, -20 + f * 1.6), c.at(4, s * 64, -4 + f), c.at(4, s * 24, -8)); blob('#4f8f4a', c.at(8, s * 10, 14), c.at(8, s * 36, -2 - f * .4), c.at(8, s * 36, -22 - f * .4), c.at(8, s * 12, -4)); });
      c.tube('#66ad5c', 1, 0, 4);
      const shell = (k, color) => blob(color, ...Array.from({ length: 16 }, (_, n) => { const a = n * PI / 8; return c.at(5, sin(a) * 50 * k * (1 + .12 * cos(a)), -4 + cos(a) * 64 * k); }));
      shell(1.04, '#f0dfa6'); shell(.95, '#7a3f14');
      const hex = (x, y, a, b) => poly('#c97a2a', ...Array.from({ length: 6 }, (_, n) => c.at(5, y + sin(n * PI / 3) * b, x + cos(n * PI / 3) * a)));
      for (const x of [34, 10, -14, -38]) hex(x - 4, 0, 12, 11); both(s => { for (const x of [24, 0, -24]) hex(x - 4, s * 25, 12, 11); });
      c.eyes(0, 9, 5, '#fff');
    } },
  'Butterfly': { gap: 10, bend: .2, top: 540, turn: 7, w: [7, 8, 8, 6, 5.5, 5, 4, 2.5], sway: (i, c) => 9 * sin(c.clock * 2.6),
    draw(c) {
      const f = .4 + .6 * abs(cos(c.clock * 4));
      const wing = (s, k, color) => {
        blob(color, c.at(4, s * 3, 4), c.at(4, s * 56 * f * k, 8), c.at(5, s * 88 * f * k, -14 * k), c.at(6, s * 70 * f * k, -34 * k), c.at(7, s * 62 * f * k, -66 * k), c.at(7, s * 44 * f * k, -34 * k), c.at(6, s * 14 * f, -22 * k), c.at(5, s * 3));
        blob(color, c.at(2, s * 3, 4), c.at(1, s * 46 * f * k, 36 * k), c.at(1, s * 122 * f * k, 52 * k), c.at(2, s * 112 * f * k, 8), c.at(4, s * 88 * f * k, -4), c.at(4, s * 30 * f * k, -4), c.at(3, s * 3));
      };
      both(s => { wing(s, 1, '#0b1030'); wing(s, .84, '#1c86f2'); wing(s, .5, '#5cc8ff'); dot(c.at(1, s * 94 * f, 34), 4.5, '#fff'); dot(c.at(1, s * 95 * f, 18), 3.5, '#fff'); dot(c.at(6, s * 56 * f, -26), 6, '#ff5a1c'); });
      both(s => { line(2.5, '#0b1030', c.at(0, s * 3, 4), c.at(0, s * 18, 34)); dot(c.at(0, s * 18, 34), 3.5, '#0b1030'); }); c.tube('#0b1030'); c.eyes(0, 5, 4, '#fff');
    } },
  'Koi fish': { gap: 14, bend: .22, turn: 4.5, w: [11, 17, 22, 25, 26, 25, 23, 19, 15, 11, 8, 6], sway: (i, c) => (i / 11) ** 1.6 * 17 * sin(c.clock * 7 - i * .45),
    draw(c) {
      const f = sin(c.clock * 5) * 8;
      both(s => { blob('#ffd9c2', c.at(3, s * 18, 8), c.at(3, s * 60, 6 + f), c.at(5, s * 62, -8 + f), c.at(5, s * 16)); blob('#ffd9c2', c.at(7, s * 12, 4), c.at(8, s * 38, 2 - f / 2), c.at(9, s * 34, -8), c.at(9, s * 6)); blob('#ffd9c2', c.at(10), c.at(11, s * 20, -14), c.at(11, s * 34, -58), c.at(11, s * 10, -34), c.at(11, 0, -10)); });
      c.tube('#fffaf2'); blob('#ff5a26', c.at(1, 14), c.at(1, -15), c.at(3, -17), c.at(4, -4), c.at(3, 16)); blob('#ff5a26', c.at(5, 20), c.at(5, -6), c.at(7, -16), c.at(8, 2), c.at(7, 16));
      dot(c.at(9, -2), 6, '#ff5a26'); dot(c.at(5, -13), 5, '#2b2233'); dot(c.at(3, 19), 4, '#2b2233'); both(s => line(3, '#ff5a26', c.at(0, s * 7, 5), c.at(0, s * 17, 12))); c.eyes(1, 14, 5, '#fff');
    } },
  'Octopus': { gap: 13, bend: .2, w: [31, 33, 26], arms: taper(8, -1.45, 1.45).map(a => ({ a: PI + a, at: 0, start: 24, n: 10 })),
    draw(c) {
      c.tentacles('#c93a78', 17); for (const arm of c.arms) arm.pts.slice(2, 8).forEach((p, i) => dot(p, 3.6 - i * .4, '#ffc2d9'));
      c.tube('#ee5a96'); dot(c.at(1, -10), 5, '#ff9cc2'); dot(c.at(2, 6), 7, '#ff9cc2'); dot(c.at(2, -10, -6), 4, '#ff9cc2'); c.eyes(0, 15, 10, '#fff', '#1a1024', 12);
    } },
  'Bee': { gap: 13, bend: .2, top: 560, turn: 8, w: [15, 18, 21, 23, 22, 17, 9], sway: (i, c) => 7 * sin(c.clock * 4),
    draw(c) {
      const f = sin(c.clock * 45) * 14; both(s => { line(26, '#e6f6ff', c.at(2, s * 14), c.at(3, s * 58, f)); line(18, '#c8e8fb', c.at(3, s * 14), c.at(5, s * 44, f * .7)); });
      poly('#2a1c12', c.at(6, 5), c.at(6, 0, -22), c.at(6, -5)); c.tube(i => i < 1 ? '#2a1c12' : i % 2 ? '#ffc61a' : '#2a1c12');
      both(s => { line(3, '#2a1c12', c.at(0, s * 6, 8), c.at(0, s * 13, 28)); dot(c.at(0, s * 13, 28), 4, '#2a1c12'); }); c.eyes(0, 10, 7, '#fff', '#1a1024', 3);
    } },
};

/* Draws every basic creature on one see-through canvas. */
class Stage {
  constructor(canvas) { this.cv = canvas; this.g = canvas.getContext('2d'); }
  begin(dpr) {
    const w = this.cv.clientWidth, h = this.cv.clientHeight; this.dpr = dpr;
    if (this.w !== w || this.h !== h || this.last !== dpr) { this.w = w; this.h = h; this.last = dpr; this.cv.width = w * dpr; this.cv.height = h * dpr; }
    this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.clearRect(0, 0, this.cv.width, this.cv.height);
  }
  wipe(x, y, w, h) { this.g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this.g.clearRect(x, y, w, h); }
  draw(pet, x, y, w, h, unit) {
    g = this.g; g.save(); g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.translate(x, y); g.scale(unit, unit);
    const s = pet.scheme; memo = s?.tone ? { tone: s.tone, known: s.known ||= new Map() } : null; pet.kind.draw(pet); memo = null; g.restore();
  }
}
return { KINDS, Pet, Stage, ground: (x, y, unit) => [x / unit, y / unit] };
})();
