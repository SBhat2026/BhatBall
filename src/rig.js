import * as THREE from 'three';
import { PLAYER } from './config.js';

// Tapered training kit and articulated football rig. Materials share the
// stadium lights, with a little ambient fill to keep dark kits readable.
const HAIR_COLORS = ['#2e2a28', '#4a3826', '#7a5a38', '#c9b18a', '#5a5f6b'];
const numberTexCache = new Map();
const kitTexCache = new Map();
const nameTexCache = new Map();

function nameTexture(name) {
  if (nameTexCache.has(name)) return nameTexCache.get(name);
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext('2d');
  ctx.font = '700 30px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#3a3f4ccc';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.strokeText(name, 128, 34);
  ctx.fillStyle = '#f6f7fa';
  ctx.fillText(name, 128, 34);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  nameTexCache.set(name, tex);
  return tex;
}

const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

function numberTexture(n, ink) {
  const key = `${n}|${ink}`;
  if (numberTexCache.has(key)) return numberTexCache.get(key);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = ink;
  ctx.font = '900 92px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(n), 64, 70);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  numberTexCache.set(key, tex);
  return tex;
}

// torso pattern painted onto a small wrapped canvas (headless-safe: falls back to plain)
function kitTexture(base, pat, pat2) {
  const key = `${base}|${pat}|${pat2}`;
  if (kitTexCache.has(key)) return kitTexCache.get(key);
  const S = 192;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = pat2;
  if (pat === 'stripes') {
    for (let x = 0; x < S; x += S / 4) ctx.fillRect(x, 0, S / 8, S);
  } else if (pat === 'hoops') {
    for (let y = 0; y < S; y += S / 4) ctx.fillRect(0, y, S, S / 8);
  } else if (pat === 'checkers') {
    const s = S / 6;
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) {
      if ((x + y) % 2 === 0) ctx.fillRect(x * s, y * s, s, s);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  kitTexCache.set(key, tex);
  return tex;
}

export function buildRig(kit, skinTone, isGK, opts = {}) {
  const shirt = isGK ? kit.gk : kit.shirt;
  const sleeve = isGK ? kit.gk : kit.sleeve;
  const shorts = isGK ? '#5c6478' : kit.shorts;
  const socks = isGK ? '#5c6478' : (kit.socks ?? kit.shorts);
  const canPaint = typeof document !== 'undefined';

  const mat = (c) => new THREE.MeshStandardMaterial({
    color: c, roughness: 0.95, metalness: 0, flatShading: false,
  });
  const g = new THREE.Group();
  const add = (geo, m, x, y, z, parent = g) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const torsoMat = (!isGK && kit.pat && canPaint)
    ? new THREE.MeshStandardMaterial({
        map: kitTexture(kit.shirt, kit.pat, kit.pat2), roughness: 0.95, metalness: 0, flatShading: false,
      })
    : mat(shirt);
  const profile = [[.205,-.27],[.195,-.18],[.233,.10],[.245,.18],[.175,.245],[.096,.265]];
  const jersey = new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),12);
  jersey.scale(1,1,.68);
  const torso = add(jersey,torsoMat,0,1.23,0);
  add(new THREE.CylinderGeometry(.19,.222,.19,12),mat(shorts),0,.91,0).scale.z=.74;
  add(new THREE.CylinderGeometry(.081,.096,.15,10),mat(skinTone),0,1.51,0);
  add(new THREE.SphereGeometry(.148,14,10),mat(skinTone),0,1.675,.02).scale.set(.91,1.17,1);
  const eyes = mat('#33232b');
  for (const side of [-1,1]) {
    add(new THREE.SphereGeometry(.014,6,4),eyes,side*.056,1.676,.156).scale.y=1.2;
  }
  add(new THREE.TorusGeometry(.106,.014,5,16),mat(sleeve),0,1.485,0).rotation.x=Math.PI/2;

  // small chest crest, trim-colored so the kit reads less flat
  if (!isGK) {
    const trim = kit.sleeve !== kit.shirt ? kit.sleeve : (kit.socks ?? kit.shorts);
    add(new THREE.BoxGeometry(0.052, 0.062, 0.012), mat(trim), 0.095, 1.327, 0.146);
  }

  // shirt number on the back (rig faces +z, so back is -z); ink flips on dark shirts
  if (opts.number != null && canPaint) {
    const ink = luminance(shirt) > 0.55 ? '#4a4f5c' : '#f2f3f5';
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.224, 0.244),
      new THREE.MeshBasicMaterial({ map: numberTexture(opts.number, ink), transparent: true }),
    );
    plate.position.set(0, 1.255, -0.15);
    plate.rotation.y = Math.PI;
    g.add(plate);
  }

  // Deterministic silhouettes keep both players' views and replays in sync.
  const style = opts.hairStyle ?? [...(opts.name || 'Player')].reduce((n,c)=>(n+c.charCodeAt(0))%6,0);
  const hairC = mat(opts.hairColor ?? HAIR_COLORS[style%HAIR_COLORS.length]);
  if (style) {
    const crown=add(new THREE.SphereGeometry(.148,12,7,0,Math.PI*2,0,1.53),hairC,0,1.73,.006);
    crown.scale.set(style===2 ? 1.2 : .98, [.8,.88,1.27,.92,.69,1.04][style],1.07);
    crown.rotation.x=-.2;
    if (style===3) add(new THREE.SphereGeometry(.081,8,6),hairC,0,1.813,-.126);
    if (style===5) crown.rotation.z=.25;
  }

  // two-segment limb: hip/shoulder pivot + knee/elbow pivot
  const mkLimb = (x, y, w, upLen, loLen, upColor, loColor, footColor) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    g.add(pivot);
    const leg = !!footColor;
    const taper = (r1,r2,h) => new THREE.CylinderGeometry(r1,r2,h,8);
    add(taper(w*.55,w*.40,upLen+.02),mat(upColor),0,-upLen/2,0,pivot);
    if (leg) add(taper(.109,.105,.169),mat(shorts),0,-.07,0,pivot);
    const joint = new THREE.Group();
    joint.position.y = -upLen;
    pivot.add(joint);
    add(taper(w*.445,w*.27,loLen+.02),mat(loColor),0,-loLen/2,0,joint);
    if (leg) {
      add(taper(.083,.08,.038),mat(sleeve),0,-.042,0,joint);
      add(new THREE.SphereGeometry(.092,9,6),mat(footColor),0,-loLen-.019,.049,joint).scale.set(.83,.66,1.62);
    } else {
      add(new THREE.SphereGeometry(.054,7,5),mat(isGK?'#eeffcc':skinTone),0,-loLen-.038,0,joint).scale.y=1.32;
    }
    pivot.joint = joint;
    return pivot;
  };

  // legs: skin thigh, sock shin, dark boot · arms: short sleeves (skin forearm), GK long sleeves
  const legL = mkLimb(-0.11, 0.89, 0.18, 0.412, 0.4, skinTone, socks, '#262039');
  const legR = mkLimb(0.11, 0.89, 0.18, 0.412, 0.4, skinTone, socks, '#262039');
  const armL = mkLimb(-0.26, 1.403, 0.137, 0.295, 0.27, sleeve, isGK ? sleeve : skinTone);
  const armR = mkLimb(0.26, 1.403, 0.137, 0.295, 0.27, sleeve, isGK ? sleeve : skinTone);

  if (opts.captain) add(new THREE.BoxGeometry(0.15, 0.09, 0.15), mat('#f0c890'), 0, -0.14, 0, armL);

  // floating name tag above the head (billboard sprite, subtle);
  // counter-scaled so tag legibility doesn't shrink with the rig
  if (opts.name && canPaint) {
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({
      map: nameTexture(opts.name), transparent: true, opacity: 0.96, depthWrite: false,
    }));
    tag.scale.set(2.65 / (PLAYER.vis ?? 1), 0.67 / (PLAYER.vis ?? 1), 1);
    tag.position.set(0, 2.32, 0);
    tag.name = 'nameplate';
    tag.renderOrder = 5;
    g.add(tag);
  }

  g.scale.setScalar(PLAYER.vis ?? 1);

  return {
    group: g, torso,
    legL, legR, armL, armR,
    kneeL: legL.joint, kneeR: legR.joint,
    elbL: armL.joint, elbR: armR.joint,
    phase: Math.random() * 6.28,
    idleT: Math.random() * 6.28, // breathing / idle sway clock
    bicycleT: 0,  // 1.05s three-phase backflip
    slideT: 0,    // slide tackle
    flickT: 0,    // rainbow flick: drag up the calf, heel it overhead
    touchT: 0,    // dribble knock-on toe tap
    touchFoot: 1, // which foot taps (alternates)
    carrying: false, // close-control stride while on the ball
    finesseT: 0,  // curled-shot follow-through
    kickT: 0,     // standard strike: plant + leg swings through
    headT: 0,     // header: leap, arch back, snap forward to nod the ball
    chipT: 0,     // scooped lob: toe under the ball, lean back
    throwT: 0,    // throw-in release: arms whip overhead → forward
    diveT: 0,     // GK dive; diveDir = ±1 lateral side
    diveDir: 1,
    holdBall: false, // throw-in stance: ball held two-handed overhead
  };
}

// Decal a custom face texture onto the FRONT (+z) of the head. Idempotent:
// re-calling swaps the texture on the existing plane. MeshBasic so the face
// reads clearly regardless of pitch lighting. Used for multiplayer avatars.
export function setFace(rig, texture) {
  if (!rig?.group || !texture) return;
  if (!rig._face) {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.23, 0.26),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
    );
    plane.position.set(0, 1.68, 0.17);
    plane.renderOrder = 4;
    rig.group.add(plane);
    rig._face = plane;
  } else {
    rig._face.material.map = texture;
    rig._face.material.needsUpdate = true;
  }
}

const TAU = Math.PI * 2;

export function animateRig(rig, speed, dt) {
  const g = rig.group;
  rig.idleT += dt;
  rig.armL.rotation.z = rig.armR.rotation.z = 0;

  // --- bicycle kick: crouch -> backflip strike -> land & recover ---
  if (rig.bicycleT > 0) {
    rig.bicycleT = Math.max(0, rig.bicycleT - dt);
    const t = 1.05 - rig.bicycleT;
    if (t < 0.15) {                    // 1. crouch, lean back
      const q = t / 0.15;
      g.rotation.x = -0.35 * q;
      g.position.y = -0.16 * q;
      rig.legL.rotation.x = 0.5 * q; rig.legR.rotation.x = 0.5 * q;
      rig.kneeL.rotation.x = -0.9 * q; rig.kneeR.rotation.x = -0.9 * q;
      rig.armL.rotation.x = -1.2 * q; rig.armR.rotation.x = -1.2 * q;
    } else if (t < 0.55) {             // 2. launch, scissor, full backflip
      const q = (t - 0.15) / 0.4;
      g.rotation.x = -0.35 - q * (TAU - 0.35);
      g.position.y = Math.sin(q * Math.PI) * 1.05 - 0.05;
      const s = Math.sin(q * Math.PI);
      rig.legL.rotation.x = -2.3 * s;
      rig.legR.rotation.x = 1.7 * Math.sin(q * Math.PI + 0.6);
      rig.kneeL.rotation.x = -0.4 * s; rig.kneeR.rotation.x = -0.7 * (1 - s);
      rig.armL.rotation.z = -1.1 * s; rig.armR.rotation.z = 1.1 * s;
    } else {                           // 3. land on the grass, roll up
      const q = (t - 0.55) / 0.5;
      g.rotation.x = -TAU - 0.3 * Math.sin(q * Math.PI) + TAU; // settle around 0 with a small rock
      g.position.y = -0.25 * (1 - q);
      rig.legL.rotation.x = -0.6 * (1 - q); rig.legR.rotation.x = 0.4 * (1 - q);
      rig.kneeL.rotation.x = -0.5 * (1 - q); rig.kneeR.rotation.x = -0.5 * (1 - q);
      rig.armL.rotation.z = -0.5 * (1 - q); rig.armR.rotation.z = 0.5 * (1 - q);
      rig.armL.rotation.x = 0; rig.armR.rotation.x = 0;
    }
    return;
  }

  // --- slide tackle: low lunge, trailing leg folded, arms out ---
  if (rig.slideT > 0) {
    rig.slideT = Math.max(0, rig.slideT - dt);
    g.rotation.x = -1.15;
    g.position.y = -0.35;
    rig.legL.rotation.x = -0.4; rig.legR.rotation.x = 0.9;
    rig.kneeL.rotation.x = -1.2; rig.kneeR.rotation.x = -0.1;
    rig.armL.rotation.z = -1.2; rig.armR.rotation.z = 1.2;
    return;
  }

  // --- GK dive: launch sideways, arms stretched, roll back up ---
  if (rig.diveT > 0) {
    rig.diveT = Math.max(0, rig.diveT - dt);
    const q = 1 - rig.diveT / 0.62;
    const s = Math.sin(q * Math.PI);           // out and back
    const d = rig.diveDir || 1;
    g.rotation.z = -d * 1.35 * s;
    g.rotation.x = 0;
    g.position.y = 0.28 * Math.sin(Math.min(1, q * 1.6) * Math.PI) - 0.22 * s;
    rig.armL.rotation.z = d * 2.5 * s; rig.armR.rotation.z = d * 2.5 * s;
    rig.armL.rotation.x = 0; rig.armR.rotation.x = 0;
    rig.legL.rotation.x = 0.25 * s; rig.legR.rotation.x = -0.2 * s;
    rig.kneeL.rotation.x = -0.5 * s; rig.kneeR.rotation.x = -0.3 * s;
    if (rig.diveT <= 0) { g.rotation.z = 0; rig.armL.rotation.z = 0; rig.armR.rotation.z = 0; }
    return;
  }

  // --- header: spring off the turf, arch back, then whip forward to nod it ---
  if (rig.headT > 0) {
    rig.headT = Math.max(0, rig.headT - dt);
    const q = 1 - rig.headT / 0.42;
    const jump = Math.sin(q * Math.PI);                 // up and back down
    const nod = Math.sin(Math.min(1, q * 1.35) * Math.PI / 2); // arch → snap through contact
    g.position.y = 0.5 * jump;
    g.rotation.x = 0.28 - 0.62 * nod;                   // lean back, then head drives forward
    g.rotation.z = 0;
    rig.legL.rotation.x = -0.55 * jump; rig.legR.rotation.x = 0.45 * jump; // legs tuck & trail
    rig.kneeL.rotation.x = -0.8 * jump; rig.kneeR.rotation.x = -0.6 * jump;
    rig.armL.rotation.x = -1.1 * jump; rig.armR.rotation.x = -1.1 * jump;  // arms up for lift/balance
    rig.armL.rotation.z = -0.5 * jump; rig.armR.rotation.z = 0.5 * jump;
    rig.elbL.rotation.x = 0.3; rig.elbR.rotation.x = 0.3;
    rig.torso.rotation.x = 0;
    if (rig.headT <= 0) {
      g.position.y = 0; g.rotation.x = 0;
      rig.armL.rotation.z = 0; rig.armR.rotation.z = 0;
    }
    return;
  }

  g.rotation.x = 0;
  g.rotation.z = 0;
  g.position.y = 0;
  rig.torso.rotation.x = 0;
  rig.armL.rotation.z = 0; rig.armR.rotation.z = 0;

  // Side volley. Plant, turn the hips, sweep across, then land.
  if (rig.volleyT > 0) {
    rig.volleyT = Math.max(0, rig.volleyT - dt);
    rig.kickT = 0;
    const q = 1 - rig.volleyT / 0.44;
    const lift = Math.sin(q * Math.PI);
    g.position.y = 0.32 * lift;
    g.rotation.z = 0.68 * lift;
    rig.torso.rotation.y = -0.64 * lift;
    rig.legR.rotation.x = -1.98 * Math.sin(Math.pow(q, 0.7) * Math.PI);
    rig.legR.rotation.z = -0.65 * lift;
    rig.legL.rotation.x = 0.52 * lift;
    rig.kneeL.rotation.x = -0.88 * lift;
    rig.kneeR.rotation.x = -0.2 * lift;
    rig.armL.rotation.z = -1.48 * lift;
    rig.armR.rotation.z = 1.1 * lift;
    return;
  }

  // --- throw-in release: arms whip from overhead to full follow-through ---
  if (rig.throwT > 0) {
    rig.throwT = Math.max(0, rig.throwT - dt);
    const q = 1 - rig.throwT / 0.45;
    const arm = 3.0 - 3.7 * Math.min(1, q * 1.25); // overhead → out front
    rig.armL.rotation.x = arm; rig.armR.rotation.x = arm;
    rig.elbL.rotation.x = 0.5 * (1 - q); rig.elbR.rotation.x = 0.5 * (1 - q);
    g.rotation.x = -0.14 + 0.3 * Math.sin(Math.min(1, q * 1.3) * Math.PI / 2); // arch → snap forward
    rig.legL.rotation.x = -0.2 * q; rig.legR.rotation.x = 0.25 * q;
    if (rig.throwT <= 0) {
      rig.armL.rotation.x = 0; rig.armR.rotation.x = 0;
      rig.elbL.rotation.x = 0; rig.elbR.rotation.x = 0;
      g.rotation.x = 0;
    }
    return;
  }

  // --- throw-in stance: both arms straight up holding the ball, slight arch ---
  if (rig.holdBall) {
    rig.armL.rotation.x = 3.0; rig.armR.rotation.x = 3.0;
    rig.elbL.rotation.x = 0.4; rig.elbR.rotation.x = 0.4;
    g.rotation.x = -0.1;
    rig.legL.rotation.x = 0; rig.legR.rotation.x = 0;
    rig.kneeL.rotation.x = 0; rig.kneeR.rotation.x = 0;
    return;
  }

  // --- rainbow flick: drag the ball up the calf, then heel it over the head ---
  if (rig.flickT > 0) {
    rig.flickT = Math.max(0, rig.flickT - dt);
    const q = 1 - rig.flickT / 0.5;
    if (q < 0.4) {
      // 1. drag: trail leg pins the ball against the calf, body over it
      const w = q / 0.4;
      g.rotation.x = 0.12 * w;                 // lean over the ball
      rig.legR.rotation.x = 0.7 * w;           // trail leg back, toe down
      rig.kneeR.rotation.x = -0.5 * w;
      rig.legL.rotation.x = -0.15 * w;
      rig.kneeL.rotation.x = -0.3 * w;
    } else {
      // 2. flick: hop, heel whips up high behind, head tilts to watch it sail
      const w = (q - 0.4) / 0.6;
      const s = Math.sin(w * Math.PI);
      g.position.y = 0.18 * s;
      g.rotation.x = 0.12 - 0.3 * s;           // arch back under the ball
      rig.legR.rotation.x = 0.7 + 1.3 * s;     // heel arcs up and over
      rig.kneeR.rotation.x = -0.5 - 1.7 * s;   // shin folds hard — heel does the work
      rig.legL.rotation.x = -0.15 - 0.25 * s;
      rig.kneeL.rotation.x = -0.3 * (1 - w);
      rig.armL.rotation.x = -0.9 * s; rig.armR.rotation.x = -0.9 * s; // arms flare for balance
      rig.armL.rotation.z = -0.5 * s; rig.armR.rotation.z = 0.5 * s;
      if (rig.flickT <= 0) {
        g.rotation.x = 0; g.position.y = 0;
        rig.kneeR.rotation.x = 0; rig.kneeL.rotation.x = 0;
        rig.armL.rotation.z = 0; rig.armR.rotation.z = 0;
      }
    }
    return;
  }

  // --- finesse: striking leg sweeps across, torso follows through ---
  if (rig.finesseT > 0) {
    rig.finesseT = Math.max(0, rig.finesseT - dt);
    const q = 1 - rig.finesseT / 0.55;
    const sweep = Math.sin(Math.min(q * 1.6, 1) * Math.PI);
    rig.legR.rotation.x = -0.9 + 2.1 * q;
    rig.legR.rotation.z = -0.5 * sweep;   // wraps across the body
    rig.kneeR.rotation.x = -0.8 * (1 - q); // cocked, then extends through contact
    rig.legL.rotation.x = -0.15;
    rig.kneeL.rotation.x = -0.25;
    rig.armL.rotation.x = 0.8 * sweep; rig.armR.rotation.x = -0.8 * sweep;
    rig.torso.rotation.y = 0.4 * sweep;
    if (rig.finesseT <= 0) { rig.legR.rotation.z = 0; rig.torso.rotation.y = 0; rig.kneeR.rotation.x = 0; }
    return;
  }

  // --- chip: toe scoops under the ball, body leans back, arms flare ---
  if (rig.chipT > 0) {
    rig.chipT = Math.max(0, rig.chipT - dt);
    const q = 1 - rig.chipT / 0.4;
    const s = Math.sin(q * Math.PI);
    rig.legR.rotation.x = 0.5 - 1.7 * Math.min(1, q * 1.4); // short backswing, scoop through
    rig.kneeR.rotation.x = -1.0 * (1 - Math.min(1, q * 1.4)); // folded, snaps straight for the scoop
    rig.legL.rotation.x = 0.12 * s;
    g.rotation.x = -0.14 * s;              // lean back
    rig.armL.rotation.x = -0.7 * s; rig.armR.rotation.x = 0.5 * s;
    if (rig.chipT <= 0) { g.rotation.x = 0; rig.kneeR.rotation.x = 0; }
    return;
  }

  // --- standard kick: plant left, right leg cocks at the knee and drives through ---
  if (rig.kickT > 0) {
    rig.kickT = Math.max(0, rig.kickT - dt);
    const q = 1 - rig.kickT / 0.32;
    rig.legR.rotation.x = 0.9 - 2.5 * q;   // + is backswing, − swings through
    rig.kneeR.rotation.x = -1.3 * Math.max(0, 1 - q * 1.6); // folded in backswing, whips straight
    rig.legL.rotation.x = -0.15;
    rig.kneeL.rotation.x = -0.2;           // plant leg soft at the knee
    rig.armL.rotation.x = -0.6 * Math.sin(q * Math.PI);
    rig.armR.rotation.x = 0.6 * Math.sin(q * Math.PI);
    g.rotation.x = 0.08 * Math.sin(q * Math.PI); // slight lean over the ball
    if (rig.kickT <= 0) { g.rotation.x = 0; rig.kneeR.rotation.x = 0; rig.kneeL.rotation.x = 0; }
    return;
  }

  // --- run cycle: hip swing + knee fold on recovery, pumping bent arms, bob & lean ---
  // Smooth the driving speed so abrupt changes (net snapshots, quick stops)
  // don't pop the joints, then CROSSFADE idle↔run over a speed band instead of a
  // hard cutoff — removes the visible snap when a player starts/stops moving.
  // Full-run (run=1) and full-idle (run=0) poses are identical to before.
  rig.dispSpeed = (rig.dispSpeed ?? speed) + (speed - (rig.dispSpeed ?? speed)) * Math.min(1, dt * 10);
  const sp = rig.dispSpeed;
  // close control: on the ball the stride goes quicker and choppier — shorter
  // steps, more of them — the classic dribbling cadence
  const carry = rig.carrying ? 1 : 0;
  rig.phase += Math.min(sp, 10) * dt * (1.55 + 0.35 * carry);
  const amp = Math.min(sp / 8, 1) * (0.85 - 0.18 * carry);
  const s = Math.sin(rig.phase);
  const run = Math.min(1, Math.max(0, (sp - 0.15) / 1.05)); // 0 = idle … 1 = running
  const idle = 1 - run;
  const b = Math.sin(rig.idleT * 1.7);              // breathing sway
  const mix = (r, i) => r * run + i * idle;

  // bank into turns: derive yaw rate from the group's own heading so every
  // caller (match, netview, theater) gets the lean for free
  let yawRate = 0;
  if (dt > 0 && rig._lastYaw !== undefined) {
    let dy = g.rotation.y - rig._lastYaw;
    dy = ((dy + Math.PI) % TAU + TAU) % TAU - Math.PI;
    yawRate = dy / dt;
  }
  rig._lastYaw = g.rotation.y;
  const bankTarget = Math.max(-0.22, Math.min(0.22, -yawRate * 0.055)) * run * Math.min(sp / 6, 1);
  rig._bank = (rig._bank ?? 0) + (bankTarget - (rig._bank ?? 0)) * Math.min(1, dt * 8);
  g.rotation.z = rig._bank;

  rig.legL.rotation.x = mix(s * amp, s * amp * 0.2);
  rig.legR.rotation.x = mix(-s * amp, -s * amp * 0.2);
  // knee folds as the leg swings forward under the body, near-straight at plant
  rig.kneeL.rotation.x = mix(-amp * 1.05 * Math.max(0, Math.sin(rig.phase - 1.9)), -0.06);
  rig.kneeR.rotation.x = mix(-amp * 1.05 * Math.max(0, Math.sin(rig.phase + Math.PI - 1.9)), -0.06);
  rig.armL.rotation.x = mix(-s * amp * 0.7, -0.05 + 0.03 * b);
  rig.armR.rotation.x = mix(s * amp * 0.7, -0.05 + 0.03 * b);
  rig.elbL.rotation.x = mix(amp * (0.85 + 0.2 * s), 0.22 + 0.04 * b);
  rig.elbR.rotation.x = mix(amp * (0.85 - 0.2 * s), 0.22 + 0.04 * b);
  // on the ball: a touch more forward lean, eyes over the ball
  rig.torso.rotation.x = mix(0.16 * Math.min(sp / 8, 1) + 0.08 * carry * run, 0.02 + 0.015 * b);
  g.position.y = Math.abs(Math.cos(rig.phase)) * 0.045 * amp * run;   // stride bob fades out

  // dribble knock-on: a quick toe flick of the touching foot layered on the run
  if (rig.touchT > 0) {
    rig.touchT = Math.max(0, rig.touchT - dt);
    const tq = Math.sin((1 - rig.touchT / 0.16) * Math.PI);
    const leg = rig.touchFoot > 0 ? rig.legR : rig.legL;
    const knee = rig.touchFoot > 0 ? rig.kneeR : rig.kneeL;
    leg.rotation.x -= 0.5 * tq;   // leg extends into the ball
    knee.rotation.x += 0.3 * tq;  // knee straightens for the poke
  }
}
