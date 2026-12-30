import { FIELD, BALL, clamp } from './config.js';

export const isDelivery = sp => sp?.kind === 'corner' || sp?.kind === 'throwin';

// The view and host share this descriptor. Coordinates stay in pitch space
// even when the camera moves or the player is on a different device.
export function restartInfo(m) {
  const sp = m.setPiece;
  if (!isDelivery(sp)) return null;
  return {kind:sp.kind, x:sp.x, z:sp.z, dir:sp.team.dir, name:sp.taker.name,
    key:sp.taker.seatKey, ready:sp.ready, size:m.sizeKey};
}
export function defaultTarget(s) {
  return s.kind === 'corner'
    ? {x:s.dir*(FIELD.halfL-FIELD.penSpot), z:0}
    : {x:clamp(s.x+s.dir*6,-FIELD.halfL+1,FIELD.halfL-1),z:s.z-Math.sign(s.z)*7};
}

// Solve the first bounce against Ball._substep's gravity and quadratic drag.
// A faster release stretches the available range and flattens the delivery.
// The polyline is the final integration pass, including the throw's start height.
export function delivery(s, aim, power = 0, trace = false) {
  const throwing = s.kind === 'throwin';
  const p = clamp(power,0,1);
  const max = throwing ? 12+18*p : 16+34*p;
  const start = throwing ? 1.88 : BALL.r;
  const target = aim || defaultTarget(s);
  const dx = clamp(target.x,-FIELD.halfL+0.8,FIELD.halfL-0.8)-s.x;
  const dz = clamp(target.z,-FIELD.halfW+1,FIELD.halfW-1)-s.z;
  const d = Math.hypot(dx,dz) || 1;
  const range = Math.min(d,max);
  const T = clamp(range / ((throwing ? 10 : 12)+p*8),throwing ? 0.72 : 0.46,2.4);
  const steps = Math.ceil(T*120), dt=T/steps;
  let horizontal=range/T, vertical=BALL.g*T/2+(BALL.r-start)/T;
  const arc=[];
  for (let pass=0;pass<5;pass++) {
    let x=0, y=start, vx=horizontal, vy=vertical;
    for (let i=0;i<=steps;i++) {
      if (trace && pass===4 && (i%6===0 || i===steps)) arc.push(s.x+dx*x/d,y,s.z+dz*x/d);
      if (i===steps) break;
      vy-=BALL.g*dt;
      const drag=1-BALL.drag*Math.hypot(vx,vy)*dt;
      vx*=drag; vy*=drag; x+=vx*dt; y+=vy*dt;
    }
    if (pass<4) {
      horizontal+=(range-x)/T*1.25;
      vertical+=(BALL.r-y)/T*1.15;
    }
  }
  return {vx:horizontal*dx/d, vy:vertical, vz:horizontal*dz/d, start, arc, range,
    x:s.x+dx*range/d, z:s.z+dz*range/d};
}
