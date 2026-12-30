import { restartInfo } from './restarts.js';
// Client networking: thin wrapper over the room relay, plus the snapshot codec
// and the RemoteInput adapter the host feeds into Match for a remote player.

export class Net {
  constructor() {
    this.ws = null;
    this.id = null;
    this.code = null;
    this.handlers = {}; // t → fn(msg)
  }

  connect() {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      this.ws = new WebSocket(`${proto}://${location.host}`);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (e) => reject(e);
      this.ws.onmessage = (ev) => {
        let m;
        try { m = JSON.parse(ev.data); } catch { return; }
        this.handlers[m.t]?.(m);
      };
      this.ws.onclose = () => this.handlers.close?.({});
    });
  }

  on(t, fn) { this.handlers[t] = fn; }
  close() { this.ws?.close(); }
  send(obj) {
    if (this.ws?.readyState !== 1) return;
    // Drop superseded state under backpressure, never buttons or control messages.
    if (this.ws.bufferedAmount > 8192 && (obj.d?.k === 'snap' || (obj.t === 'input' && !obj.d.e?.length))) return;
    this.ws.send(JSON.stringify(obj));
  }

  create(name, team) { this.send({ t: 'create', name, team }); }
  join(code, name) { this.send({ t: 'join', code, name }); }
  pickTeam(idx) { this.send({ t: 'team', idx }); }
  sendInput(d) { this.send({ t: 'input', d }); }
  // Latency probe: the host echoes this back as a { k:'pong' } cast, so the
  // number we show is a real joiner→host→joiner round trip, not a server hop.
  sendPing(ts) { this.send({ t: 'ping', ts }); }
  sendAvatar(d) { this.send({ t: 'avatar', d }); }
  sendCustom(def) { this.send({ t: 'customteam', def }); }
  cast(d) { this.send({ t: 'cast', d }); }
  to(id, d) { this.send({ t: 'to', id, d }); }
}

// host-side stand-in for a remote player's keyboard + mouse
export class RemoteInput {
  constructor() {
    this.axis = { x: 0, z: 0 };
    this.sprint = this.closeBall = false;
    this.queue = [];
    this.charging = null;
    this.aim = null; // client's mouse aim on the pitch plane
  }
  reset() { Object.assign(this, new RemoteInput()); }
  moveDir() { return this.axis; }
  closeControl() { return !!this.closeBall; }
  sprinting() { return this.sprint; }
  chargePower() { return 0; }
  aimPoint() { return this.aim; }
  apply(d) {
    // Movement and events can now arrive in SEPARATE packets (rtc-net splits
    // them across the unreliable/reliable channels), so only touch a field when
    // that packet actually carries it — else an events-only packet would zero
    // the player's movement, and a movement packet would look like sprint off.
    if (!d) return;
    const point = p => Number.isFinite(p?.x) && Number.isFinite(p?.z);
    if (point(d.a)) {
      const len = Math.max(1, Math.hypot(d.a.x,d.a.z));
      this.axis = { x:d.a.x / len, z:d.a.z / len };
    }
    if (d.c !== undefined) this.closeBall = !!d.c;
    if (d.s !== undefined) this.sprint = !!d.s;
    if (d.m !== undefined) this.aim = point(d.m) ? d.m : null;
    if (Array.isArray(d.e)) for (const e of d.e.slice(0,8)) {
      if (!e || this.queue.length >= 24 || (e.aim && !point(e.aim))) continue;
      if (e.type === 'switchTo' && !Number.isInteger(e.idx)) continue;
      this.queue.push({ ...e, power: Number.isFinite(e.power) ? Math.max(0, Math.min(1,e.power)) : 0 });
    }
  }
  takeEvents() { const q = this.queue; this.queue = []; return q; }
}

// --- snapshot codec (host → viewers) ---------------------------------------

const r2 = (v) => Math.round(v * 100) / 100;

// one-shot anim bits (1..64, 256 rising-edge triggered on viewers; 128 is a
// held state, 512 carries the dive's lateral direction, 2048 = on-the-ball
// close-control stride, also held)
export function rigFx(rig) {
  return (rig.bicycleT > 0 ? 1 : 0) | (rig.slideT > 0 ? 2 : 0)
    | (rig.flickT > 0 ? 4 : 0) | (rig.finesseT > 0 ? 8 : 0)
    | (rig.throwT > 0 ? 16 : 0) | (rig.kickT > 0 ? 32 : 0)
    | (rig.chipT > 0 ? 64 : 0) | (rig.holdBall ? 128 : 0)
    | (rig.diveT > 0 ? 256 : 0) | (rig.diveDir > 0 ? 512 : 0)
    | (rig.headT > 0 ? 1024 : 0) | (rig.carrying ? 2048 : 0) | (rig.volleyT > 0 ? 4096 : 0);
}

export function encodeSnapshot(match) {
  const players = [];
  for (const team of [match.teamA, match.teamB]) {
    for (const p of team.players) {
      players.push([
        r2(p.pos.x), r2(p.pos.z),
        r2(p.rig.group.rotation.y),
        r2(Math.hypot(p.vel.x, p.vel.z)),
        rigFx(p.rig),
      ]);
    }
  }
  const b = match.ball;
  // controlled map: seatKey → global player index (A players first, then B)
  const aCount = match.teamA.players.length;
  const ct = {};
  const st = {}; // seatKey → stamina, so each client can draw its own bar
  for (const [key, p] of Object.entries(match.seats)) {
    ct[key] = p.team.key === 'B' ? aCount + p.idx : p.idx;
    st[key] = r2(p.sta);
  }
  return {
    k: 'snap', seq: match.snapshotSeq = (match.snapshotSeq || 0) + 1,
    p: players, restart:restartInfo(match),
    b: [r2(b.pos.x), r2(b.pos.y), r2(b.pos.z)],
    sc: [match.scoreA, match.scoreB],
    ck: match.clockText(),
    ct, st,
  };
}
