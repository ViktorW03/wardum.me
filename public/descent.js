// The robot's descent: it follows the scroll down the rope, and its lamp lights the chambers.
const root = document.querySelector('.w');
const find = (sel) => root.querySelector(sel);
const spot = find('.spot'), rock = find('.lamp'), far = find('.far');
const beam = find('.beam'), beamTurn = find('.beam .turn'), cone = find('.cone');
const riders = root.querySelectorAll('.rider'), rings = root.querySelectorAll('.rg');
const ropeBody = find('.rope rect[data-r=rope]');
const tether = find('#tetherline'), tieArms = find('#tiearms'), tieWraps = find('#tiewraps'), walls = root.querySelectorAll('.wall');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const phoneWidth = matchMedia('(max-width: 900px)');
const DEG = 180 / Math.PI, TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const parts = {};
root.querySelectorAll('[data-r]').forEach((n) => { (parts[n.dataset.r] ??= []).push(n); });
const set = (name, attr, val) => parts[name].forEach((n) => n.setAttribute(attr, val));

let raf = 0, last = 0, pointer = null, rooms = null, size = '';
let y = null, aimNow = null, spotX = null, facing = 1;
let time = 0, speed = 0, whip = 0, whipSpeed = 0, blink = 2;

// Two bones per limb; the joint is solved so hands and feet stay on the rope.
function limb(name, a, b, l1, l2, bend) {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.min(Math.hypot(dx, dy), l1 + l2 - 1);
  const k = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const t = Math.atan2(dy, dx) + bend * k, jx = a[0] + Math.cos(t) * l1, jy = a[1] + Math.sin(t) * l1;
  const g = parts[name][0], path = 'M' + a + 'L' + jx + ' ' + jy + 'L' + b;
  g.querySelectorAll('path').forEach((e) => e.setAttribute('d', path));
  const joint = g.querySelector('circle');
  joint.setAttribute('cx', jx);
  joint.setAttribute('cy', jy);
}

// Grip for 70% of a cycle, moving with the rope, then let go and reach for the next hold.
function hold(depth, off) {
  const C = 110, G = 0.7, T = C * G, q0 = depth / C + off, p = q0 - Math.floor(q0);
  if (p < G) return { y: -p / G * T, out: 0 };
  const q = (p - G) / (1 - G), e = q * q * (3 - 2 * q);
  return { y: -T * (1 - e), out: Math.sin(q * Math.PI) };
}

// Poses the robot and returns where its lamp sits, in page pixels from the robot's centre.
function pose(depth, aim, side, on) {
  const bob = Math.sin(depth / 110 * TAU * 2) * 3 + Math.sin(time * 1.7) * 1.6, lean = Math.sin(depth / 110 * TAU) * 1.6;
  const at = (x, y) => [x, y + bob];
  const put = (n, x, y, r) => set(n, 'transform', 'translate(' + x + ' ' + y + ') rotate(' + r + ')');
  set('body', 'transform', 'translate(0 ' + bob + ') rotate(' + lean + ' 0 -8)');
  const hf = hold(depth, 0.5), hn = hold(depth, 0), ff = hold(depth, 0.25), fn = hold(depth, 0.75);
  const HF = [-hf.out * 24, -262 + hf.y], HN = [-hn.out * 30, 98 + hn.y];
  const FF = [8 + ff.out * 22, 212 + ff.y * 0.55], FN = [-10 - fn.out * 22, 236 + fn.y * 0.55];
  limb('armFar', at(-66, -56), HF, 146, 146, -1); put('handFar', HF[0], HF[1], -hf.out * 22);
  limb('armNear', at(-94, -40), HN, 82, 86, 1); put('handNear', HN[0], HN[1], -hn.out * 24);
  limb('legFar', at(-66, 70), [FF[0] - 8, FF[1] - 14], 92, 96, -1); put('bootFar', FF[0], FF[1], 10 + ff.out * 14);
  limb('legNear', at(-84, 70), [FN[0] - 6, FN[1] - 14], 98, 100, -1); put('bootNear', FN[0], FN[1], 6 + fn.out * 16);
  const tilt = clamp((aim - 25) * 0.28, -16, 14), h = (tilt + lean) / DEG;
  put('head', -80, -80 + bob * 1.4, tilt + lean);
  set('lamp', 'transform', 'rotate(' + (aim - tilt - lean) + ')');
  set('antenna', 'transform', 'rotate(' + whip + ' -62 -108)');
  set('wheelA', 'transform', 'rotate(' + (-depth / 21 * DEG) + ')');
  set('wheelB', 'transform', 'rotate(' + (depth / 9 * DEG) + ')');
  set('twist', 'patternTransform', 'scale(' + side + ' 1) translate(0 ' + (-(depth % 18)) + ')');
  const open = blink < 0.14 ? 0.1 : 1;
  set('eyes', 'transform', 'translate(' + (Math.cos(aim / DEG) * 7 - 4) + ' ' + (Math.sin(aim / DEG) * 9 - 4 - 66 * (1 - open)) + ') scale(1 ' + open + ')');
  parts.flare[0].style.opacity = on;
  parts.lens[0].style.fill = on > 0.25 ? '#fffdf6' : '#1d0190';
  return [(-80 + 54 * Math.cos(h) + 134 * Math.sin(h)) * 0.45, (-80 + bob * 1.4 + 54 * Math.sin(h) - 134 * Math.cos(h)) * 0.45];
}

function measure(box) {
  return [...root.querySelectorAll('.ch')].map((n) => {
    const r = n.getBoundingClientRect(), { side, kx, ky, sea } = n.dataset;
    return { n, top: r.top - box.top, h: r.height, side: +side || 0, kx: +kx || 0, ky: +ky || 0, sea: !!sea,
      items: [...n.querySelectorAll('.c')].map((c) => ({ c, top: c.getBoundingClientRect().top - box.top })) };
  });
}

// Phones: each kit rope runs through its carabiner to the rock at the right edge.
// 112px is the text column's left edge; the carabiner is drawn at 44/48 scale.
function rigPhone(W) {
  const x = (W - 112) * 48 / 44, l = x - 34;
  tether.setAttribute('d', 'M-57 -20C-42 4 -8 10 22 5C' + (22 + l * 0.4) + ' 14 ' + (22 + l * 0.75) + ' 6 ' + (x - 12) + ' -12');
  walls.forEach((n) => n.setAttribute('transform', 'translate(' + x + ' -14)'));
  // the main rope is tied round the W of the name
  const em = parseFloat(getComputedStyle(find('.name')).fontSize), a = 47 + em * 0.07, b = 57 + em * 0.22, h = -20 - em * 0.32;
  tieArms.setAttribute('d', 'M-70 -28L0 0L' + a + ' ' + h);
  tieWraps.setAttribute('d', [-6, 0, 6].map((n) => 'M' + a + ' ' + (h + n) + 'L' + b + ' ' + (h + n + 2)).join(''));
}

function step(now) {
  raf = 0;
  const box = root.getBoundingClientRect();
  const H = root.offsetHeight, W = root.offsetWidth, vh = window.innerHeight, s = -box.top;
  const calm = reducedMotion.matches, phone = phoneWidth.matches, k = phone ? 0.62 : 1, rx = phone ? 60 : W / 2;
  const dt = last ? clamp((now - last) / 1000, 0.001, 0.05) : 0.016;
  const ease = (rate) => (calm ? 1 : 1 - Math.exp(-dt * rate));
  last = now;
  if (!calm) time += dt;

  // the chambers only move when the page is resized
  if (size !== (size = H + 'x' + W + 'x' + vh)) {
    rooms = measure(box);
    if (phone) rigPhone(W);
  }
  const seaRoom = rooms.at(-1), ringY = seaRoom.top + (phone ? 24 : 44);
  const start = 668, end = ringY - 112 * k, unit = 0.45 * k;
  ropeBody.setAttribute('height', (ringY - 494) / unit);

  // where the robot hangs
  const late = Math.max(0, (clamp(s / Math.max(1, H - vh), 0, 1) - 0.88) / 0.12);
  const to = clamp(s + vh * (0.42 + 0.47 * late), start, end);
  const was = y ?? to;
  y = y === null || Math.abs(to - y) > vh * 1.5 ? to : y + (to - y) * ease(7);
  const old = speed;
  speed += (clamp((y - was) / unit / dt, -2500, 2500) - speed) * ease(9);
  if (!calm) {
    whipSpeed += (-whip * 90 - whipSpeed * 5 - (speed - old) * 3) * dt;
    whip = clamp(whip + whipSpeed * dt, -24, 24);
    blink -= dt;
    if (blink < 0) blink = 2 + Math.random() * 3;
  }

  // where the lamp points
  const on = clamp((y - 700) / 160, 0, 1), lampY = y - 96 * k;
  const angleTo = (t) => Math.atan2(t.top + t.ky - lampY, phone ? W - 110 : t.kx) * DEG;
  let side = 1, aim = 0;
  for (const t of rooms) if (t.side && y >= t.top - 60) { side = t.side; aim = angleTo(t); }
  if (!seaRoom.n.classList.contains('off') && y > end - 60) aim = 0;
  aim = clamp(aim + Math.sin(time * 0.55) * 4, -28, 48);
  // the pointer takes over the lamp while it is moving
  const hot = pointer && now - pointer.at < 2600;
  if (hot) {
    const dx = pointer.x - box.left - rx, dy = pointer.y + s - lampY;
    side = Math.abs(dx) > 80 ? Math.sign(dx) : facing;
    aim = clamp(Math.atan2(dy, Math.max(Math.abs(dx), 1)) * DEG, -48, 70);
  }
  if (phone) side = 1;
  facing = side;
  aimNow = aimNow === null ? aim : aimNow + (aim - aimNow) * ease(6);

  // each block fades in once its top is just on screen; its chamber lights with the first one
  // or when the lamp is pointed at it, and the sea waits for the robot
  for (const t of rooms) {
    let seen = false;
    for (const i of t.items) if (s + vh * 0.92 > i.top) { i.c.classList.remove('wait'); seen = true; }
    if (!t.n.classList.contains('off')) continue;
    let hit = t.sea ? y > end - 40 : seen;
    if (!hit && hot && on > 0.5 && t.kx && (phone || t.side === side)) {
      const cy = t.top + t.ky;
      hit = Math.abs(angleTo(t) - aimNow) < 9 && cy > s && cy < s + vh;
    }
    if (hit) t.n.classList.remove('off');
  }

  // draw
  const topCut = Math.max(-440, (494 - y) / unit);
  set('grip', 'y', topCut);
  set('grip', 'height', 360 - topCut);
  const lampAt = pose((y - 494) / unit, aimNow, side, on);
  riders.forEach((n) => { n.style.transform = 'translateY(' + y + 'px)'; });
  parts.turn.forEach((n) => { n.style.transform = 'scaleX(' + side + ')'; });
  beamTurn.style.transform = 'scaleX(' + side + ')';
  cone.style.transform = 'translate(' + lampAt[0] + 'px,' + lampAt[1] + 'px) rotate(' + aimNow + 'deg)';
  beam.style.opacity = on;
  spot.style.opacity = on * 0.95;
  const reach = side * 470 * Math.cos(aimNow / DEG);
  spotX = spotX === null ? reach : spotX + (reach - spotX) * ease(7);
  const spotY = y + 470 * Math.sin(aimNow / DEG) - 460;
  spot.style.transform = 'translate(' + spotX + 'px,' + spotY + 'px)';
  rock.style.transform = 'translate(' + (-spotX) + 'px,' + (-spotY) + 'px)';
  far.style.transform = 'translateY(' + (calm ? 0 : Math.max(0, s) * 0.18) + 'px)';
  const lit = !seaRoom.n.classList.contains('off');
  rings.forEach((g) => { g.style.top = ringY + 'px'; g.style.opacity = lit ? 1 : 0; });

  // keeps running while the page is still: the robot blinks, breathes and looks around
  if (!calm) kick();
}

function kick() { raf ||= requestAnimationFrame(step); }

root.classList.add('live');
root.querySelectorAll('.ch').forEach((n) => n.classList.add('off'));
root.querySelectorAll('.ch .c').forEach((c) => c.classList.add('wait'));
// keyboard focus shows its block and lights the chamber, so a focused link is never hidden
root.addEventListener('focusin', (e) => {
  e.target.closest('.ch')?.classList.remove('off');
  e.target.closest('.c')?.classList.remove('wait');
});
addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') pointer = { x: e.clientX, y: e.clientY, at: performance.now() }; }, { passive: true });
addEventListener('scroll', kick, { passive: true });
addEventListener('resize', kick);
reducedMotion.addEventListener('change', kick);
new ResizeObserver(kick).observe(root);
kick();
