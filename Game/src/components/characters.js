// Animated batter and bowler: simple jointed figures driven by keyframed poses.

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const SKIN = "#F6C89F";
const INK = "#0B0F3A";

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

/** Two-bone IK: elbow/knee position between a and b with segment lengths l1, l2. dir picks the bend side. */
function joint(ax, ay, bx, by, l1, l2, dir) {
  const dx = bx - ax;
  const dy = by - ay;
  let d = Math.hypot(dx, dy);
  d = Math.min(d, l1 + l2 - 0.01);
  const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const base = Math.atan2(dy, dx);
  const ang = base + a * dir;
  return [ax + Math.cos(ang) * l1, ay + Math.sin(ang) * l1];
}

function limb(g, ax, ay, jx, jy, bx, by, w, color) {
  g.strokeStyle = color;
  g.lineWidth = w;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(ax, ay);
  g.lineTo(jx, jy);
  g.lineTo(bx, by);
  g.stroke();
}

// ======================= BATTER =======================
// Pose values are relative to the batter's hip centre.
// Bat angle: 0 = hanging down, -π/2 = pointing right, +π/2 = left, ±π = up.
// Every swing turns the same way (backlift up-right → through the ball → over the left shoulder).
const P = {
  stance: { crouch: 0.5, lean: -0.03, front: [0, 0], back: [0, 0], hands: [3, -14], bat: -0.55, head: 0 },
  backlift: { crouch: 0.45, lean: 0.05, front: [0, 0], back: [0, 0], hands: [16, -34], bat: -2.6, head: 0 },
  driveI: { crouch: 0.6, lean: -0.08, front: [-2, -10], back: [2, 0], hands: [12, -30], bat: -1.57, head: 0.05 },
  driveF: { crouch: 0.45, lean: -0.16, front: [-2, -10], back: [3, 0], hands: [-14, -40], bat: 2.5, head: 0 },
  loftI: { crouch: 0.5, lean: -0.06, front: [-4, -8], back: [2, 0], hands: [12, -32], bat: -1.45, head: -0.05 },
  loftF: { crouch: 0.2, lean: -0.22, front: [-4, -8], back: [4, -2], hands: [-8, -54], bat: 3.0, head: -0.1 },
  pullI: { crouch: 0.4, lean: -0.04, front: [2, 0], back: [6, 3], hands: [4, -34], bat: -1.25, head: 0 },
  pullF: { crouch: 0.35, lean: -0.3, front: [2, 0], back: [6, 3], hands: [-20, -38], bat: 2.9, head: -0.1 },
  cutI: { crouch: 0.55, lean: 0.14, front: [8, -4], back: [4, 2], hands: [20, -26], bat: -1.8, head: 0.1 },
  cutF: { crouch: 0.45, lean: 0.12, front: [8, -4], back: [4, 2], hands: [6, -22], bat: 0.9, head: 0.1 },
  defend: { crouch: 0.65, lean: -0.12, front: [-2, -12], back: [2, 0], hands: [8, -24], bat: -0.9, head: 0.15 },
  leave: { crouch: 0.4, lean: 0.06, front: [0, -4], back: [0, 0], hands: [8, -58], bat: -2.9, head: 0 },
  celebrate: { crouch: 0.1, lean: 0, front: [-3, 0], back: [3, 0], hands: [6, -64], bat: 3.05, head: -0.15 },
  sad: { crouch: 0.15, lean: 0.1, front: [0, 0], back: [0, 0], hands: [8, 4], bat: 0.4, head: 0.45 },
};

function mix(a, b, k) {
  return {
    crouch: lerp(a.crouch, b.crouch, k),
    lean: lerp(a.lean, b.lean, k),
    front: [lerp(a.front[0], b.front[0], k), lerp(a.front[1], b.front[1], k)],
    back: [lerp(a.back[0], b.back[0], k), lerp(a.back[1], b.back[1], k)],
    hands: [lerp(a.hands[0], b.hands[0], k), lerp(a.hands[1], b.hands[1], k)],
    bat: lerp(a.bat, b.bat, k),
    head: lerp(a.head, b.head, k),
    bounce: lerp(a.bounce ?? 0, b.bounce ?? 0, k),
  };
}

function shotKeys(s) {
  if (s.shotType === "defend") return [P.defend, P.defend];
  if (s.shotType === "loft") {
    if (s.aim === "left") return [P.pullI, { ...P.loftF, lean: -0.34, hands: [-18, -50] }];
    if (s.aim === "right") return [P.cutI, { ...P.loftF, lean: 0.1, hands: [4, -52], bat: 2.6 }];
    return [P.loftI, P.loftF];
  }
  if (s.aim === "left") return [P.pullI, P.pullF];
  if (s.aim === "right") return [P.cutI, P.cutF];
  return [P.driveI, P.driveF];
}

/** The pose the batter is aiming for this frame. */
function targetPose(s, t) {
  const d = s.delivery;
  const kind = s.result?.kind;
  const swingDur = s.shotType === "loft" ? 460 : s.shotType === "defend" ? 320 : 380;
  const sk = (t - s.swingT) / swingDur;

  if (sk >= 0 && sk < 1) {
    const [imp, fin] = shotKeys(s);
    const start = s.preSwing ?? P.backlift;
    if (s.shotType === "defend") return [mix(start, imp, easeOut(clamp(sk / 0.35))), true];
    if (sk < 0.3) return [mix(start, imp, easeInOut(sk / 0.3)), true];
    if (sk < 0.75) return [mix(imp, fin, easeOut((sk - 0.3) / 0.45)), true];
    return [fin, true];
  }

  const after = (s.phase === "shot" || s.phase === "after") && s.result;
  if (after && (kind === "six" || kind === "four") && t - s.swingT > 750) {
    return [{ ...P.celebrate, bat: P.celebrate.bat + Math.sin(t / 140) * 0.12, bounce: Math.abs(Math.sin(t / 140)) * (kind === "six" ? 7 : 4) }, false];
  }
  if (s.phase === "after" && s.result?.out) return [P.sad, false];
  if (after && s.tapped) return [shotKeys(s)[1], false];

  // waiting: stance with a small bat tap, then backlift as the ball comes
  const tap = { ...P.stance, bat: P.stance.bat + Math.max(0, Math.sin(t / 260)) * 0.08 };
  if (s.phase === "flight" && d) {
    const u = (t - s.release) / d.travel;
    if (!s.tapped && u > 1.0 && !d.onStumps) return [mix(P.backlift, P.leave, easeOut(clamp((u - 1) * 4))), true];
    const p = mix(tap, P.backlift, easeInOut(clamp((u - 0.4) / 0.4)));
    s.preSwing = p;
    return [p, true];
  }
  s.preSwing = null;
  return [tap, false];
}

/** Smoothly ease between poses, except during the swing itself (that must be exact). */
function batterPose(s, t) {
  const [target, exact] = targetPose(s, t);
  if (exact || !s.batPose) s.batPose = target;
  else s.batPose = mix(s.batPose, target, 0.18);
  return s.batPose;
}

export function drawBatter(g, cx, s, t, colors, bat, kit = {}) {
  const helmet = kit.helmet ?? colors.primary;
  const helmetStripe = kit.stripe ?? colors.secondary;
  const gloves = kit.gloves ?? colors.secondary;
  const pads = kit.pads ?? "#FFFFFF";
  const padLines = kit.padLines ?? "#D9DCE8";
  const p = batterPose(s, t);
  const bounce = p.bounce ?? 0;
  const footY = 764;
  const baseX = cx - 50; // beside the stumps, not on top of them
  const hipX = baseX + p.lean * 12;
  const hipY = footY - 54 + p.crouch * 7 - bounce;
  const TORSO = 40;
  const shX = hipX + Math.sin(p.lean) * TORSO;
  const shY = hipY - Math.cos(p.lean) * TORSO;

  // shadow
  g.globalAlpha = 0.3;
  g.fillStyle = INK;
  g.beginPath();
  g.ellipse(baseX + 2, footY + 2, 26, 7, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;

  // legs: feet about shoulder-width apart, knees slightly bent and pointing in, not splayed
  const lift = bounce * 0.6;
  const legs = [
    [hipX + 7, baseX + 11 + p.back[0], footY + p.back[1] - lift, -1],
    [hipX - 7, baseX - 11 + p.front[0], footY + p.front[1] - lift, 1],
  ];
  for (const [hx, fx, fy, side] of legs) {
    const mx = (hx + fx) / 2 - side * (1.5 + p.crouch * 2.5);
    const my = (hipY + fy) / 2;
    // trousers (thigh) then pad (shin)
    limb(g, hx, hipY, mx, my, mx, my, 12, INK);
    limb(g, hx, hipY, mx, my, mx, my, 9, "#F2F3F8");
    limb(g, mx, my, mx, my, fx, fy - 5, 14, INK);
    limb(g, mx, my, mx, my, fx, fy - 5, 10.5, pads);
    g.strokeStyle = padLines;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(mx - 3, my + 6);
    g.lineTo(fx - 3, fy - 9);
    g.moveTo(mx + 3, my + 6);
    g.lineTo(fx + 3, fy - 9);
    g.stroke();
    // shoe
    g.fillStyle = colors.primary;
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(fx, fy - 1, 7.5, 4.5, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  // torso (jersey): narrow at the waist, wider shoulders
  g.save();
  g.translate(hipX, hipY);
  g.rotate(p.lean);
  g.beginPath();
  g.moveTo(-11, 3);
  g.lineTo(11, 3);
  g.lineTo(15, -TORSO + 6);
  g.quadraticCurveTo(0, -TORSO - 2, -15, -TORSO + 6);
  g.closePath();
  g.fillStyle = colors.primary;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.stroke();
  g.fillStyle = colors.secondary;
  g.fillRect(-12, -TORSO + 9, 24, 6);
  g.fillStyle = "#FFFFFF";
  g.font = "italic 900 13px Nunito, sans-serif";
  g.textAlign = "center";
  g.fillText("8", 0, -9);
  g.textAlign = "left";
  g.restore();

  // bat (behind the arms), then arms to the hands
  const hx = hipX + p.hands[0];
  const hy = hipY + p.hands[1] - bounce * 0.3;
  drawBat(g, hx, hy, p.bat, bat, t);
  const ca = Math.cos(p.lean);
  const sa = Math.sin(p.lean);
  [
    [shX - 12 * ca, shY - 12 * sa, -1],
    [shX + 12 * ca, shY + 12 * sa, 1],
  ].forEach(([sx, sy, side]) => {
    const handX = hx + side * 2.5;
    // pick the elbow bend that hangs lower, so the arms never cross in an X
    const e1 = joint(sx, sy, handX, hy, 18, 17, side);
    const e2 = joint(sx, sy, handX, hy, 18, 17, -side);
    const [ex, ey] = e1[1] >= e2[1] ? e1 : e2;
    limb(g, sx, sy, ex, ey, handX, hy, 8.5, INK);
    limb(g, sx, sy, ex, ey, handX, hy, 6, colors.primary);
  });
  // gloves
  g.fillStyle = gloves;
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(hx, hy, 6.5, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // helmet (seen from behind)
  const hdx = shX + Math.sin(p.lean + p.head) * 12;
  const hdy = shY - Math.cos(p.lean + p.head) * 12;
  g.beginPath();
  g.arc(hdx, hdy, 12, 0, Math.PI * 2);
  g.fillStyle = helmet;
  g.fill();
  if (kit.flames) {
    // flame decal licking up the back of the helmet
    g.fillStyle = "#FFB52E";
    g.beginPath();
    g.moveTo(hdx - 10, hdy + 6);
    for (let i = 0; i <= 4; i++) g.lineTo(hdx - 10 + i * 5, hdy + (i % 2 ? -8 : 2) + Math.sin(t / 120 + i) * 1.5);
    g.lineTo(hdx + 10, hdy + 6);
    g.closePath();
    g.fill();
  }
  if (kit.shine) {
    // moving glint
    const gx = Math.sin(t / 700) * 5;
    g.fillStyle = "rgba(255,255,255,0.7)";
    g.beginPath();
    g.ellipse(hdx - 4 + gx, hdy - 5, 3.5, 2, -0.5, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.stroke();
  g.beginPath();
  g.arc(hdx, hdy, 12, Math.PI * 1.12, Math.PI * 1.88);
  g.strokeStyle = helmetStripe;
  g.lineWidth = 3.5;
  g.stroke();
  // neck guard
  g.fillStyle = INK;
  g.fillRect(hdx - 6, hdy + 9, 12, 3);
}

function drawBat(g, hx, hy, ang, bat, t) {
  g.save();
  g.translate(hx, hy);
  g.rotate(ang);
  // handle
  rr(g, -3, -6, 6, 18, 3);
  g.fillStyle = bat.grip;
  g.fill();
  if (bat.glow) {
    const gl = 4 + Math.sin(t / 200) * 1.5;
    rr(g, -7 - gl, 10 - gl, 14 + gl * 2, 44 + gl * 2, 5 + gl);
    g.fillStyle = typeof bat.glow === "string" ? bat.glow : "rgba(255,224,102,0.35)";
    g.fill();
  }
  rr(g, -7, 10, 14, 44, 5);
  g.fillStyle = bat.body;
  g.fill();
  g.strokeStyle = bat.edge;
  g.lineWidth = 2.5;
  g.stroke();
  g.strokeStyle = bat.stripe;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, 14);
  g.lineTo(0, 50);
  g.stroke();
  if (bat.stars) {
    // twinkling sparkles on the blade
    g.fillStyle = "#FFFFFF";
    for (let i = 0; i < 4; i++) {
      const a = 0.4 + 0.6 * Math.abs(Math.sin(t / 260 + i * 1.7));
      g.globalAlpha = a;
      g.beginPath();
      g.arc(i % 2 ? -3.5 : 3.5, 18 + i * 9, 1.4, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  g.restore();
}

// ======================= BOWLER =======================
/**
 * k: run-up progress 0..1, then follow-through after release.
 * Pace: long run, jump, big delivery stride. Spin: short walk-in, small hop, slow arm.
 */
export function drawBowler(g, cx, s, colors, depthScale) {
  const t = s.clock;
  const d = s.delivery;
  const spin = d?.bowler === "spin";
  const runup = d?.runup ?? 950;
  let k = 1; // run-up progress
  let ft = -1; // follow-through time (ms after release)
  if (s.phase === "runup") k = clamp((t - s.t0) / runup);
  else if (s.phase === "flight" || s.phase === "shot" || s.phase === "after") ft = t - s.release;

  // where the bowler is (stands where the ball is released, so a different angle is visible)
  const relX = (d?.startX ?? 18) + 5;
  let y;
  let x;
  if (s.phase === "runup") {
    y = lerp(spin ? 318 : 290, 336, easeOut(Math.min(1, k / 0.85)));
    x = cx + lerp(relX + (spin ? 12 : 24), relX, k);
  } else if (ft >= 0) {
    const f = clamp(ft / 600);
    y = 336 + easeOut(f) * 10;
    x = cx + relX - easeOut(f) * 8;
  } else {
    y = 336;
    x = cx + relX;
  }

  // body motion
  const runEnd = spin ? 0.7 : 0.72;
  const gatherEnd = spin ? 0.82 : 0.86;
  let jump = 0;
  let stride = 0;
  let leftArm = 0.3; // radians from straight down (positive = forward/up)
  let bowlArm = 0.3;
  let lean = 0;
  if (s.phase === "runup") {
    if (k < runEnd) {
      const cyc = t / (spin ? 130 : 90);
      stride = Math.sin(cyc) * (spin ? 6 : 9);
      leftArm = 0.4 + Math.sin(cyc) * 0.7;
      bowlArm = 0.4 - Math.sin(cyc) * 0.7;
      jump = Math.abs(Math.cos(cyc)) * 2;
      lean = 0.12;
    } else if (k < gatherEnd) {
      const q = (k - runEnd) / (gatherEnd - runEnd);
      jump = Math.sin(q * Math.PI) * (spin ? 5 : 12);
      leftArm = lerp(0.4, 2.9, q); // front arm reaches up
      bowlArm = lerp(0.4, 0.6, q); // bowling arm cocked
      stride = lerp(0, -6, q);
    } else {
      const q = (k - gatherEnd) / (1 - gatherEnd);
      leftArm = lerp(2.9, 0.2, easeOut(q)); // front arm pulls down
      bowlArm = lerp(0.6, -Math.PI + 0.2, easeInOut(q)); // arm windmills over the top
      stride = lerp(-6, 10, q);
      lean = lerp(0, -0.15, q);
    }
  } else if (ft >= 0 && ft < 700) {
    const q = clamp(ft / (spin ? 350 : 260));
    bowlArm = lerp(-Math.PI + 0.2, -0.7, easeOut(q)); // arm follows through across the body
    leftArm = lerp(0.2, -0.3, q);
    lean = lerp(-0.15, -0.3, q) * (1 - clamp((ft - 400) / 300));
    const walk = clamp(ft / 600);
    stride = Math.sin(walk * Math.PI * 2) * 6 * (1 - walk);
  }

  const sc = depthScale(y + 40) * 2.3;
  g.save();
  g.translate(x, y - jump);
  g.scale(sc, sc);
  // shadow stays on the ground
  g.globalAlpha = 0.28;
  g.fillStyle = INK;
  g.beginPath();
  g.ellipse(0, 40 + jump / sc, 14 - jump * 0.3, 5, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;

  g.rotate(lean);
  // legs
  g.strokeStyle = "#FFFFFF";
  g.lineCap = "round";
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(-4, 24);
  g.lineTo(-6 - stride * 0.8, 38);
  g.moveTo(4, 24);
  g.lineTo(6 + stride * 0.8, 38);
  g.stroke();
  // body
  rr(g, -10, 6, 20, 20, 7);
  g.fillStyle = colors.primary;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = colors.secondary;
  g.fillRect(-9, 13, 18, 4);
  // arms (angle 0 = hanging down; we draw from shoulders)
  const arm = (sx, ang, holdBall) => {
    // ang: 0 = hanging down, π = straight up; positive swings outward
    const side = sx < 0 ? -1 : 1;
    const ex = sx + Math.sin(ang) * 16 * side;
    const ey = 10 + Math.cos(ang) * 16;
    g.strokeStyle = SKIN;
    g.lineWidth = 4.5;
    g.beginPath();
    g.moveTo(sx, 10);
    g.lineTo(ex, ey);
    g.stroke();
    if (holdBall) {
      g.fillStyle = d?.superBall ? "#FFB52E" : "#E8364F";
      g.beginPath();
      g.arc(ex, ey, 4.5, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#fff";
      g.lineWidth = 1.2;
      g.stroke();
    }
  };
  arm(-8, leftArm, false);
  arm(8, bowlArm, s.phase === "runup" || s.phase === "idle");
  // head + cap
  g.beginPath();
  g.arc(0, -2, 9, 0, Math.PI * 2);
  g.fillStyle = SKIN;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.stroke();
  g.beginPath();
  g.moveTo(-9, -4);
  g.quadraticCurveTo(0, -14, 9, -4);
  g.closePath();
  g.fillStyle = colors.primary;
  g.fill();
  g.lineWidth = 1.5;
  g.stroke();
  g.restore();
}
