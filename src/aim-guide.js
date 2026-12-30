import * as THREE from 'three';
import {FIELD,clamp} from './config.js';
import {defaultTarget,delivery} from './restarts.js';

export class AimGuide {
  constructor(scene) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(54*3),3));
    this.line = new THREE.Line(geo,new THREE.LineDashedMaterial({
      color:'#fff8dc',dashSize:0.46,gapSize:0.22,toneMapped:false,depthTest:false,transparent:true,opacity:0.9,
    }));
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.62,0.78,40),
      new THREE.MeshBasicMaterial({color:'#e4ff6c',toneMapped:false,side:THREE.DoubleSide}));
    this.line.frustumCulled = false;
    this.ring.rotation.x = -Math.PI/2;
    scene.add(this.line,this.ring);
    this.line.visible = this.ring.visible = false;
  }
  update(sp, key, input, events, dt) {
    const hud = document.getElementById('restart');
    const taking = sp && sp.key === key;
    this.line.visible = this.ring.visible = !!taking;
    hud.classList.toggle('hidden',!taking);
    if (!taking) { this.target=null; return; }
    if (!this.target) {
      this.target = defaultTarget(sp);
      this.mouseAt = input.mouse.lastMove;
    }
    if (input.mouse.lastMove !== this.mouseAt && input.aim) {
      this.target = {...input.aim};
      this.mouseAt = input.mouse.lastMove;
    }
    const dir = input.moveDir();
    this.target.x = clamp(this.target.x+dir.x*dt*17,-FIELD.halfL+.8,FIELD.halfL-.8);
    this.target.z = clamp(this.target.z+dir.z*dt*17,-FIELD.halfW+1,FIELD.halfW-1);
    for (const e of events) {
      if (!['pass','through','shoot','chip','finesse'].includes(e.type)) continue;
      e.aim = {...this.target};
      e.power = e.deliveryPower ?? e.power ?? 0;
    }
    const kick = delivery(sp,this.target,input.chargePower(),true);
    const geo = this.line.geometry;
    geo.attributes.position.array.set(kick.arc);
    geo.attributes.position.needsUpdate=true;
    geo.setDrawRange(0,kick.arc.length/3);
    this.line.computeLineDistances();
    this.ring.position.set(kick.x,0.045,kick.z);
    hud.textContent = [sp.name,sp.ready?'Ready':'Setting up',Math.round(kick.range)+' m',
      'Mouse / WASD aim','Hold Space for range',sp.size==='11'?'Tab taker':''].filter(Boolean).join(' · ');
  }
}
