/* Makes creatures that run together behave differently: each has its own pace, reaction time and path around the mouse. */
const Crowd = (() => {
const rnd = (a, b) => a + Math.random() * (b - a);
function join(pet) {
  pet.walk = rnd(0, 400);
  pet.way = { pace: rnd(.85, 1.2), lag: rnd(6, 14), angle: rnd(0, 7), spin: rnd(.12, .5) * (Math.random() < .5 ? -1 : 1), wave: rnd(.5, 1.3), phase: rnd(0, 7), next: rnd(2, 7), rest: 0, go: 1, time: 0 };
  pet.turn *= rnd(.75, 1.25); pet.top *= rnd(.8, 1.15);
  return pet;
}
/* list: [{ pet, ground }], mouse in page pixels, unit = page pixels per creature pixel. */
function move(list, mouse, dt, unit) {
  const at = list.map(({ pet, ground }) => { const [, k] = ground(0, 1, unit), h = pet.spine[0]; return [h.x * unit, (h.z ?? h.y) / k]; });
  list.forEach(({ pet, ground }, i) => {
    const w = pet.way, alone = list.length === 1, spread = alone ? 0 : (45 + 62 * Math.sqrt(i));
    w.time += dt; w.seen ||= at[i].slice();
    if (!alone && (w.next -= dt) < 0) { w.rest = rnd(.3, 1.1); w.next = rnd(3, 9); if (Math.random() < .4) w.spin *= -1; }   // now and then it slows down a little or turns the other way
    w.rest -= dt; w.go += ((w.rest > 0 ? .7 : 1) - w.go) * Math.min(1, dt * 4);
    const follow = alone ? 1 : 1 - Math.exp(-w.lag * dt); w.seen[0] += (mouse.x - w.seen[0]) * follow; w.seen[1] += (mouse.y - w.seen[1]) * follow;
    const a = w.angle + w.spin * w.time, r = spread * (1 + .35 * Math.sin(w.time * w.wave + w.phase));
    let x = w.seen[0] + Math.cos(a) * r, y = w.seen[1] + Math.sin(a) * r * .8;
    at.forEach((o, n) => { if (n === i) return; const dx = at[i][0] - o[0], dy = at[i][1] - o[1], d = Math.hypot(dx, dy) || 1, push = Math.max(0, 110 - d) * .7; x += dx / d * push; y += dy / d * push; });   // keep some distance
    pet.update(dt * w.pace * w.go, ...ground(x, y, unit));
  });
}
/* Puts a new pet exactly where the old one was, for a change of colours. */
function swap(old, pet) {
  for (const k of ['spine', 'legs', 'arms']) pet[k].forEach((part, i) => Object.assign(part, old[k][i]));
  for (const k of ['heading', 'speed', 'walk', 'clock', 'mouse', 'turn', 'top', 'way', 'air', 'fuel', 'flap', 'fire']) pet[k] = old[k];
  return pet;
}
return { join, move, swap };
})();

/* Creatures that can fly: scrolling the mouse wheel lifts them off, a click makes them breathe fire. */
const Flight = {
  scroll(pet) { if (pet.flies) pet.fuel = Math.min(4, Math.max(1.8, (pet.fuel || 0) + .45)); },
  click(pet) { if (pet.flies && !(pet.fire > 0)) pet.fire = .001; },
  tick(pet, dt) {
    pet.fuel = Math.max(0, (pet.fuel || 0) - dt); const up = pet.fuel > 0 ? 1 : 0, air = pet.air || 0;
    pet.air = up ? Math.min(1, air + dt * 2.2) : Math.max(0, air - dt * 1.1);
    pet.flap = (pet.flap || 0) + dt * (7 + 7 * Math.min(1, pet.fuel / 2));
    if (pet.fire > 0) { pet.fire += dt; if (pet.fire > 1) pet.fire = 0; }
  },
};
