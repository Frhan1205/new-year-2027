/* ==========================================================
   New Year Rocket Launch
   Interactive New Year fireworks show with Pasupati Bridge skyline
   ========================================================== */

/* ---------- 1. Settings ---------- */

const YEAR = 2027;

// How long each part takes, in seconds
const TIME = {
  fuse: 2.6,       // the fuse burns
  shudder: 0.4,    // the rocket shakes in the bottle
  flight: 1.5,     // the rocket flies
  pause: 0.32,     // a silent moment before the explosion
  explosion: 0.85, // sparks fly before they write the old year
  oldYear: 1.9,    // the old year stays in the sky
  newYear: 2.8,    // the new year stays in the sky
  wish: 2.4        // the wish is alone before the controls appear
};

const COLORS = {
  cream: "#fff1cf",
  marigold: "#ffb52c",
  orange: "#ff7a2a",
  red: "#ff4a33",
  teal: "#3fd2bd"
};
const COLOR_LIST = Object.values(COLORS);

// Positions inside the SVG drawing
const ROCKET_HOME = { x: 165, y: 330 };
const MATCH_HOME = { x: 419, y: 449, angle: 8 };
const MATCH_LENGTH = 69;    // from the fingers to the match head
const FLOOR = 512;

/* ---------- 2. Elements and helpers ---------- */

const $ = (id) => document.getElementById(id);

const root = document.documentElement;
const scene = $("scene");
const sky = $("sky").getContext("2d");        // stars and city
const fx = $("fx").getContext("2d");          // sparks, smoke and paper
const gl = $("text").getContext("webgl");     // glowing text
const fusePath = $("fusePath");
const groundParts = document.querySelectorAll(".ground");

const FUSE_LENGTH = fusePath.getTotalLength();
const FUSE_TIP = fusePath.getPointAtLength(FUSE_LENGTH);

// True when the visitor asked their device for less motion
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

const rand = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (from, to, amount) => from + (to - from) * amount;
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const toRadians = (degrees) => (degrees * Math.PI) / 180;

// Turns a direction and a speed into sideways and downward speed
const fly = (angle, speed) => ({ vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
const randomAngle = () => rand(0, Math.PI * 2);

// Moves one particle: it slows down, falls and travels on
function move(p, dt, drag, gravity) {
  const slow = Math.exp(-drag * dt);
  p.vx *= slow;
  p.vy = p.vy * slow + gravity * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

// Makes every particle older and removes the ones that are finished
const keepAlive = (list, dt) => list.filter((p) => (p.age += dt) < p.life);

/* ---------- 3. Heading ---------- */

function showHeading() {
  const heading = `Light the first rocket of ${YEAR}`;
  const longestWord = Math.max(...heading.split(" ").map((word) => word.length));

  $("title").textContent = heading;
  $("title").style.setProperty("--letters", longestWord);
  $("rocketYear").textContent = YEAR;
}

/* ---------- 4. What is happening right now ---------- */

let width, height, pixelRatio;
let view = { scale: 1, x: 0, y: 0 };    // where the SVG drawing sits on the screen

let state = "idle";     // idle > burning > flying > floating > burst > done
let clock = 0;          // seconds since the state changed
let nextStep = 0;       // next step of the sky show
let nextFirework = 0;   // seconds until the next small firework
let camera = 0;         // 0 = on the terrace, 1 = up in the sky
let cameraSpeed = 0;
let shake = { power: 0, x: 0, y: 0 };

const pointer = { x: -999, y: -999 };
const rocket = { x: 0, y: 0, angle: 0, scale: 1 };
const match = { ...MATCH_HOME, held: false, lit: false, burnt: false, autoTime: null, lean: 0 };
const flash = { x: 0, y: 0, power: 0, color: COLORS.marigold };

let sparks = [];
let smoke = [];
let paper = [];
let rings = [];
let farSparks = [];
let dots = [];          // the glowing dots that write the text
let dotsFade = 1;
let shownText = null;   // null, "oldYear", "newYear" or "wish"

function setState(next) {
  state = next;
  clock = 0;
}

/* ---------- 5. Screen size ---------- */

const toScreen = (x, y) => ({ x: x * view.scale + view.x, y: y * view.scale + view.y });
const toDrawing = (x, y) => ({ x: (x - view.x) / view.scale, y: (y - view.y) / view.scale });
const smallSide = () => Math.min(width, height);

// How far the terrace has moved down, in SVG units
const groundShift = () => (camera * height * 1.15) / view.scale;

function resize() {
  const newWidth = innerWidth !== width;
  width = innerWidth;
  height = innerHeight;
  pixelRatio = Math.min(devicePixelRatio || 1, 2);

  for (const ctx of [sky, fx, gl]) {
    if (!ctx) continue;
    ctx.canvas.width = width * pixelRatio;
    ctx.canvas.height = height * pixelRatio;
  }
  sky.scale(pixelRatio, pixelRatio);
  fx.scale(pixelRatio, pixelRatio);
  gl?.viewport(0, 0, gl.canvas.width, gl.canvas.height);

  scene.style.transform = "";
  const matrix = scene.getScreenCTM();
  view = { scale: matrix.a, x: matrix.e, y: matrix.f };

  if (newWidth) buildCity();       // a phone keyboard only changes the height
  prepareTexts();
  if (shownText) writeText(shownText, false);
}

/* ---------- 6. Sky, clouds and city ---------- */

const stars = Array.from({ length: 170 }, () => ({
  x: Math.random(),
  y: rand(-0.4, 0.75),
  size: rand(0.5, 1.7),
  speed: rand(0.6, 2.4),
  phase: rand(0, 6)
}));

// Clouds wait above the screen and rush past during the flight
const clouds = Array.from({ length: 7 }, (_, i) => ({
  x: rand(-0.1, 0.9),
  y: -0.35 - i * 0.16,
  size: rand(0.7, 1.5),
  speed: rand(2.4, 3)
}));

const CLOUD = { width: 420, height: 170 };
const cloudPicture = document.createElement("canvas");

const EDGE = 30;            // extra city outside the screen, seen when it shakes
const city = document.createElement("canvas");
const cityCtx = city.getContext("2d");
let darkWindows = [];
let bridge = { pylonX: 0, pylonTopY: 0, deckBaseY: 0, arch: 0 };

// Animated traffic light trails across Jembatan Pasupati
const trafficCars = Array.from({ length: 18 }, (_, i) => {
  const eastbound = i % 2 === 0;
  return {
    progress: Math.random(),
    speed: rand(0.05, 0.11) * (eastbound ? 1 : -1),
    length: rand(26, 62),
    eastbound,
    laneOffset: eastbound ? -2.2 : 2.2
  };
});

let nextFarFirework = 1.2;

function getBridgeDeckY(x) {
  const t = (x - city.width * 0.5) / (city.width * 0.5);
  return bridge.deckBaseY + t * t * bridge.arch + Math.sin((x / city.width) * Math.PI * 1.4 - 0.5) * (city.height * 0.035);
}

function buildCloud() {
  cloudPicture.width = CLOUD.width;
  cloudPicture.height = CLOUD.height;
  const ctx = cloudPicture.getContext("2d");
  ctx.globalAlpha = 0.6;

  for (let i = 0; i < 26; i++) {
    const side = rand(-1, 1);
    const size = 74 - Math.abs(side) * 40;    // big puffs in the middle, small ones at the ends
    const x = CLOUD.width / 2 + side * 150;
    ctx.drawImage(smokeGlow, x - size, 118 - size * rand(0.9, 1.3), size * 2, size * 1.6);
  }
}

function buildCity() {
  city.width = width + EDGE * 2;
  city.height = height * 0.5 + EDGE;
  darkWindows = [];

  bridge = {
    pylonX: city.width * 0.52,
    pylonTopY: city.height * 0.09,
    deckBaseY: city.height * 0.58,
    arch: city.height * 0.1
  };

  buildRow("#1b3650", 0.72, false);   // far city behind the bridge
  buildPasupatiBridge();              // iconic cable-stayed Pasupati Bridge
  buildRow("#112538", 0.42, true);    // closer foreground rooftops
}

// 3 calm, harmonious LED colors that cycle uniformly across all cables (one color at a time)
const BRIDGE_LED_COLORS = [
  [235, 92, 168],   // Soft Dusk Rose / Magenta
  [92, 206, 204],   // Cool Twilight Teal / Cyan
  [146, 152, 240]   // Calm Periwinkle / Lavender Blue
];

function getBridgeLedColor(time) {
  const hold = 3.2;   // seconds per color
  const fade = 1.4;   // smooth cross-fade duration
  const period = hold + fade;
  const count = BRIDGE_LED_COLORS.length;
  const pos = (time / period) % count;
  const idx = Math.floor(pos);
  const next = (idx + 1) % count;
  const frac = pos - idx;
  const t = frac * period > hold ? ease((frac * period - hold) / fade) : 0;

  const a = BRIDGE_LED_COLORS[idx];
  const b = BRIDGE_LED_COLORS[next];
  return [
    Math.round(mix(a[0], b[0], t)),
    Math.round(mix(a[1], b[1], t)),
    Math.round(mix(a[2], b[2], t))
  ];
}

function buildPasupatiBridge() {
  const ctx = cityCtx;
  const px = bridge.pylonX;
  const topY = bridge.pylonTopY;
  const pylonDeckY = getBridgeDeckY(px);
  const pylonHeight = pylonDeckY - topY;
  const span = Math.min(city.width * 0.34, 390);
  const cableCount = 9;

  ctx.save();

  // 1. Support pillars under the elevated highway deck
  const pillarCount = Math.max(8, Math.floor(city.width / 120));
  for (let i = 0; i <= pillarCount; i++) {
    const x = (i / pillarCount) * city.width;
    if (Math.abs(x - px) < 28) continue;
    const y = getBridgeDeckY(x);
    ctx.fillStyle = "#162d42";
    ctx.fillRect(x - 4, y + 6, 8, city.height - y);
    ctx.fillStyle = "#2b4560";
    ctx.fillRect(x - 4, y + 6, 2.5, city.height - y);
  }

  // 2. Subtle structural cable base (animated unified LED color is drawn in drawBridgeLights)
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(180, 194, 218, 0.25)";
  ctx.lineWidth = 1.6;
  for (const side of [-1, 1]) {
    for (let i = 1; i <= cableCount; i++) {
      const f = i / cableCount;
      const anchorX = px + side * 4;
      const anchorY = topY + pylonHeight * (0.06 + (1 - f) * 0.42);
      const deckX = px + side * span * (0.14 + f * 0.86);
      const deckY = getBridgeDeckY(deckX);

      ctx.beginPath();
      ctx.moveTo(anchorX, anchorY);
      ctx.lineTo(deckX, deckY);
      ctx.stroke();
    }
  }

  // 3. Curved elevated highway deck (roadbed + warm street lighting glow)
  ctx.beginPath();
  for (let x = -10; x <= city.width + 10; x += 12) {
    const y = getBridgeDeckY(x);
    if (x === -10) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = "#182c40";
  ctx.lineWidth = 14;
  ctx.stroke();

  ctx.strokeStyle = "#2d3c56";
  ctx.lineWidth = 9;
  ctx.stroke();

  // Subtle glowing road surface band
  const roadGrad = ctx.createLinearGradient(0, bridge.deckBaseY - 10, 0, bridge.deckBaseY + bridge.arch + 10);
  roadGrad.addColorStop(0, "rgba(255, 212, 148, 0.62)");
  roadGrad.addColorStop(0.5, "rgba(255, 138, 162, 0.5)");
  roadGrad.addColorStop(1, "rgba(255, 105, 132, 0.38)");
  ctx.strokeStyle = roadGrad;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // 4. Iconic central pylon of Jembatan Pasupati — Merah Putih illuminated style (Photo 3)
  const baseHalf = 11.5;
  const topHalf = 6.2;
  const pylonBottomY = city.height * 0.92;
  const splitY = topY + pylonHeight * 0.44;

  // Lower white-lit tower body
  const whiteGrad = ctx.createLinearGradient(px - baseHalf, splitY, px + baseHalf, splitY);
  whiteGrad.addColorStop(0, "#cfd4e6");
  whiteGrad.addColorStop(0.35, "#ffffff");
  whiteGrad.addColorStop(0.7, "#f7e8f3");
  whiteGrad.addColorStop(1, "#a9a6bf");
  ctx.fillStyle = whiteGrad;
  ctx.beginPath();
  ctx.moveTo(px - baseHalf, pylonBottomY);
  ctx.lineTo(px - topHalf, topY + 12);
  ctx.lineTo(px, topY);
  ctx.lineTo(px + topHalf, topY + 12);
  ctx.lineTo(px + baseHalf, pylonBottomY);
  ctx.closePath();
  ctx.fill();

  // Upper crimson-red lit section (clipped to the pylon silhouette)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(px - baseHalf, pylonBottomY);
  ctx.lineTo(px - topHalf, topY + 12);
  ctx.lineTo(px, topY);
  ctx.lineTo(px + topHalf, topY + 12);
  ctx.lineTo(px + baseHalf, pylonBottomY);
  ctx.closePath();
  ctx.clip();

  const redGrad = ctx.createLinearGradient(px - topHalf - 2, topY, px + topHalf + 2, topY);
  redGrad.addColorStop(0, "#9e1024");
  redGrad.addColorStop(0.36, "#f02c48");
  redGrad.addColorStop(0.72, "#d81b35");
  redGrad.addColorStop(1, "#7d0c1c");
  ctx.fillStyle = redGrad;
  ctx.fillRect(px - baseHalf - 2, topY - 2, (baseHalf + 2) * 2, splitY - topY + 2);

  // Bright vertical recess groove along the pylon
  const slitGrad = ctx.createLinearGradient(0, topY + 6, 0, pylonBottomY);
  slitGrad.addColorStop(0, "#ff9aae");
  slitGrad.addColorStop(0.42, "#ffdce8");
  slitGrad.addColorStop(0.5, "#ffffff");
  slitGrad.addColorStop(1, "#f2cbe0");
  ctx.fillStyle = slitGrad;
  ctx.fillRect(px - 1.5, topY + 6, 3, pylonBottomY - topY - 6);
  ctx.restore();

  // Subtle horizontal structural band between red and white zones
  ctx.fillStyle = "rgba(255, 232, 240, 0.55)";
  ctx.fillRect(px - topHalf - 0.8, splitY - 1, (topHalf + 0.8) * 2, 2);

  ctx.restore();
}

function drawBridgeLights(time, dt, cityTop) {
  sky.save();
  sky.globalCompositeOperation = "lighter";

  // Unified LED cables smoothly cycling through 1 color at a time (Rose -> Teal -> Periwinkle)
  const [cr, cg, cb] = getBridgeLedColor(time);
  const rgbStr = `${cr}, ${cg}, ${cb}`;
  const px = bridge.pylonX - EDGE + shake.x;
  const topY = cityTop + bridge.pylonTopY + shake.y;
  const pylonDeckY = cityTop + getBridgeDeckY(bridge.pylonX) + shake.y;
  const pylonHeight = pylonDeckY - topY;
  const span = Math.min(city.width * 0.34, 390);
  const cableCount = 9;

  sky.lineCap = "round";
  for (const side of [-1, 1]) {
    for (let i = 1; i <= cableCount; i++) {
      const f = i / cableCount;
      const anchorX = px + side * 4;
      const anchorY = topY + pylonHeight * (0.06 + (1 - f) * 0.42);
      const deckX = px + side * span * (0.14 + f * 0.86);
      const deckY = cityTop + getBridgeDeckY(bridge.pylonX + side * span * (0.14 + f * 0.86)) + shake.y;

      // Soft outer glow
      const glowGrad = sky.createLinearGradient(anchorX, anchorY, deckX, deckY);
      glowGrad.addColorStop(0, "rgba(255, 255, 255, 0.16)");
      glowGrad.addColorStop(0.55, `rgba(${rgbStr}, 0.28)`);
      glowGrad.addColorStop(1, `rgba(${rgbStr}, 0.36)`);
      sky.strokeStyle = glowGrad;
      sky.lineWidth = i <= 3 ? 6 : 4.8;
      sky.beginPath();
      sky.moveTo(anchorX, anchorY);
      sky.lineTo(deckX, deckY);
      sky.stroke();

      // Bright crisp LED core
      const coreGrad = sky.createLinearGradient(anchorX, anchorY, deckX, deckY);
      coreGrad.addColorStop(0, "rgba(255, 255, 255, 0.9)");
      coreGrad.addColorStop(0.45, `rgba(${rgbStr}, 0.88)`);
      coreGrad.addColorStop(1, `rgba(${rgbStr}, 0.96)`);
      sky.strokeStyle = coreGrad;
      sky.lineWidth = i <= 3 ? 1.9 : 1.5;
      sky.beginPath();
      sky.moveTo(anchorX, anchorY);
      sky.lineTo(deckX, deckY);
      sky.stroke();

      // LED anchor bulb at the bridge deck
      const nodeGlow = sky.createRadialGradient(deckX, deckY - 1, 0.5, deckX, deckY - 1, 5.5);
      nodeGlow.addColorStop(0, "rgba(255, 250, 255, 0.85)");
      nodeGlow.addColorStop(0.4, `rgba(${rgbStr}, 0.65)`);
      nodeGlow.addColorStop(1, `rgba(${rgbStr}, 0)`);
      sky.fillStyle = nodeGlow;
      sky.beginPath();
      sky.arc(deckX, deckY - 1, 5.5, 0, Math.PI * 2);
      sky.fill();

      // Gentle traveling shimmer along each cable
      const wave = (time * 0.55 - f * 0.35 + (side > 0 ? 0 : 0.15)) % 1;
      const t = wave < 0 ? wave + 1 : wave;
      const lx = mix(anchorX, deckX, t);
      const ly = mix(anchorY, deckY, t);
      const pulseAlpha = Math.sin(t * Math.PI) * 0.42;

      if (pulseAlpha > 0.04) {
        const spark = sky.createRadialGradient(lx, ly, 0.5, lx, ly, 7);
        spark.addColorStop(0, `rgba(255, 250, 255, ${pulseAlpha})`);
        spark.addColorStop(0.45, `rgba(${rgbStr}, ${pulseAlpha * 0.65})`);
        spark.addColorStop(1, `rgba(${rgbStr}, 0)`);
        sky.fillStyle = spark;
        sky.beginPath();
        sky.arc(lx, ly, 7, 0, Math.PI * 2);
        sky.fill();
      }
    }
  }

  // Moving headlight (warm gold/white) and taillight (red/coral) streaks along the curved deck
  for (const car of trafficCars) {
    car.progress += car.speed * dt;
    if (car.progress > 1.08) car.progress = -0.08;
    if (car.progress < -0.08) car.progress = 1.08;

    const headX = car.progress * city.width;
    const tailX = headX - (car.eastbound ? car.length : -car.length);
    const sx1 = headX - EDGE + shake.x;
    const sy1 = cityTop + getBridgeDeckY(headX) + car.laneOffset + shake.y;
    const sx2 = tailX - EDGE + shake.x;
    const sy2 = cityTop + getBridgeDeckY(tailX) + car.laneOffset + shake.y;

    const grad = sky.createLinearGradient(sx1, sy1, sx2, sy2);
    if (car.eastbound) {
      grad.addColorStop(0, "rgba(255, 244, 210, 0.92)");
      grad.addColorStop(0.4, "rgba(255, 198, 108, 0.48)");
      grad.addColorStop(1, "rgba(255, 178, 86, 0)");
    } else {
      grad.addColorStop(0, "rgba(255, 92, 82, 0.92)");
      grad.addColorStop(0.4, "rgba(255, 52, 74, 0.48)");
      grad.addColorStop(1, "rgba(255, 42, 68, 0)");
    }

    sky.strokeStyle = grad;
    sky.lineWidth = 2.4;
    sky.lineCap = "round";
    sky.beginPath();
    sky.moveTo(sx1, sy1);
    sky.lineTo(sx2, sy2);
    sky.stroke();
  }

  // Blinking aviation beacon at the tip of the Pasupati pylon
  const pulse = 0.45 + 0.55 * Math.sin(time * 3.4);
  const bx = bridge.pylonX - EDGE + shake.x;
  const by = cityTop + bridge.pylonTopY + shake.y;
  drawGlow(sky, softGlow[COLORS.red], bx, by, 14 + pulse * 10, 0.35 + pulse * 0.4);
  sky.fillStyle = `rgba(255, 220, 232, ${0.7 + pulse * 0.3})`;
  sky.beginPath();
  sky.arc(bx, by, 2.2, 0, Math.PI * 2);
  sky.fill();

  sky.restore();
}

function buildRow(color, size, hasWindows) {
  let x = -20;
  while (x < city.width) {
    const w = rand(38, 96);
    const top = city.height * (1 - size * rand(0.42, 0.95));

    cityCtx.fillStyle = color;
    cityCtx.fillRect(x, top, w, city.height - top);
    addRoof(x, top, w);
    if (hasWindows) addWindows(x, top, w);
    x += w + rand(-4, 10);
  }
}

function addRoof(x, top, w) {
  const roll = Math.random();
  if (roll < 0.35) {
    // Water tank on two legs
    const tank = x + w * 0.2;
    cityCtx.fillRect(tank, top - 12, 18, 9);
    cityCtx.fillRect(tank + 2, top - 4, 2, 4);
    cityCtx.fillRect(tank + 14, top - 4, 2, 4);
  } else if (roll < 0.65) {
    // Flat rooftop penthouse / AC unit box
    const boxW = Math.min(w * 0.46, 26);
    const boxH = rand(7, 13);
    cityCtx.fillRect(x + w * 0.28, top - boxH, boxW, boxH);
  } else if (roll < 0.85) {
    // Simple straight vertical spire (no crossbar)
    const pole = x + w * 0.62;
    cityCtx.fillRect(pole, top - 18, 2, 18);
  }
}

function addWindows(x, top, w) {
  for (let wy = top + 12; wy < city.height - 10; wy += 17) {
    for (let wx = x + 9; wx < x + w - 10; wx += 14) {
      if (Math.random() < 0.2) lightWindow(wx, wy, rand(0.35, 0.9));
      else darkWindows.push({ x: wx, y: wy });
    }
  }
}

function lightWindow(x, y, brightness) {
  cityCtx.globalAlpha = brightness;
  cityCtx.fillStyle = "#f4c26a";
  cityCtx.fillRect(x, y, 5, 8);
  cityCtx.globalAlpha = 1;
}

// After the explosion people wake up and switch on their lights
function wakeCity(dt) {
  if (!shownText || darkWindows.length < 40 || Math.random() > dt * 26) return;
  const index = Math.floor(Math.random() * darkWindows.length);
  const [spot] = darkWindows.splice(index, 1);
  lightWindow(spot.x, spot.y, rand(0.6, 1));
}

function drawStars(time) {
  const stretch = Math.abs(cameraSpeed) * height * 0.026;   // stars become lines during the flight
  sky.fillStyle = COLORS.cream;
  for (const star of stars) {
    const tail = stretch * star.size;
    const y = (star.y + camera * 0.35) * height;
    sky.globalAlpha = 0.45 + 0.4 * Math.sin(time * star.speed + star.phase);
    sky.fillRect(star.x * width, y - tail, star.size, star.size + tail);
  }
  sky.globalAlpha = 1;
}

// Tiny fireworks from other rooftops, far behind the city
function drawFarFireworks(dt) {
  nextFarFirework -= dt;
  if (state === "idle" && !calm && nextFarFirework < 0) {
    nextFarFirework = rand(1.8, 4);
    const x = rand(0.05, 0.95) * width;
    const y = rand(0.5, 0.66) * height;
    const color = pick(COLOR_LIST);
    for (let i = 0; i < 26; i++) {
      const angle = (i / 26) * Math.PI * 2;
      farSparks.push({ x, y, ...fly(angle, rand(24, 38)), color, age: 0, life: 1.3 });
    }
  }

  farSparks = keepAlive(farSparks, dt);
  for (const p of farSparks) {
    move(p, dt, 1.5, 14);
    sky.globalAlpha = 0.75 * (1 - p.age / p.life);
    sky.fillStyle = p.color;
    sky.fillRect(p.x, p.y, 1.8, 1.8);
  }
  sky.globalAlpha = 1;
}

function drawClouds() {
  if (camera < 0.02 || camera > 0.98) return;
  sky.globalAlpha = 0.5;
  for (const cloud of clouds) {
    const w = CLOUD.width * cloud.size;
    const y = (cloud.y + camera * cloud.speed) * height;
    sky.drawImage(cloudPicture, cloud.x * width - w / 4, y, w, CLOUD.height * cloud.size);
  }
  sky.globalAlpha = 1;
}

function drawBridgeBackdropGlow(cityTop) {
  sky.save();
  // Smooth full-screen horizon dusk wash (never clipped by the city canvas edge)
  const duskTop = Math.max(0, cityTop - height * 0.18);
  const duskGrad = sky.createLinearGradient(0, duskTop, 0, height);
  duskGrad.addColorStop(0, "rgba(116, 62, 128, 0)");
  duskGrad.addColorStop(0.45, "rgba(148, 72, 134, 0.16)");
  duskGrad.addColorStop(0.78, "rgba(204, 102, 118, 0.14)");
  duskGrad.addColorStop(1, "rgba(24, 34, 58, 0)");
  sky.fillStyle = duskGrad;
  sky.fillRect(0, duskTop, width, height - duskTop);

  // Soft circular halo behind the Pasupati pylon drawn unclipped on the full sky canvas
  const px = bridge.pylonX - EDGE + shake.x;
  const pylonCenterY = cityTop + bridge.pylonTopY + (getBridgeDeckY(bridge.pylonX) - bridge.pylonTopY) * 0.48 + shake.y;
  const radius = Math.max(90, (getBridgeDeckY(bridge.pylonX) - bridge.pylonTopY) * 0.95);
  const halo = sky.createRadialGradient(px, pylonCenterY, 2, px, pylonCenterY, radius);
  halo.addColorStop(0, "rgba(208, 140, 255, 0.24)");
  halo.addColorStop(0.42, "rgba(140, 128, 240, 0.1)");
  halo.addColorStop(0.75, "rgba(96, 86, 175, 0.03)");
  halo.addColorStop(1, "rgba(96, 86, 175, 0)");
  sky.fillStyle = halo;
  sky.beginPath();
  sky.arc(px, pylonCenterY, radius, 0, Math.PI * 2);
  sky.fill();
  sky.restore();
}

function drawSky(time, dt) {
  sky.clearRect(0, 0, width, height);
  drawStars(time);
  drawFarFireworks(dt);

  const cityTop = height + EDGE - city.height + camera * height * 0.14;
  drawBridgeBackdropGlow(cityTop);
  sky.drawImage(city, shake.x - EDGE, cityTop + shake.y);
  drawBridgeLights(time, dt, cityTop);
  drawClouds();

  // Light from an explosion falls on the sky and the city
  if (flash.power > 0.02) {
    drawGlow(sky, softGlow[flash.color], flash.x, flash.y, Math.max(width, height) * 0.8, flash.power * 0.75);
  }
}

/* ---------- 7. Glow, sparks, smoke and paper ---------- */

// Draws a soft round light once, so it can be reused as a picture
function makeGlow(...stops) {
  const picture = document.createElement("canvas");
  picture.width = picture.height = 64;
  const ctx = picture.getContext("2d");
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [position, color] of stops) gradient.addColorStop(position, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return picture;
}

const fireGlow = makeGlow([0, "#ffffff"], [0.24, "#ffb52c"], [0.42, "#ffb52c66"], [1, "#ffb52c00"]);
const smokeGlow = makeGlow([0, "#9fb0b8"], [0.42, "#9fb0b866"], [1, "#9fb0b800"]);
const softGlow = {};
for (const color of COLOR_LIST) softGlow[color] = makeGlow([0, color], [1, `${color}00`]);

// "lighter" adds the colours together, like real light
function drawGlow(ctx, picture, x, y, size, strength = 1) {
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = strength;
  ctx.drawImage(picture, x - size, y - size, size * 2, size * 2);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

function addSpark(spark) {
  if (sparks.length > 1100) return;
  sparks.push({ life: 0.8, size: 2, gravity: 300, drag: 1.4, ...spark, age: 0 });
}

function addSmoke(puff) {
  if (smoke.length > 220) return;
  smoke.push({ life: 1.4, ...puff, age: 0 });
}

function burstSparks(x, y, color, count, power) {
  for (let i = 0; i < count; i++) {
    const speed = power * Math.sqrt(rand(0.15, 1));
    addSpark({
      x, y, color, ...fly(randomAngle(), speed),
      life: rand(0.9, 1.7), size: rand(1.4, 2.6), gravity: 130, drag: 1.7
    });
  }
}

// Bits of the paper tube flutter down after the explosion
function throwPaper(x, y) {
  paper = Array.from({ length: calm ? 14 : 54 }, () => ({
    x, y,
    vx: rand(-420, 420),
    vy: rand(-460, 180),
    width: rand(5, 11),
    height: rand(4, 8),
    angle: rand(0, 6),
    spin: rand(-7, 7),
    flip: rand(0, 6),
    color: pick(["#d63a25", "#d63a25", "#fff1cf", "#1f8a80", "#f7b52c"]),
    age: 0,
    life: rand(2.6, 4.6)
  }));
}

function drawSmoke(dt) {
  smoke = keepAlive(smoke, dt);
  for (const p of smoke) {
    move(p, dt, 1.2, 0);
    const size = p.size * (1 + p.age * 2);
    fx.globalAlpha = 0.26 * (1 - p.age / p.life);
    fx.drawImage(smokeGlow, p.x - size, p.y - size, size * 2, size * 2);
  }
  fx.globalAlpha = 1;
}

function drawSparks(dt) {
  sparks = keepAlive(sparks, dt);
  fx.globalCompositeOperation = "lighter";
  fx.lineCap = "round";
  for (const p of sparks) {
    move(p, dt, p.drag, p.gravity);
    fx.globalAlpha = 1 - (p.age / p.life) ** 2;
    fx.strokeStyle = p.color;
    fx.lineWidth = p.size;
    fx.beginPath();
    fx.moveTo(p.x, p.y);
    fx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);    // a fast spark is a longer line
    fx.stroke();
  }
  fx.globalAlpha = 1;
  fx.globalCompositeOperation = "source-over";
}

function drawPaper(dt) {
  paper = keepAlive(paper, dt);
  for (const p of paper) {
    move(p, dt, 1.9, 230);
    p.x += Math.sin(p.age * 4 + p.flip) * 34 * dt;        // sway from side to side
    fx.save();
    fx.translate(p.x, p.y);
    fx.rotate(p.angle + p.spin * p.age);
    fx.scale(1, Math.cos(p.age * 9 + p.flip));            // looks like it turns over
    fx.globalAlpha = Math.min(1, (p.life - p.age) * 2);
    fx.fillStyle = p.color;
    fx.fillRect(-p.width / 2, -p.height / 2, p.width, p.height);
    fx.restore();
  }
}

// A thin ring of light opens from every big explosion
function drawRings(dt) {
  rings = keepAlive(rings, dt);
  fx.strokeStyle = COLORS.cream;
  for (const ring of rings) {
    const left = 1 - ring.age / ring.life;
    fx.globalAlpha = left ** 2 * 0.8;
    fx.lineWidth = 7 * left + 0.5;
    fx.beginPath();
    fx.arc(ring.x, ring.y, ring.size * (1 - left ** 3), 0, Math.PI * 2);
    fx.stroke();
  }
  fx.globalAlpha = 1;
}

/* ---------- 8. Glowing text: where the dots go ---------- */

const LINE_GAP = 1.12;
const getDotAmount = () => (width < 700 ? 4200 : 6500);
const textFont = (size) => `${size}px Shrikhand, "Baloo 2", sans-serif`;

// Each line has a text, a colour and a scale. "fire" colours it from cream to orange.
function getLines(name) {
  if (name === "oldYear") return [{ text: `${YEAR - 1}`, color: "fire", scale: 1 }];
  if (name === "newYear") return [{ text: `${YEAR}`, color: "fire", scale: 1 }];

  const wide = width > height * 1.1;
  const wish = wide ? ["Happy New Year!"] : ["Happy", "New Year!"];
  return wish.map((text) => ({ text, color: COLORS.cream, scale: 1 }));
}

// Finds the biggest size that fits, then puts the lines under each other
function placeLines(ctx, lines) {
  const totalScale = lines.reduce((sum, line) => sum + line.scale, 0);
  const biggest = Math.min((height * 0.5) / totalScale, height * 0.42);
  const maxWidth = Math.min(width * 0.88, 1300);

  ctx.font = textFont(100);
  for (const line of lines) {
    const widthAtSize1 = ctx.measureText(line.text).width / 100;
    line.size = Math.min(biggest * line.scale, maxWidth / widthAtSize1);
  }

  // "from Priya" always stays smaller than the name above it
  const smallest = Math.min(...lines.map((line) => line.size));
  for (const line of lines) {
    if (line.scale < 1) line.size = clamp(line.size, 16, Math.max(16, smallest * 0.7));
  }

  const totalHeight = lines.reduce((sum, line) => sum + line.size * LINE_GAP, 0);
  const middle = height * (height < 480 ? 0.35 : 0.4);
  let top = middle - totalHeight / 2;
  for (const line of lines) {
    line.top = top;
    line.height = line.size * LINE_GAP;
    top += line.height;
  }
}

// Writes a line on a hidden page and remembers which pixels have ink.
// The last digit of a year is a part of its own, so it can change later.
function getParts(ctx, line) {
  ctx.font = textFont(line.size);
  const isYear = line.color === "fire";
  const texts = isYear ? [line.text.slice(0, -1), line.text.slice(-1)] : [line.text];
  let x = width / 2 - ctx.measureText(line.text).width / 2;

  return texts.map((text, i) => {
    ctx.clearRect(0, 0, width, height);
    ctx.fillText(text, x, line.top + line.height / 2);
    x += ctx.measureText(text).width;

    const pixels = ctx.getImageData(0, 0, width, height).data;
    let area = 0;
    for (let p = 3; p < pixels.length; p += 12) if (pixels[p] > 130) area += 3;
    return { line, pixels, area, isLastDigit: isYear && i === 1 };
  });
}

// Fills the ink with rows of dots, like a honeycomb
function getPartPoints({ line, pixels, isLastDigit }, step) {
  const points = [];
  const size = clamp(step * 1.02, 0.9, 10);
  const top = Math.max(0, line.top - line.size * 0.3);
  const bottom = Math.min(height - 1, line.top + line.height * 1.3);
  let oddRow = false;

  for (let y = top; y < bottom; y += step * 0.93) {
    oddRow = !oddRow;
    for (let x = oddRow ? step / 2 : 0; x < width - 1; x += step * 1.07) {
      const pixel = Math.floor(y) * width + Math.floor(x);
      if (pixels[pixel * 4 + 3] <= 130) continue;     // no ink here
      const color = line.color === "fire" ? getFireColor((y - line.top) / line.height) : line.color;
      points.push({ x, y, size, color, isLastDigit });
    }
  }
  return points;
}

function getFireColor(position) {
  const heat = position + rand(-0.14, 0.14);
  if (heat < 0.38) return COLORS.cream;
  if (heat < 0.58) return COLORS.marigold;
  return COLORS.orange;
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function findTextPoints(name) {
  const page = document.createElement("canvas");
  page.width = width;
  page.height = height;
  const ctx = page.getContext("2d", { willReadFrequently: true });
  ctx.textBaseline = "middle";

  const lines = getLines(name);
  placeLines(ctx, lines);
  const parts = lines.flatMap((line) => getParts(ctx, line));

  // Small lines get smaller dots that sit closer together, so they stay readable
  const need = parts.reduce((sum, part) => sum + part.area / part.line.size ** 1.6, 0);
  const spread = Math.sqrt(need / getDotAmount());
  return shuffle(parts.flatMap((part) => getPartPoints(part, spread * part.line.size ** 0.8)));
}

// Finding the points takes a moment, so it is done before the launch
let textPoints = {};
let prepareTimer;

function getTextPoints(name) {
  textPoints[name] ||= findTextPoints(name);
  return textPoints[name];
}

function prepareTexts() {
  textPoints = {};
  clearTimeout(prepareTimer);
  const names = ["oldYear", "newYear", "wish"];

  const prepareNext = () => {
    getTextPoints(names.shift());
    if (names.length) prepareTimer = setTimeout(prepareNext, 60);
  };
  prepareTimer = setTimeout(prepareNext, 200);
}

/* ---------- 9. Glowing text: how the dots move ---------- */

// Three round shells, one inside the other, like a real firework
const SHELLS = [
  { size: 1, amount: 0.5, colors: [COLORS.cream, COLORS.marigold, COLORS.marigold] },
  { size: 0.66, amount: 0.32, colors: [COLORS.red, COLORS.orange] },
  { size: 0.34, amount: 0.18, colors: [COLORS.teal, COLORS.cream] }
];

function explodeDots(x, y) {
  dots = [];
  dotsFade = 1;
  for (const shell of SHELLS) {
    const power = smallSide() * 1.55 * shell.size;
    for (let i = 0; i < getDotAmount() * shell.amount; i++) {
      const depth = rand(-1, 1);        // a ball looks denser at its edge
      const speed = power * Math.sqrt(1 - depth * depth) * rand(0.9, 1.06);
      dots.push({
        x, y, ...fly(randomAngle(), speed),
        color: pick(shell.colors),
        size: rand(1.6, 4),
        phase: rand(0, 6),
        target: null,                   // the place in the text
        wait: 0
      });
    }
  }
}

function sendDot(dot, point, wait) {
  dot.target = point;
  dot.color = point.color;
  dot.size = point.size;
  dot.wait = wait;
}

function writeText(name, animate = true) {
  shownText = name;
  const points = getTextPoints(name);
  dots.forEach((dot, i) => {
    sendDot(dot, points[i % points.length], animate ? rand(0, 0.45) : 0);
    if (!animate) return;
    dot.vx += rand(-190, 190);
    dot.vy += rand(-190, 120);
  });
}

// From the old year to the new one, only the last digit bursts and changes
function changeLastDigit() {
  shownText = "newYear";
  const points = getTextPoints("newYear").filter((point) => point.isLastDigit);
  const average = (key) => points.reduce((sum, point) => sum + point[key], 0) / points.length;
  const center = { x: average("x"), y: average("y") };

  dots.filter((dot) => dot.target.isLastDigit).forEach((dot, i) => {
    const angle = Math.atan2(dot.y - center.y, dot.x - center.x) + rand(-0.5, 0.5);
    Object.assign(dot, fly(angle, rand(200, 1300)));
    sendDot(dot, points[i % points.length], rand(0.35, 0.75));
  });
  return center;
}

function pushFromPointer(dot, dt) {
  const dx = dot.x - pointer.x;
  const dy = dot.y - pointer.y;
  const distance = Math.hypot(dx, dy);
  if (distance > 80) return;
  const push = ((1 - distance / 80) * 5200 * dt) / (distance + 1);
  dot.vx += dx * push;
  dot.vy += dy * push;
}

function moveDots(dt) {
  const falling = state === "idle";     // after "Launch again"
  if (falling) dotsFade -= dt * 1.1;
  if (dotsFade <= 0) dots = [];

  for (const dot of dots) {
    dot.wait -= dt;
    if (falling || !dot.target || dot.wait > 0) {
      move(dot, dt, 2.1, falling ? 700 : 70);
      continue;
    }
    // A spring pulls the dot to its place
    dot.vx += ((dot.target.x - dot.x) * 42 - dot.vx * 9) * dt;
    dot.vy += ((dot.target.y - dot.y) * 42 - dot.vy * 9) * dt;
    pushFromPointer(dot, dt);
    dot.x += dot.vx * dt;
    dot.y += dot.vy * dt;
  }

  // Embers fall from the text
  if (shownText && !calm && Math.random() < dt * 38) {
    const { x, y, color } = pick(dots);
    addSpark({
      x, y, color, vx: rand(-12, 12), vy: rand(0, 30),
      life: rand(0.8, 1.6), size: 1.6, gravity: 110, drag: 0.8
    });
  }
}

/* ---------- 10. Glowing text: drawing with WebGL ----------
   Thousands of glowing dots are slow on a normal canvas, so the
   graphics card draws them. Every dot sends 6 numbers:
   x, y, size, red, green and blue. */

const NUMBERS_PER_DOT = 6;
const TAIL = 5;             // a flying dot is drawn 5 times, each one fainter

// Runs once per dot: where it is and how big it is
const VERTEX_CODE = `
  attribute vec3 dot;
  attribute vec3 color;
  uniform vec2 screen;
  uniform float pixelRatio;
  varying vec3 dotColor;

  void main() {
    gl_Position = vec4(dot.x / screen.x * 2.0 - 1.0, 1.0 - dot.y / screen.y * 2.0, 0.0, 1.0);
    gl_PointSize = dot.z * 2.0 * pixelRatio;
    dotColor = color;
  }`;

// Runs for every pixel of a dot: a bright middle with a soft glow around it
const PIXEL_CODE = `
  precision mediump float;
  varying vec3 dotColor;
  uniform float fade;

  void main() {
    float distance = length(gl_PointCoord - 0.5) * 2.0;
    float core = 1.0 - smoothstep(0.5, 0.62, distance);
    float glow = 0.32 * (1.0 - smoothstep(0.4, 1.0, distance));
    float white = 0.35 * (1.0 - smoothstep(0.0, 0.4, distance));
    float alpha = max(core, glow) * fade;
    gl_FragColor = vec4(mix(dotColor, vec3(1.0), white) * alpha, alpha);
  }`;

// "#ffb52c" becomes [1, 0.71, 0.17]
const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const rgb = Object.fromEntries(COLOR_LIST.map((color) => [color, toRgb(color)]));

let uniforms;

function setupWebGL() {
  if (!gl) {
    root.classList.add("no-webgl");     // the CSS shows normal text instead
    return;
  }

  const program = gl.createProgram();
  const addShader = (type, code) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  };
  addShader(gl.VERTEX_SHADER, VERTEX_CODE);
  addShader(gl.FRAGMENT_SHADER, PIXEL_CODE);
  gl.bindAttribLocation(program, 0, "dot");
  gl.bindAttribLocation(program, 1, "color");
  gl.linkProgram(program);
  gl.useProgram(program);

  uniforms = {
    screen: gl.getUniformLocation(program, "screen"),
    pixelRatio: gl.getUniformLocation(program, "pixelRatio"),
    fade: gl.getUniformLocation(program, "fade")
  };

  const bytes = NUMBERS_PER_DOT * 4;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.enableVertexAttribArray(0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, bytes, 0);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, bytes, 12);
  gl.enable(gl.BLEND);
}

function getDotData(time, copies) {
  const data = new Float32Array(dots.length * copies * NUMBERS_PER_DOT);
  const shine = (((time * 0.3) % 1.5) - 0.25) * width;    // a band of light crosses the text
  let i = 0;

  for (const dot of dots) {
    const [red, green, blue] = rgb[dot.color];
    let size = dot.size * (0.92 + 0.14 * Math.sin(time * 5 + dot.phase));
    if (shownText) size *= 1 + 0.4 * Math.max(0, 1 - Math.abs(dot.x - shine) / 90);

    for (let copy = 0; copy < copies; copy++) {
      const light = 1 - copy / copies;
      data[i++] = dot.x - dot.vx * copy * 0.014;
      data[i++] = dot.y - dot.vy * copy * 0.014;
      data[i++] = size * (1 - copy * 0.14);
      data[i++] = red * light;
      data[i++] = green * light;
      data[i++] = blue * light;
    }
  }
  return data;
}

function drawDots(time) {
  if (!gl) return;
  gl.clear(gl.COLOR_BUFFER_BIT);
  if (!dots.length) return;

  // Flying dots add their light together, finished text stays crisp
  const copies = shownText ? 1 : TAIL;
  gl.blendFunc(gl.ONE, shownText ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
  gl.uniform2f(uniforms.screen, width, height);
  gl.uniform1f(uniforms.pixelRatio, pixelRatio);
  gl.uniform1f(uniforms.fade, dotsFade);
  gl.bufferData(gl.ARRAY_BUFFER, getDotData(time, copies), gl.DYNAMIC_DRAW);
  gl.drawArrays(gl.POINTS, 0, dots.length * copies);
}

/* ---------- 11. The match ---------- */

function getMatchHead() {
  const angle = toRadians(match.angle);
  return {
    x: match.x + Math.sin(angle) * MATCH_LENGTH,
    y: match.y - Math.cos(angle) * MATCH_LENGTH
  };
}

function getMatchHeadOnScreen() {
  const head = getMatchHead();
  return toScreen(head.x, head.y);
}

function grabMatch() {
  if (state !== "idle" || match.held) return;
  match.held = true;
  root.classList.add("started", "holding");
  root.classList.remove("missed");
  sound.unlock();
}

function dropMatch() {
  if (!match.held) return;
  match.held = false;
  match.autoTime = null;
  root.classList.remove("holding");
  root.classList.toggle("missed", state === "idle");
  if (match.lit) putOutMatch();
}

// Letting go close to the fuse is enough, the match finishes the move
function releaseMatch() {
  if (!match.held || match.autoTime !== null) return;
  const hand = toDrawing(pointer.x, pointer.y);
  const distance = Math.hypot(hand.x - FUSE_TIP.x - 30, hand.y - FUSE_TIP.y - 30);
  if (distance < 80 && hand.x < FUSE_TIP.x + 85) match.autoTime = 1;
  else dropMatch();
}

function strikeMatch() {
  match.lit = true;
  $("flame").classList.add("on");
  sound.strike();
  const head = getMatchHeadOnScreen();
  for (let i = 0; i < 34; i++) {
    addSpark({
      ...head, vx: rand(-230, 230), vy: rand(-280, 90),
      color: pick([COLORS.marigold, COLORS.cream]), life: rand(0.25, 0.6), size: 1.8
    });
  }
}

function putOutMatch() {
  match.lit = false;
  $("flame").classList.remove("on");
  const head = getMatchHeadOnScreen();
  for (let i = 0; i < 9; i++) {
    addSmoke({ ...head, vx: rand(-14, 14), vy: rand(-70, -24), size: rand(5, 9), life: 1.2 });
  }
}

// Where the match wants to be, and how fast it goes there
function getMatchTarget(dt) {
  if (match.autoTime !== null) {
    // It moves by itself: first out of the box, then to the fuse
    match.autoTime += dt;
    if (match.autoTime < 0.55) return { x: MATCH_HOME.x, y: 380, angle: -20, speed: 7 };
    return { x: FUSE_TIP.x + 57, y: FUSE_TIP.y + 48, angle: -55, speed: 7 };
  }
  if (match.held) return { ...toDrawing(pointer.x, pointer.y), angle: -55, speed: 20 };
  return { ...MATCH_HOME, speed: 8 };
}

function moveMatch(dt) {
  const target = getMatchTarget(dt);
  const follow = 1 - Math.exp(-target.speed * dt);
  const oldX = match.x;
  match.x = mix(match.x, target.x, follow);
  match.y = mix(match.y, target.y, follow);
  match.angle = mix(match.angle, target.angle, 1 - Math.exp(-9 * dt));

  // The flame leans back when the match moves
  const wind = clamp((oldX - match.x) / dt / 9, -48, 48);
  match.lean = mix(match.lean, wind, 0.18);

  const fromHome = Math.hypot(match.x - MATCH_HOME.x, match.y - MATCH_HOME.y);
  if (match.held && !match.lit && fromHome > 24) strikeMatch();
  if (match.lit && touchesFuse()) lightFuse();
  drawMatch(fromHome);
}

function touchesFuse() {
  const head = getMatchHead();
  const distanceTo = (y) => Math.hypot(head.x - FUSE_TIP.x, y - FUSE_TIP.y);
  return Math.min(distanceTo(head.y), distanceTo(head.y - 24)) < 24;    // the head or the flame
}

function drawMatch(fromHome) {
  // Inside the box the lower half is hidden
  const inBox = !match.held && fromHome < 14;
  $("matchClip").setAttribute("clip-path", inBox ? "url(#aboveBox)" : "none");
  $("matchBody").setAttribute("transform", `translate(${match.x} ${match.y}) rotate(${match.angle})`);
  if (!match.lit) return;

  const head = getMatchHead();
  $("flame").setAttribute("transform", `translate(${head.x} ${head.y}) rotate(${match.lean})`);
  const light = toScreen(head.x, head.y - 14);
  drawGlow(fx, softGlow[COLORS.marigold], light.x, light.y, 90 * view.scale + rand(-4, 4), 0.3);
}

/* ---------- 12. The show ---------- */

// Runs on every frame, depending on the state
const scenes = {
  burning: burnFuse,
  flying: flyRocket,
  floating: floatRocket,
  burst: playSkyShow,
  done: playSmallFireworks
};

function lightFuse() {
  setState("burning");
  match.burnt = true;
  $("match").classList.add("burnt");
  dropMatch();
  sound.hiss(TIME.fuse + TIME.shudder);
}

function burnFuse() {
  const burnt = Math.min(1, clock / TIME.fuse) ** 1.25;
  const left = FUSE_LENGTH * (1 - burnt);
  $("fuseLeft").setAttribute("stroke-dasharray", `${left} ${FUSE_LENGTH + 20}`);

  const spot = fusePath.getPointAtLength(left);
  const { x, y } = toScreen(spot.x, spot.y);
  for (let i = 0; i < 4; i++) {
    addSpark({
      x, y, vx: rand(-170, 170), vy: rand(-210, 90),
      color: pick([COLORS.marigold, COLORS.cream, COLORS.orange]),
      life: rand(0.15, 0.45), size: rand(1, 2.2), gravity: 420
    });
  }
  if (Math.random() < 0.3) addSmoke({ x, y, vx: rand(-8, 8), vy: rand(-50, -20), size: 6 });
  drawGlow(fx, fireGlow, x, y, rand(38, 54));
  drawGlow(fx, softGlow[COLORS.orange], x, y, 210 * view.scale + rand(-12, 12), 0.26);

  if (burnt === 1) {
    setState("flying");
    Object.assign(rocket, toScreen(ROCKET_HOME.x, ROCKET_HOME.y));
    root.classList.add("launching");
    sound.launch(TIME.shudder + TIME.flight);
  }
}

function flyRocket() {
  const t = clamp((clock - TIME.shudder) / TIME.flight, 0, 1);
  const start = toScreen(ROCKET_HOME.x, ROCKET_HOME.y);
  const oldX = rocket.x;
  const oldCamera = camera;

  // The camera follows the rocket, so everything else moves down
  camera = ease(t);
  const drop = (camera - oldCamera) * height * 1.15;
  for (const p of [...sparks, ...smoke]) p.y += drop;

  rocket.x = mix(start.x, width / 2, ease(t)) + Math.sin(t * 16) * 7 * t;
  rocket.y = mix(start.y, height * 0.4, t ** 1.7);
  rocket.scale = mix(1, 0.42, t ** 1.4);
  if (t === 0) rocket.x += rand(-1.6, 1.6);
  else rocket.angle = mix(rocket.angle, clamp((rocket.x - oldX) * 2.4, -24, 24), 0.2);

  drawRocket();
  addRocketFire();
  shake.power = Math.max(shake.power, 2.2);

  if (t === 1) {
    setState("floating");
    root.classList.remove("launching");
  }
}

function addRocketFire() {
  const size = view.scale * rocket.scale;
  const angle = toRadians(rocket.angle);
  const x = rocket.x - Math.sin(angle) * 8 * size;
  const y = rocket.y + Math.cos(angle) * 8 * size;

  for (let i = 0; i < 9; i++) {
    addSpark({
      x: x + rand(-8, 8) * size, y, vx: rand(-90, 90), vy: rand(180, 620),
      color: pick([COLORS.cream, COLORS.marigold, COLORS.orange]),
      life: rand(0.2, 0.7), size: rand(1.6, 3.6)
    });
  }
  addSmoke({ x, y: y + 10, vx: rand(-60, 60), vy: rand(20, 120), size: 13 * size });
  drawGlow(fx, softGlow[COLORS.orange], x, y, 330 * size + rand(-16, 16), 0.4);
  drawGlow(fx, fireGlow, x, y + 12 * size, 74 * size + rand(-10, 10));

  // At the start, smoke also rolls over the terrace
  if (clock > 0.75) return;
  const floor = toScreen(ROCKET_HOME.x, FLOOR + groundShift());
  for (const side of [-1, 1]) {
    addSmoke({
      ...floor, vx: side * rand(90, 420), vy: rand(-34, 4),
      size: rand(14, 26) * view.scale, life: 1.9
    });
  }
}

// The fire is out and the rocket floats for a moment
function floatRocket(dt) {
  rocket.y -= 26 * dt;
  rocket.angle += 34 * dt;
  drawRocket();
  if (clock > TIME.pause) explode();
}

function drawRocket() {
  const { x, y } = toDrawing(rocket.x, rocket.y);
  $("rocket").setAttribute("transform", `translate(${x} ${y}) rotate(${rocket.angle}) scale(${rocket.scale})`);
}

function explode() {
  const { x, y } = rocket;
  setState("burst");
  nextStep = 0;
  $("rocket").style.display = "none";

  explodeDots(x, y);
  throwPaper(x, y);
  burstSparks(x, y, COLORS.cream, 120, smallSide() * 1.9);
  burstSparks(x, y, COLORS.marigold, 120, smallSide() * 1.4);
  addBang(x, y, smallSide() * 0.75, COLORS.marigold, 1);
}

// The ring, light, shake and sound of an explosion
function addBang(x, y, ringSize, color, power) {
  rings.push({ x, y, size: ringSize, age: 0, life: 0.55 });
  Object.assign(flash, { x, y, color, power: calm ? power * 0.3 : power });
  shake.power = power * 20;
  sound.boom(power);
}

// The sky show, step by step
const skyShow = [
  { wait: TIME.explosion, run: () => writeText("oldYear") },
  { wait: TIME.oldYear, run: showNewYear },
  { wait: TIME.newYear, run: showWish },
  { wait: TIME.wish, run: showActions }
];

function playSkyShow() {
  if (!shownText && flash.power > 0.05) {
    drawGlow(fx, fireGlow, flash.x, flash.y, smallSide() * 0.55 * flash.power, flash.power);
  }

  const step = skyShow[nextStep];
  if (clock < step.wait) return;
  clock = 0;
  nextStep++;
  step.run();
}

function showNewYear() {
  const { x, y } = changeLastDigit();
  burstSparks(x, y, COLORS.marigold, 90, smallSide());
  burstSparks(x, y, COLORS.cream, 60, smallSide() * 0.8);
  addBang(x, y, height * 0.3, COLORS.orange, 0.65);
  $("announce").textContent = YEAR;
}

function showWish() {
  writeText("wish");
  sound.boom(0.45);
  $("announce").textContent = getLines("wish").map((line) => line.text).join(" ");
}

function showActions() {
  setState("done");
  $("actions").inert = false;
  $("actions").classList.add("show");
}

let finaleTimers = [];

function triggerFinale() {
  sound.unlock();
  finaleTimers.forEach(clearTimeout);
  finaleTimers = [];
  const count = calm ? 5 : 10;
  for (let i = 0; i < count; i++) {
    const id = setTimeout(() => {
      if (state !== "done") return;
      const x = rand(0.1, 0.9) * width;
      const y = rand(0.12, 0.56) * height;
      const color = pick(COLOR_LIST);
      burstSparks(x, y, color, calm ? 36 : 95, smallSide() * rand(0.65, 1.05));
      burstSparks(x, y, COLORS.cream, calm ? 12 : 30, smallSide() * 0.45);
      rings.push({ x, y, size: smallSide() * rand(0.28, 0.48), age: 0, life: 0.5 });
      Object.assign(flash, { x, y, color, power: calm ? 0.15 : 0.42 });
      shake.power = Math.max(shake.power, 7);
      sound.boom(0.32);
    }, i * 240);
    finaleTimers.push(id);
  }
}

function playSmallFireworks() {
  if (clock < nextFirework) return;
  clock = 0;
  nextFirework = rand(1.6, 3.2);
  const x = pick([rand(0.06, 0.24), rand(0.76, 0.94)]) * width;
  addSmallFirework(x, rand(0.1, 0.55) * height);
}

function addSmallFirework(x, y) {
  const color = pick(COLOR_LIST);
  burstSparks(x, y, color, calm ? 26 : 70, smallSide() * rand(0.45, 0.75));
  burstSparks(x, y, COLORS.cream, 14, 120);
  Object.assign(flash, { x, y, color, power: calm ? 0.1 : 0.3 });
  sound.boom(0.22);
}

function resetShow() {
  finaleTimers.forEach(clearTimeout);
  finaleTimers = [];
  setState("idle");
  shownText = null;
  Object.assign(match, MATCH_HOME, { burnt: false });
  Object.assign(rocket, { angle: 0, scale: 1 });
  $("rocket").style.display = "";
  $("match").classList.remove("burnt");
  $("fuseLeft").removeAttribute("stroke-dasharray");
  $("actions").classList.remove("show");
  $("actions").inert = true;
  $("announce").textContent = "";
  root.classList.remove("started", "missed");
}

/* ---------- 13. Animation loop ---------- */

let lastTime = 0;

function moveCamera(dt) {
  if (state !== "idle" || camera === 0) return;
  camera = camera < 0.002 ? 0 : camera * Math.exp(-4.5 * dt);   // back to the terrace
}

function moveGround() {
  const shift = groundShift();
  for (const part of groundParts) part.setAttribute("transform", `translate(0 ${shift})`);
  if (state === "idle") {
    $("rocket").setAttribute("transform", `translate(${ROCKET_HOME.x} ${ROCKET_HOME.y + shift})`);
  }
}

function shakeScreen(dt) {
  const power = calm || shake.power < 0.3 ? 0 : shake.power * Math.exp(-5 * dt);
  shake = { power, x: rand(-power, power), y: rand(-power, power) };
  const transform = power ? `translate(${shake.x}px, ${shake.y}px)` : "";
  for (const id of ["scene", "fx", "text"]) $(id).style.transform = transform;
}

function animate(now) {
  const dt = clamp((now - lastTime) / 1000, 0.001, 0.05);   // seconds since the last frame
  const time = now / 1000;
  const oldCamera = camera;
  lastTime = now;
  clock += dt;
  fx.clearRect(0, 0, width, height);

  moveCamera(dt);
  if (camera < 1) moveMatch(dt);
  scenes[state]?.(dt);
  moveGround();
  cameraSpeed = (camera - oldCamera) / dt;

  wakeCity(dt);
  drawSky(time, dt);
  drawSmoke(dt);
  drawSparks(dt);
  drawPaper(dt);
  drawRings(dt);
  moveDots(dt);
  drawDots(time);

  flash.power *= Math.exp(-2.6 * dt);
  shakeScreen(dt);
  requestAnimationFrame(animate);
}

/* ---------- 14. Sound effects (made in code, no audio files) ---------- */

const sound = {
  ctx: null,
  on: true,

  // Browsers only allow sound after a click or a touch
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.output = this.ctx.createGain();
      // Master compressor keeps massive explosions loud and punchy without digital clipping
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 8;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.18;

      this.output.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
      this.setVolume();

      // Two seconds of random noise, used for fire and explosions
      const length = this.ctx.sampleRate * 2;
      this.noiseData = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseData.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = rand(-1, 1);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
  },

  setVolume() {
    if (this.ctx) this.output.gain.value = this.on ? 0.95 : 0;
  },

  // Gets loud quickly, then fades out
  makeFade({ start, volume, attack = 0.01, time, output = this.output }) {
    const node = this.ctx.createGain();
    node.gain.setValueAtTime(0.0001, start);
    node.gain.exponentialRampToValueAtTime(volume, start + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, start + time);
    node.connect(output);
    return node;
  },

  noise({ type, from, to = from, q = 1, delay = 0, time, ...options }) {
    if (!this.ctx) return;
    const start = this.ctx.currentTime + delay;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseData;
    source.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + time);

    source.connect(filter).connect(this.makeFade({ start, time, ...options }));
    source.start(start, Math.random());
    source.stop(start + time);
  },

  tone({ from, to = from, waveType = "sine", delay = 0, time, ...options }) {
    if (!this.ctx) return;
    const start = this.ctx.currentTime + delay;
    const wave = this.ctx.createOscillator();
    wave.type = waveType;
    wave.frequency.setValueAtTime(from, start);
    wave.frequency.exponentialRampToValueAtTime(to, start + time);
    wave.connect(this.makeFade({ start, time, ...options }));
    wave.start(start);
    wave.stop(start + time);
  },

  strike() {
    this.noise({ type: "bandpass", from: 2400, to: 5200, volume: 0.55, time: 0.45, attack: 0.03 });
  },

  hiss(time) {
    this.noise({ type: "highpass", from: 4200, to: 6500, volume: 0.16, time, attack: 0.2 });
  },

  launch(time) {
    this.noise({ type: "lowpass", from: 500, to: 3200, volume: 0.78, time, attack: 0.22 });
    this.tone({ from: 480, to: 2600, volume: 0.09, time, attack: 0.45 });
  },

  boom(power) {
    const p = Math.max(0.28, power);
    // 1. Sharp explosive crack / snap ("DUARR!" transient punch)
    this.noise({ type: "bandpass", from: 2200, to: 680, q: 0.8, volume: 1.45 * p, time: 0.14, attack: 0.002 });
    this.noise({ type: "highpass", from: 1600, to: 900, volume: 0.85 * p, time: 0.09, attack: 0.002 });

    // 2. Heavy chest-thumping sub-bass punch
    this.tone({ from: 165, to: 28, waveType: "sine", volume: 1.65 * p, time: 0.95, attack: 0.004 });
    this.tone({ from: 98, to: 24, waveType: "triangle", volume: 0.72 * p, time: 0.65, attack: 0.004 });

    // 3. Wide roaring blast body
    this.noise({ type: "lowpass", from: 2800, to: 95, q: 1.1, volume: 1.5 * p, time: 1.65, attack: 0.004 });

    // 4. Rolling distant city echoes
    this.noise({ type: "lowpass", from: 680, to: 85, volume: 0.52 * p, time: 1.55, delay: 0.32, attack: 0.05 });
    this.noise({ type: "lowpass", from: 420, to: 70, volume: 0.32 * p, time: 1.7, delay: 0.68, attack: 0.08 });

    // 5. Dense crisp crackling tails
    const pops = Math.min(40, Math.round(34 * p));
    for (let i = 0; i < pops; i++) {
      this.noise({ type: "highpass", from: rand(2600, 4800), volume: rand(0.08, 0.24) * p, time: 0.055, delay: rand(0.22, 1.85), attack: 0.002 });
    }
  }
};

/* ---------- 15. Mouse, touch and keyboard ---------- */

function savePointer(event) {
  pointer.x = event.clientX;
  pointer.y = event.clientY;
}

$("match").addEventListener("pointerdown", (event) => {
  event.preventDefault();
  savePointer(event);
  grabMatch();
});

$("match").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  grabMatch();
  if (match.held) match.autoTime = 0;
});

addEventListener("pointermove", savePointer);
addEventListener("pointercancel", dropMatch);
addEventListener("pointerup", (event) => {
  savePointer(event);
  sound.unlock();
  releaseMatch();
  if (event.pointerType === "touch") pointer.x = pointer.y = -999;    // the finger is gone
});

// After the wish, a tap in the sky adds a firework
addEventListener("pointerdown", (event) => {
  if (state !== "done" || event.target.closest(".actions, .sound")) return;
  sound.unlock();
  addSmallFirework(event.clientX, event.clientY);
});

$("soundBtn").addEventListener("click", () => {
  sound.on = !sound.on;
  sound.setVolume();
  $("soundBtn").setAttribute("aria-pressed", sound.on);
});

/* ---------- 16. Entertainment controls ---------- */

$("finaleBtn").addEventListener("click", triggerFinale);
$("againBtn").addEventListener("click", resetShow);

/* ---------- 17. Start ---------- */

showHeading();
setupWebGL();
buildCloud();
resize();
addEventListener("resize", resize);
requestAnimationFrame(animate);

// The text is written with web fonts, so its points are found again once they are loaded
const usedLetters = `${YEAR - 1}${YEAR} Happy New Year!`;
Promise.all([
  document.fonts.load("100px Shrikhand", usedLetters),
  document.fonts.load('100px "Baloo 2"', usedLetters)
]).finally(prepareTexts);
