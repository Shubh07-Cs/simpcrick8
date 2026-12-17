// Animated batter and bowler: crisp 2D arcade cricket figures matching the SimpCrick8 style.

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const SKIN = "#F6C89F";
const SKIN_SHADE = "#D9A479";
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
  d = Math.max(0.01, Math.min(d, l1 + l2 - 0.01));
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
// Bat angle: 0 = down, -π/2 = right, -π = up, -2.4 = up-right, -3.9 (= +2.38) = up-left.
const P = {
  // Scenario 1: Balanced side-on crouch, bat angled down-right near crease
  stance: { crouch: 0.5, lean: 0.2, shiftX: -2, front: [3, 0], back: [-3, 0], hands: [12, -8], bat: -0.44, head: -0.1, backView: 0 },
  // Ready trigger as bowler approaches
  ready: { crouch: 0.36, lean: 0.14, shiftX: -1, front: [4, 0], back: [-3, 0], hands: [14, -22], bat: -2.35, head: -0.04, backView: 0 },
  // High backlift on release
  backlift: { crouch: 0.42, lean: 0.18, shiftX: -1, front: [4, 0], back: [-4, 0], hands: [13, -34], bat: -2.65, head: -0.06, backView: 0 },
  // Scenario 2: Forward defense — front foot stride, vertical bat deadening the ball
  defend: { crouch: 0.64, lean: 0.34, shiftX: 5, front: [16, 2], back: [-9, -2], hands: [18, -13], bat: -0.34, head: -0.18, backView: 0 },
  // 2. Loft Off - Straight Drive: 3/4 back view showing "8", arms & bat finishing straight UP
  driveI: { crouch: 0.48, lean: 0.22, shiftX: 3, front: [14, 2], back: [-8, -2], hands: [16, -18], bat: -0.9, head: -0.1, backView: 0.5 },
  driveF: { crouch: 0.2, lean: 0.05, shiftX: 2, front: [11, 2], back: [-10, -4], hands: [9, -43], bat: -3.02, head: -0.06, backView: 1 },
  // 5. Loft On - Straight Drive: tall follow-through overhead, back foot up on toe
  loftI: { crouch: 0.46, lean: 0.18, shiftX: 3, front: [13, 2], back: [-8, -2], hands: [14, -22], bat: -1.15, head: -0.08, backView: 0.55 },
  loftF: { crouch: 0.14, lean: 0.02, shiftX: 2, front: [10, 2], back: [-10, -5], hands: [6, -46], bat: -2.92, head: -0.06, backView: 1 },
  // 1. Loft Off - Left (Pull Shot): balanced open stance, bat finishing UP-LEFT
  pullI: { crouch: 0.44, lean: 0.04, shiftX: -5, front: [4, -1], back: [-6, 0], hands: [10, -28], bat: -1.65, head: -0.04, backView: 0.55 },
  pullF: { crouch: 0.24, lean: -0.14, shiftX: -7, front: [2, -1], back: [-8, -1], hands: [-18, -38], bat: -3.72, head: 0.02, backView: 1 },
  // 4. Loft On - Left (On-Drive): lifted follow-through UP-LEFT, back foot on toe
  onDriveI: { crouch: 0.42, lean: 0.02, shiftX: -4, front: [5, -1], back: [-7, -1], hands: [10, -28], bat: -1.75, head: -0.04, backView: 0.6 },
  onDriveF: { crouch: 0.18, lean: -0.16, shiftX: -6, front: [3, -1], back: [-9, -4], hands: [-20, -42], bat: -3.82, head: 0.02, backView: 1 },
  // 3. Loft Off - Right (Cover Drive): front foot stride, high UP-RIGHT follow-through
  coverI: { crouch: 0.56, lean: 0.28, shiftX: 6, front: [16, 2], back: [-9, -2], hands: [20, -16], bat: -0.95, head: -0.14, backView: 0.35 },
  coverF: { crouch: 0.32, lean: 0.14, shiftX: 6, front: [15, 2], back: [-12, -4], hands: [21, -39], bat: -2.62, head: -0.08, backView: 0.72 },
  // 6. Loft On - Right (Off-Drive): high UP-RIGHT follow-through, back heel lifted
  offDriveI: { crouch: 0.48, lean: 0.22, shiftX: 5, front: [15, 2], back: [-9, -2], hands: [20, -20], bat: -1.15, head: -0.1, backView: 0.45 },
  offDriveF: { crouch: 0.22, lean: 0.08, shiftX: 5, front: [13, 2], back: [-12, -5], hands: [20, -42], bat: -2.72, head: -0.08, backView: 0.85 },
  // Scenario 4: Leave — upright 3/4 back view ("8" visible), bat tucked up-left, head watching ball pass
  leave: { crouch: 0.2, lean: 0.04, shiftX: -2, front: [3, 0], back: [-5, 0], hands: [-14, -34], bat: -3.9, head: -0.04, backView: 1 },
  // Celebrations & out
  celebrate: { crouch: 0.08, lean: -0.04, shiftX: 0, front: [5, 0], back: [-5, 0], hands: [8, -58], bat: -2.95, head: -0.1, backView: 0.5 },
  sad: { crouch: 0.34, lean: 0.32, shiftX: -2, front: [2, 0], back: [-2, 0], hands: [10, 4], bat: 0.32, head: 0.3, backView: 0.2 },
};

function mix(a, b, k) {
  return {
    crouch: lerp(a.crouch, b.crouch, k),
    lean: lerp(a.lean, b.lean, k),
    shiftX: lerp(a.shiftX ?? 0, b.shiftX ?? 0, k),
    front: [lerp(a.front[0], b.front[0], k), lerp(a.front[1], b.front[1], k)],
    back: [lerp(a.back[0], b.back[0], k), lerp(a.back[1], b.back[1], k)],
    hands: [lerp(a.hands[0], b.hands[0], k), lerp(a.hands[1], b.hands[1], k)],
    bat: lerp(a.bat, b.bat, k),
    head: lerp(a.head, b.head, k),
    backView: lerp(a.backView ?? 0, b.backView ?? 0, k),
    bounce: lerp(a.bounce ?? 0, b.bounce ?? 0, k),
  };
}

function shotKeys(s) {
  if (s.shotType === "defend") return [P.defend, P.defend];
  if (s.shotType === "loft") {
    if (s.aim === "left") return [P.onDriveI, P.onDriveF];
    if (s.aim === "right") return [P.offDriveI, P.offDriveF];
    return [P.loftI, P.loftF];
  }
  if (s.aim === "left") return [P.pullI, P.pullF];
  if (s.aim === "right") return [P.coverI, P.coverF];
  return [P.driveI, P.driveF];
}

/** The pose the batter is aiming for this frame. */
function targetPose(s, t) {
  const d = s.delivery;
  const kind = s.result?.kind;
  const swingDur = s.shotType === "loft" ? 340 : s.shotType === "defend" ? 240 : 300;
  const sk = (t - s.swingT) / swingDur;

  if (sk >= 0 && sk < 1) {
    const [imp, fin] = shotKeys(s);
    const start = s.preSwing ?? P.backlift;
    if (s.shotType === "defend") return [mix(start, imp, easeOut(clamp(sk / 0.2))), true, sk];
    if (sk < 0.16) return [mix(start, imp, easeOut(sk / 0.16)), true, sk];
    if (sk < 0.72) return [mix(imp, fin, easeOut((sk - 0.16) / 0.56)), true, sk];
    return [fin, true, sk];
  }

  const after = (s.phase === "shot" || s.phase === "after") && s.result;
  if (after && (kind === "six" || kind === "four") && t - s.swingT > 640) {
    return [
      {
        ...P.celebrate,
        bat: P.celebrate.bat + Math.sin(t / 130) * 0.14,
        bounce: Math.abs(Math.sin(t / 130)) * (kind === "six" ? 7 : 4),
      },
      false,
      -1,
    ];
  }
  if (s.phase === "after" && s.result?.out) return [P.sad, false, -1];
  if (after && s.tapped) return [shotKeys(s)[1], false, -1];

  const tapWave = Math.pow(Math.max(0, Math.sin(t / 260)), 2);
  const breathe = Math.sin(t / 440);
  const tap = {
    ...P.stance,
    crouch: P.stance.crouch + breathe * 0.02 + tapWave * 0.025,
    hands: [P.stance.hands[0] + tapWave * 1.2, P.stance.hands[1] - tapWave * 2],
    bat: P.stance.bat - tapWave * 0.09,
    head: P.stance.head + breathe * 0.015,
  };

  if (s.phase === "runup" && d) {
    const rk = clamp((t - s.t0) / (d.runup ?? 950));
    if (rk > 0.45) {
      const q = easeInOut((rk - 0.45) / 0.55);
      const p = mix(tap, P.ready, q);
      s.preSwing = p;
      return [p, false, -1];
    }
  }

  if (s.phase === "flight" && d) {
    if (s.pending && !s.tapped) {
      const [imp] = shotKeys({ aim: s.pending.aim, shotType: s.shotType });
      const q = clamp((t - s.pending.at) / 75);
      const p = mix(P.backlift, imp, easeOut(q) * 0.55);
      s.preSwing = p;
      return [p, true, -1];
    }
    const u = (t - s.release) / d.travel;
    if (!s.tapped && u > 1.0 && !d.onStumps) return [mix(P.backlift, P.leave, easeOut(clamp((u - 1) * 4))), true, -1];
    const p = mix(P.ready, P.backlift, easeInOut(clamp(u / 0.6)));
    s.preSwing = p;
    return [p, true, -1];
  }
  s.preSwing = null;
  return [tap, false, -1];
}

function batterPose(s, t) {
  const [target, exact, sk] = targetPose(s, t);
  if (exact || !s.batPose) s.batPose = target;
  else s.batPose = mix(s.batPose, target, 0.22);
  return { pose: s.batPose, sk };
}

export function drawBatter(g, cx, s, t, colors, bat, kit = {}, opts = {}) {
  const charScale = opts.scale ?? 1;
  const footY = opts.footY ?? 764;
  const baseX = cx - (opts.offsetX ?? 50);
  const helmet = kit.helmet ?? colors.primary;
  const helmetStripe = kit.stripe ?? colors.secondary;
  const gloves = kit.gloves ?? colors.secondary;
  const pads = kit.pads ?? "#FFFFFF";
  const padLines = kit.padLines ?? "#D9DCE8";
  const { pose: p, sk } = batterPose(s, t);
  const bounce = p.bounce ?? 0;

  g.save();
  g.translate(baseX, footY);
  g.scale(charScale, charScale);

  const shiftX = p.shiftX ?? 0;
  const lift = bounce * 0.65;
  const backFootX = -9 + p.back[0];
  const backFootY = -3 + p.back[1] - lift;
  const frontFootX = 10 + p.front[0];
  const frontFootY = 2 + p.front[1] - lift;

  const hipX = -4 + shiftX;
  const hipY = -50 + p.crouch * 6 - bounce;
  const TORSO = 39;
  const shX = hipX + Math.sin(p.lean) * TORSO;
  const shY = hipY - Math.cos(p.lean) * TORSO;

  // Ground shadow
  g.globalAlpha = 0.28;
  g.fillStyle = INK;
  g.beginPath();
  g.ellipse(shiftX * 0.5 + 3, 4, 26 - bounce * 0.4, 7, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;

  // Legs back-to-front; both knees bend FORWARD (+x -> dir = -1 in joint)
  const legs = [
    { hx: hipX - 2, hy: hipY, fx: backFootX, fy: backFootY },
    { hx: hipX + 3, hy: hipY + 1, fx: frontFootX, fy: frontFootY },
  ];
  for (const leg of legs) {
    const [kx, ky] = joint(leg.hx, leg.hy, leg.fx, leg.fy - 4, 26, 26, -1);
    // Thigh (trousers)
    limb(g, leg.hx, leg.hy, kx, ky, kx, ky, 12.5, INK);
    limb(g, leg.hx, leg.hy, kx, ky, kx, ky, 9, "#F2F3F8");
    // Shin (batting pad)
    limb(g, kx, ky, kx, ky, leg.fx, leg.fy - 5, 14.5, INK);
    limb(g, kx, ky, kx, ky, leg.fx, leg.fy - 5, 10.5, pads);
    g.strokeStyle = padLines;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(kx + 1.5, ky + 4);
    g.lineTo(leg.fx + 1.5, leg.fy - 8);
    g.stroke();
    // Knee roll
    g.fillStyle = pads;
    g.strokeStyle = INK;
    g.lineWidth = 1.6;
    g.beginPath();
    g.ellipse(kx + 1, ky, 5.8, 4, 0.2, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // Shoe pointing right (lifts onto toe when trailing foot elevates)
    const toeTilt = leg.fy < -1.5 ? -0.34 : 0.05;
    g.fillStyle = colors.primary;
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(leg.fx + 3, leg.fy - 1, 9, 4.2, toeTilt, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  // Arms setup
  const hx = hipX + p.hands[0];
  const hy = hipY + p.hands[1] - bounce * 0.3;
  const ca = Math.cos(p.lean);
  const sa = Math.sin(p.lean);
  const isBackView = (p.backView ?? 0) > 0.55;

  // Far arm (behind torso)
  const farSx = shX + 5 * ca;
  const farSy = shY + 5 * sa;
  const [farEx, farEy] = joint(farSx, farSy, hx + 2, hy, 18, 17, 1);
  limb(g, farSx, farSy, farEx, farEy, hx + 2, hy, 8.2, INK);
  limb(g, farSx, farSy, farEx, farEy, hx + 2, hy, 5.8, colors.primary);

  // If 3/4 back-view (follow-through or leave), bat & hands sit in front of torso, else bat behind near arm
  // Torso
  g.save();
  g.translate(hipX, hipY);
  g.rotate(p.lean);
  g.beginPath();
  g.moveTo(-10, 3);
  g.lineTo(9, 3);
  g.quadraticCurveTo(14.5, -TORSO * 0.55, 13.5, -TORSO + 5);
  g.quadraticCurveTo(0, -TORSO - 3, -13.5, -TORSO + 6);
  g.quadraticCurveTo(-15, -TORSO * 0.5, -10, 3);
  g.closePath();
  g.fillStyle = colors.primary;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2.4;
  g.stroke();
  g.fillStyle = colors.secondary;
  g.fillRect(-10, -TORSO + 9, 21, 5);
  // Show crisp jersey number "8" on back view (Scenario 3 & 4)
  if (isBackView) {
    g.fillStyle = "#FFFFFF";
    g.font = "italic 900 13px Nunito, sans-serif";
    g.textAlign = "center";
    g.fillText("8", -1, -9);
    g.textAlign = "left";
  }
  g.restore();

  // Crisp directional double-arc swing swoosh during active swing
  if (sk >= 0.08 && sk <= 0.88 && s.shotType !== "defend") {
    const aAlpha = Math.sin(clamp((sk - 0.08) / 0.8) * Math.PI) * 0.68;
    const isBig = s.result?.kind === "six" || s.result?.kind === "four" || s.delivery?.superBall;
    const swCol = s.delivery?.superBall ? "#FFE066" : isBig ? "#FFFFFF" : "rgba(255,255,255,0.85)";
    const [a0, a1] =
      s.aim === "left" ? [Math.PI * 0.92, Math.PI * 1.68] :
      s.aim === "straight" ? [-Math.PI * 0.86, -Math.PI * 0.14] :
      [-Math.PI * 0.38, Math.PI * 0.42];
    g.save();
    g.translate(hx, hy);
    g.globalAlpha = aAlpha;
    g.strokeStyle = swCol;
    g.lineCap = "round";
    g.lineWidth = isBig ? 4.5 : 3;
    g.beginPath();
    g.arc(0, 0, 44, a0, a1);
    g.stroke();
    g.lineWidth = isBig ? 2.5 : 1.8;
    g.beginPath();
    g.arc(0, 0, 34, a0 + 0.16, a1 - 0.16);
    g.stroke();
    g.restore();
    g.globalAlpha = 1;
  }

  // Bat + near arm
  drawBat(g, hx, hy, p.bat, bat, t);
  const nearSx = shX - 6 * ca;
  const nearSy = shY - 6 * sa;
  const [nearEx, nearEy] = joint(nearSx, nearSy, hx - 1, hy, 18, 17, 1);
  limb(g, nearSx, nearSy, nearEx, nearEy, hx - 1, hy, 8.2, INK);
  limb(g, nearSx, nearSy, nearEx, nearEy, hx - 1, hy, 5.8, colors.primary);

  // Padded batting gloves
  g.fillStyle = gloves;
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(hx - 1.5, hy + 1, 5.2, 0, Math.PI * 2);
  g.arc(hx + 2, hy - 1.5, 5.2, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Helmet in 3/4 profile facing right toward the pitch with visor peak & faceguard grille
  const hdx = shX + Math.sin(p.lean + p.head * 0.5) * 12.5 + 2;
  const hdy = shY - Math.cos(p.lean + p.head * 0.5) * 12.5;
  g.fillStyle = SKIN_SHADE;
  g.beginPath();
  g.arc(hdx + 4, hdy + 3.5, 6, -0.4, Math.PI * 0.7);
  g.fill();
  g.beginPath();
  g.arc(hdx, hdy, 11.8, Math.PI * 0.55, Math.PI * 2.02);
  g.quadraticCurveTo(hdx + 2, hdy + 8, hdx - 4, hdy + 11.2);
  g.closePath();
  g.fillStyle = helmet;
  g.fill();
  if (kit.flames) {
    g.fillStyle = "#FFB52E";
    g.beginPath();
    g.moveTo(hdx - 10, hdy + 4);
    for (let i = 0; i <= 4; i++) g.lineTo(hdx - 10 + i * 4.5, hdy + (i % 2 ? -7 : 1) + Math.sin(t / 120 + i) * 1.5);
    g.lineTo(hdx + 8, hdy + 4);
    g.closePath();
    g.fill();
  }
  if (kit.shine) {
    const gx = Math.sin(t / 700) * 4;
    g.fillStyle = "rgba(255,255,255,0.7)";
    g.beginPath();
    g.ellipse(hdx - 2 + gx, hdy - 5, 3.5, 2, -0.4, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = INK;
  g.lineWidth = 2.4;
  g.stroke();
  g.beginPath();
  g.arc(hdx, hdy, 11.6, Math.PI * 1.15, Math.PI * 1.85);
  g.strokeStyle = helmetStripe;
  g.lineWidth = 3;
  g.stroke();
  // Peak + grille
  g.fillStyle = helmet;
  g.strokeStyle = INK;
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(hdx + 8, hdy - 3);
  g.lineTo(hdx + 15.5, hdy - 0.5);
  g.lineTo(hdx + 9, hdy + 1.5);
  g.closePath();
  g.fill();
  g.stroke();
  g.strokeStyle = "#2A2F4D";
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(hdx + 12.5, hdy + 0.5);
  g.quadraticCurveTo(hdx + 13, hdy + 8, hdx + 5, hdy + 10.5);
  g.moveTo(hdx + 6, hdy + 5);
  g.lineTo(hdx + 12, hdy + 4.5);
  g.stroke();
  g.fillStyle = INK;
  g.fillRect(hdx - 8, hdy + 8, 9, 3);

  g.restore();
}

function drawBat(g, hx, hy, ang, bat, t) {
  g.save();
  g.translate(hx, hy);
  g.rotate(ang);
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
  g.lineWidth = 2.4;
  g.stroke();
  g.strokeStyle = bat.stripe;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, 14);
  g.lineTo(0, 50);
  g.stroke();
  if (bat.stars) {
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
export function drawBowler(g, cx, s, colors, depthScale) {
  const t = s.clock;
  const d = s.delivery;
  const spin = d?.bowler === "spin";
  const runup = d?.runup ?? 950;
  let k = 1;
  let ft = -1;
  if (s.phase === "runup") k = clamp((t - s.t0) / runup);
  else if (s.phase === "flight" || s.phase === "shot" || s.phase === "after") ft = t - s.release;

  const relSide = (d?.startX ?? 18) >= 0 ? 1 : -1;
  const relX = (d?.startX ?? 18) - relSide * 6;
  let y;
  let x;
  if (s.phase === "runup") {
    const startY = spin ? 232 : 210;
    const endY = 264;
    const prog = Math.min(1, k / 0.88);
    y = lerp(startY, endY, spin ? easeInOut(prog) : prog * prog * 0.35 + prog * 0.65);
    x = cx + lerp(relX + relSide * (spin ? 10 : 20), relX, k);
  } else if (ft >= 0) {
    const f = clamp(ft / 650);
    y = 264 + easeOut(f) * 14;
    x = cx + relX - relSide * easeOut(f) * 10;
  } else {
    y = 264;
    x = cx + relX;
  }

  const runEnd = spin ? 0.66 : 0.68;
  const gatherEnd = spin ? 0.82 : 0.84;
  let jump = 0;
  let stride = 0;
  let leftArm = 0.35;
  let bowlArm = 0.35;
  let bowlBend = 0.35;
  let leftBend = 0.45;
  let lean = 0;
  let torsoSquash = 1;

  if (s.phase === "runup") {
    if (k < runEnd) {
      const cyc = t / (spin ? 125 : 82);
      stride = Math.sin(cyc) * (spin ? 6 : 11);
      leftArm = 0.45 + Math.sin(cyc) * (spin ? 0.5 : 0.85);
      bowlArm = 0.45 - Math.sin(cyc) * (spin ? 0.5 : 0.85);
      bowlBend = 0.65;
      leftBend = 0.65;
      jump = Math.abs(Math.cos(cyc)) * (spin ? 1.5 : 3);
      lean = spin ? 0.06 : 0.14;
    } else if (k < gatherEnd) {
      const q = (k - runEnd) / (gatherEnd - runEnd);
      const eq = easeInOut(q);
      jump = Math.sin(q * Math.PI) * (spin ? 6 : 14);
      leftArm = lerp(0.5, 2.85, eq);
      bowlArm = lerp(0.5, 1.35, eq);
      bowlBend = lerp(0.65, spin ? 0.95 : 0.55, eq);
      leftBend = lerp(0.65, 0.25, eq);
      stride = lerp(stride, -8, eq);
      lean = lerp(0.1, -0.1, eq);
      torsoSquash = lerp(1, 0.78, Math.sin(q * Math.PI));
    } else {
      const q = (k - gatherEnd) / (1 - gatherEnd);
      const eq = easeInOut(q);
      jump = (1 - eq) * (spin ? 2 : 5);
      leftArm = lerp(2.85, -0.35, easeOut(q));
      bowlArm = lerp(1.35, -Math.PI + 0.12, eq);
      bowlBend = lerp(spin ? 0.95 : 0.55, spin ? 0.35 : 0.12, easeOut(q));
      leftBend = lerp(0.25, 0.8, easeOut(q));
      stride = lerp(-8, spin ? 8 : 13, easeOut(q));
      lean = lerp(-0.1, -0.22, easeOut(q));
      torsoSquash = lerp(0.84, 1, q);
    }
  } else if (ft >= 0 && ft < 750) {
    const q = clamp(ft / (spin ? 360 : 250));
    const eq = easeOut(q);
    bowlArm = lerp(-Math.PI + 0.12, -0.55, eq);
    leftArm = lerp(-0.35, 0.25, eq);
    bowlBend = lerp(0.15, 0.55, eq);
    leftBend = 0.55;
    lean = lerp(-0.22, -0.32, eq) * (1 - clamp((ft - 380) / 370));
    const walk = clamp(ft / 650);
    stride = Math.sin(walk * Math.PI * 2.2) * 7 * (1 - walk);
  }

  const sc = depthScale(y + 40) * 2.15;
  g.save();
  g.translate(x, y - jump);
  g.scale(sc, sc);

  g.globalAlpha = 0.28;
  g.fillStyle = INK;
  g.beginPath();
  g.ellipse(0, 40 + jump / sc, Math.max(7, 14 - jump * 0.28), 5, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;

  g.rotate(lean);

  const lFootX = -6 - stride * 0.85;
  const rFootX = 6 + stride * 0.85;
  const lFootY = 39 - Math.max(0, -stride) * 0.35;
  const rFootY = 39 - Math.max(0, stride) * 0.35;
  const [lkx, lky] = joint(-4, 24, lFootX, lFootY, 9, 9, 1);
  const [rkx, rky] = joint(4, 24, rFootX, rFootY, 9, 9, -1);
  limb(g, -4, 24, lkx, lky, lFootX, lFootY, 5, INK);
  limb(g, -4, 24, lkx, lky, lFootX, lFootY, 3.5, "#FFFFFF");
  limb(g, 4, 24, rkx, rky, rFootX, rFootY, 5, INK);
  limb(g, 4, 24, rkx, rky, rFootX, rFootY, 3.5, "#FFFFFF");

  const tw = 10 * torsoSquash;
  rr(g, -tw, 6, tw * 2, 20, 7);
  g.fillStyle = colors.primary;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = colors.secondary;
  g.fillRect(-tw + 1, 13, tw * 2 - 2, 4);

  const drawArm = (sx, ang, bend, holdBall) => {
    const side = sx < 0 ? -1 : 1;
    const ex = sx + Math.sin(ang) * 8.5 * side;
    const ey = 10 + Math.cos(ang) * 8.5;
    const handAng = ang - bend * side;
    const hx = ex + Math.sin(handAng) * 8.5 * side;
    const hy = ey + Math.cos(handAng) * 8.5;
    limb(g, sx, 10, ex, ey, hx, hy, 5.2, INK);
    limb(g, sx, 10, ex, ey, hx, hy, 3.6, SKIN);
    if (holdBall) {
      g.fillStyle = d?.superBall ? "#FFB52E" : "#E8364F";
      g.beginPath();
      g.arc(hx, hy, 4.4, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#fff";
      g.lineWidth = 1.2;
      g.stroke();
    }
  };

  const armSide = relSide >= 0 ? 1 : -1;
  drawArm(-8 * armSide * torsoSquash, leftArm, leftBend, false);
  drawArm(8 * armSide * torsoSquash, bowlArm, bowlBend, s.phase === "runup" || s.phase === "idle");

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
