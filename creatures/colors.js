/* Ten ready colour schemes for every creature, plus your own and random ones. A scheme's tone(r, g, b) turns one colour (0-255) into its new version. */
const Colors = (() => {
const { min, max, abs, round } = Math;
function toHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255; const hi = max(r, g, b), lo = min(r, g, b), l = (hi + lo) / 2, d = hi - lo; if (!d) return [0, 0, l];
  return [60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4), d / (1 - abs(2 * l - 1)), l];
}
function toRgb(h, s, l) { const a = s * min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return round(255 * (l - a * max(-1, min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; }

// Main colour of each creature (as a hue) and the two colours shown on its button.
const BASE = {
  'Night dragon': [245, '#2a2470', '#7feaff'], 'Tar fiend': [null, '#08070a', '#ff7a10'],
  'Coral snake': [352, '#c91f33', '#ffe9b0'], 'Gecko': [210, '#3f86cc', '#ff7422'], 'Crocodile': [75, '#5b6630', '#e4d6a0'], 'Tarantula': [20, '#3a2219', '#ff6a1c'],
  'Centipede': [345, '#5a1424', '#ff8a1e'], 'Sea turtle': [28, '#b4631c', '#5f8042'], 'Butterfly': [212, '#0f7ff0', '#05060f'], 'Koi fish': [16, '#f2410f', '#fffaf0'],
  'Octopus': [340, '#d93a6e', '#ffd0d0'], 'Bee': [44, '#ffb80f', '#1c100a'],
};
const HUES = [['Blue', 215], ['Red', 0], ['Green', 120], ['Purple', 275], ['Gold', 46], ['Teal', 175], ['Pink', 325], ['Orange', 28]];
const gap = (a, b) => abs((a - b + 540) % 360 - 180);

function list(name) {
  const [base, main, accent] = BASE[name], black = base === null, out = [{ name: black ? 'Black' : 'Original' }];
  for (const [label, hue] of HUES) {
    if (!black && gap(hue, base) < 16) continue;   // too close to the original
    const lift = hue > 20 && hue < 60 ? 1.25 : 1.08;
    out.push({ name: label, tone: (r, g, b) => {
      const [h, s, l] = toHsl(r, g, b);
      if (black) return s < .35 && l < .2 && l > 0 ? toRgb(hue, .85, .15 + l * 1.4) : [r, g, b];          // only the black skin changes, not teeth or eyes
      return toRgb((h + hue - base + 720) % 360, s, min(1, l * (l < .5 ? lift : 1)));
    } });
  }
  out.push({ name: 'White', tone: (r, g, b) => { const [h, s, l] = toHsl(r, g, b); if (black) return s < .35 && l < .2 && l > 0 ? toRgb(220, .12, .78 + l) : [r, g, b]; return toRgb(h, s * .22, (.62 + .38 * l) * min(1, l / .1)); } });
  if (!black) out.push({ name: 'Black', tone: (r, g, b) => { const [h, s, l] = toHsl(r, g, b); return toRgb(h, s * .55, l * .3); } });
  return out.slice(0, 10).map(s => ({ ...s, swatch: [main, accent].map(c => shade(c, s.tone)) }));
}
/* Change one '#rrggbb' or '#rgb' colour. */
function shade(hex, tone) {
  if (!tone || hex[0] !== '#') return hex;
  const n = hex.length === 4 ? [...hex.slice(1)].map(c => parseInt(c + c, 16)) : [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  return '#' + tone(...n).map(v => v.toString(16).padStart(2, '0')).join('');
}
/* Change a whole painted canvas. Similar colours share one answer, which keeps it fast. */
function repaint(c, w, h, tone) {
  const img = c.getImageData(0, 0, w, h), d = img.data, known = new Int32Array(1 << 18).fill(-1);
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue; const key = (d[i] >> 2) << 12 | (d[i + 1] >> 2) << 6 | d[i + 2] >> 2;
    let v = known[key]; if (v < 0) { const q = tone(d[i], d[i + 1], d[i + 2]); v = known[key] = q[0] << 16 | q[1] << 8 | q[2]; }
    d[i] = v >> 16; d[i + 1] = v >> 8 & 255; d[i + 2] = v & 255;
  }
  c.putImageData(img, 0, 0);
}
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), hsl = hex => toHsl(...rgb(hex)), hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');

/* Any two colours: `main` replaces the creature's main colour and `accent` its second one. Light and dark parts stay lighter and darker. */
function own(kind, main, accent) {
  const base = { name: `${main} + ${accent}`, own: true, swatch: [main, accent] };
  if (!BASE[kind]) {   // the web runner is painted from named colours instead
    const [h, s, l] = hsl(main), [ah, as] = hsl(accent), dark = '#171a22';
    return { ...base, suit: main, belly: hex(toRgb(h, s, l * .55)), dark, trim: accent, glove: dark, scarf: accent, visor: hex(toRgb(ah, as, .88)) };
  }
  const [hue, m0, a0] = BASE[kind], M = rgb(m0), A = rgb(a0);
  const fit = (from, to) => { const [h0, s0, l0] = hsl(from), [H, S, L] = hsl(to);
    return (h, s, l) => toRgb((h + H - h0 + 720) % 360, s0 < .25 ? S : min(1, s * S / s0), l < l0 ? l * L / l0 : L + (l - l0) * (1 - L) / (1 - l0)); };
  const toMain = fit(m0, main), toAccent = fit(a0, accent);
  const tone = (r, g, b) => {
    const [h, s, l] = toHsl(r, g, b);
    if (hue === null) return s < .35 && l < .2 && l > 0 ? toMain(h, s, l) : h > 10 && h < 50 && s > .7 && l > .3 ? toAccent(h, s, l) : [r, g, b];   // black skin and orange glow only
    const far = q => Math.hypot(r - q[0], g - q[1], b - q[2]), m = far(M), a = far(A), t = min(1, max(0, (m / (m + a) - .42) / .16));   // 0 = main, 1 = accent
    const p = toMain(h, s, l), q = toAccent(h, s, l); return p.map((v, i) => round(v + (q[i] - v) * t));
  };
  return { ...base, tone };
}
/* A random pair, with a main colour far from the ones in `used`. */
function random(kind, used = []) {
  const taken = used.map(c => hsl(c)[0]), rnd = (a, b) => a + Math.random() * (b - a);
  let hue = 0, best = -1; for (let i = 0; i < 24; i++) { const h = rnd(0, 360), d = min(180, ...taken.map(t => gap(h, t))); if (d > best) { best = d; hue = h; } }
  const dark = BASE[kind] && hsl(BASE[kind][2])[2] < .12;   // black stripes and edges stay dark
  return own(kind, hex(toRgb(hue, rnd(.6, .92), rnd(.36, .58))), hex(toRgb((hue + rnd(60, 300)) % 360, rnd(.6, .95), dark ? rnd(.05, .1) : rnd(.55, .8))));
}
/* The scheme behind a saved name: a ready colour, or '#main + #second'. */
const find = (kind, name) => kind.schemes.find(s => s.name === name) || (/^#[0-9a-f]{6} \+ #[0-9a-f]{6}$/i.test(name) ? own(kind.name, ...name.split(' + ')) : kind.schemes[0]);
return { list, own, random, find, shade, repaint };
})();
