import * as THREE from 'three';
import { FIELD, clamp, damp } from './config.js';

// broadcast framing scales with the pitch so street modes sit closer in
function frame() {
  const k = FIELD.halfW / 34; // 1.0 on the full pitch
  return { y: 17 * (0.55 + 0.45 * k), z: 33 * (0.55 + 0.45 * k), xCap: FIELD.halfL - 10.5 };
}

export class GameCamera {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'broadcast';
    this.zoom = 1;
    this.pos = new THREE.Vector3(0, 21, 37);
    this.look = new THREE.Vector3(0, 1, 0);
    this.shakeT = 0;
    this.shakeAmp = 0;
    this.punchT = 0;
    camera.position.copy(this.pos);
  }

  toggle() {
    this.mode = this.mode === 'broadcast' ? 'wide' : this.mode === 'wide' ? 'fp' : 'broadcast';
  }

  shake(amp = 0.45) { if (this.motion===false) return; this.shakeT = 0.55; this.shakeAmp = amp; }

  punch() { if (this.motion===false) return; this.punchT = 0.8; } // brief zoom-in for skill drama

  snap(ball) {
    const f = frame();
    this.pos.set(clamp(ball.pos.x * 0.85, -f.xCap, f.xCap), f.y, f.z);
    this.look.set(ball.pos.x * 0.9, 2.4, ball.pos.z * 0.5);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  update(dt, ball, player, restart = null) {
    const tPos = new THREE.Vector3();
    const tLook = new THREE.Vector3();
    const f = frame();
    const view = restart ? restart.kind+Math.sign(restart.z)+Math.sign(restart.x) : this.mode;
    if (this.view !== view) {
      this.view = view;
      this.transition = {
        t:0, length:restart ? .88 : .7, pos:this.pos.clone(), look:this.look.clone(), fov:this.camera.fov,
      };
    }
    let follow = 3.7, tracking = 5.8;
    if (restart) {
      // Keep both touchlines oriented like normal play. Center the space
      // between taker and receivers so the near line stays in frame.
      const corner = restart.kind === 'corner';
      const reach = corner ? Math.min(18, FIELD.halfW*.52) : 9;
      const cx = corner ? restart.x-restart.dir*reach*.62 : restart.x;
      const cz = restart.z - Math.sign(restart.z)*reach + reach*.24;
      tLook.set(cx,0,cz);
      tPos.set(cx,Math.max(18,reach*2.04),cz+Math.max(14,reach*1.35));
      follow = tracking = 5;
    } else if (this.mode !== 'fp' || !player) {
      const wide = this.mode === 'wide';
      const dist = this.zoom * (wide ? 1.16 : .78);
      const px = clamp(ball.pos.x*.94,-f.xCap,f.xCap);
      const pz = ball.pos.z*.89;
      const off = clamp((player?.pos.x ?? ball.pos.x)-ball.pos.x,-6,6)*.14;
      tPos.set(px+off, f.y*dist*(wide ? 1.45 : 1.07),pz+f.z*dist);
      tLook.set(ball.pos.x*.95+off,1.05+Math.min(1.5,ball.pos.y*.22),pz);

    } else {
      // first-person: eye at head, gaze blends heading with ball direction
      const h = player.heading;
      tPos.set(player.pos.x - h.x * 0.25, 1.62, player.pos.z - h.z * 0.25);
      const toBall = new THREE.Vector3(ball.pos.x - player.pos.x, 0, ball.pos.z - player.pos.z);
      const dist = toBall.length();
      const gaze = new THREE.Vector3(h.x, 0, h.z);
      if (dist > 0.5 && dist < 30) gaze.lerp(toBall.normalize(), 0.55).normalize();
      tLook.copy(tPos).addScaledVector(gaze, 12);
      tLook.y = 1.1;
      follow = 14; tracking = 9;
    }

    let fov = restart ? 51 : 45;
    const blend = this.transition;
    if (blend) {
      // Smoothstep starts and finishes with zero zoom velocity. The destination
      // continues to follow the ball throughout the transition.
      blend.t = Math.min(1,blend.t + dt/blend.length);
      const u = blend.t*blend.t*(3-2*blend.t);
      this.pos.lerpVectors(blend.pos,tPos,u);
      this.look.lerpVectors(blend.look,tLook,u);
      fov = blend.fov + (fov-blend.fov)*u;
      if (blend.t === 1) this.transition = null;
    } else {
      this.pos.lerp(tPos,damp(follow,dt));
      this.look.lerp(tLook,damp(tracking,dt));
    }
    this.camera.position.copy(this.pos);

    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const k = Math.max(0, this.shakeT / 0.55) * this.shakeAmp;
      this.camera.position.x += (Math.random() - 0.5) * k;
      this.camera.position.y += (Math.random() - 0.5) * k;
    }

    if (this.punchT > 0) {
      this.punchT -= dt;
      fov = 45 - 8 * Math.sin(Math.min(1, (0.8 - this.punchT) / 0.8) * Math.PI);
    }
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.lookAt(this.look);
  }
}
