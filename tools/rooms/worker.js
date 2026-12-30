import { DurableObject } from 'cloudflare:workers';
import { TEAMS } from '../../src/teams.js';

const GRACE = 20000;
const send = (ws, msg) => {
  if (ws?.readyState === 1) ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
};
const allowed = origin => ['https://sbhat2026.github.io', 'https://bhatball.pages.dev', 'null'].includes(origin)
  || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    if (!allowed(req.headers.get('Origin'))) return new Response('Origin denied', { status: 403 });
    if (path === '/health') return Response.json({ rooms: 1 }, { headers: {
      'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store',
    } });
    if (!/^\/[A-Z]{4}$/.test(path) || req.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response('Expected a room socket', { status: 400 });
    const limit = await env.CONNECTIONS.limit({ key: req.headers.get('CF-Connecting-IP') || 'local' });
    if (!limit.success) return new Response('Please wait', { status: 429 });
    return env.ROOMS.getByName(path.slice(1)).fetch(req);
  },
};

// One coordinator per code. No simulation or per-frame storage writes.
// Active seats survive hibernation via attachments. Only disconnected seats
// need a short-lived storage record. Tokens never appear in rosters or URLs.
export class MatchRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.peers = new Map();
    this.rates = new WeakMap();
    for (const ws of ctx.getWebSockets()) this.peers.set(ws, ws.deserializeAttachment());
    this.waiting = ctx.storage.kv.get('waiting') || [];
  }
  fetch(req) {
    if (this.peers.size >= 32) return new Response('Busy', { status: 503 });
    const [client, ws] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ws);
    this.set(ws, { code: new URL(req.url).pathname.slice(1), expires: Date.now() + 8000 });
    this.schedule();
    return new Response(null, { status: 101, webSocket: client });
  }
  set(ws, seat) {
    ws.serializeAttachment(seat);
    this.peers.set(ws, seat);
  }
  socket(id) {
    for (const [ws, s] of this.peers) if (s.id === id) return ws;
  }
  schedule() {
    const times = [...this.waiting, ...this.peers.values()].map(s => s.expires).filter(Boolean);
    if (times.length) this.ctx.storage.setAlarm(Math.min(...times));
    else this.ctx.storage.deleteAlarm();
  }
  save() {
    if (this.waiting.length) this.ctx.storage.kv.put('waiting', this.waiting);
    else this.ctx.storage.kv.delete('waiting');
    this.schedule();
  }
  alarm() {
    const now = Date.now();
    for (const [ws, s] of this.peers) if (s.expires <= now) this.drop(ws);
    if (this.waiting.some(s => s.id === 0 && s.expires <= now)) return this.end();
    this.waiting = this.waiting.filter(s => s.expires > now);
    this.save();
  }
  drop(ws) {
    this.peers.delete(ws);
    ws.close(1000, 'Room closed');
  }
  end() {
    for (const [ws, s] of this.peers) {
      if (s.id != null) send(ws, { t: 'cast', d: { k: 'hostleft' } });
      this.drop(ws);
    }
    this.waiting = [];
    this.save();
  }
  roster() {
    const roster = [...this.peers.values()].filter(s => s.id != null)
      .map(({ id, name, team }) => ({ id, name, team })).sort((a,b) => a.id - b.id);
    const frame = JSON.stringify({ t: 'roster', roster });
    for (const [ws,s] of this.peers) if (s.id != null) send(ws, frame);
  }
  admit(ws, code, m) {
    const fail = msg => { send(ws, { t: 'err', msg }); this.drop(ws); };
    const seats = [...this.peers.values(), ...this.waiting].filter(s => s.id != null);
    let seat;
    if (m.t === 'resume') {
      const old = seats.find(s => s.token === m.token);
      if (!old || old.expires <= Date.now()) return fail('Seat expired');
      const previous = this.socket(old.id);
      if (previous) this.drop(previous);
      this.waiting = this.waiting.filter(s => s.id !== old.id);
      seat = { ...old };
      delete seat.expires;
    } else {
      const host = m.t === 'create';
      if (host && seats.length) return fail('Code in use. Host again.');
      if (!host && (m.t !== 'join' || !this.socket(0))) return fail('Room not found');
      if (seats.length >= 16) return fail('Room full');
      const name = String(m.name || '').replace(/[<>\x00-\x1f]/g,'').trim().slice(0,14) || 'Player';
      // Never reassign a departed player's match controls to a late spectator.
      const id = host ? 0 : this.peers.get(this.socket(0)).next++;
      if (!host) this.set(this.socket(0), this.peers.get(this.socket(0)));
      seat = { code, id, name, team: null, token: crypto.randomUUID(), ...(host ? { next: 1 } : {}) };
    }
    this.set(ws, seat);
    this.save();
    send(ws, { t: seat.id ? 'joined' : 'created', id: seat.id, token: seat.token, code, resumed: m.t === 'resume' });
    this.roster();
    if (seat.id) send(this.socket(0), { t:'join', id:seat.id });
    else for (const s of seats) if (s.id && this.socket(s.id)) send(ws, { t:'join', id:s.id });
  }
  webSocketMessage(ws, raw) {
    const s = this.peers.get(ws);
    if (!s) return;
    if (typeof raw !== 'string' || raw.length > 262144) return ws.close(1009, 'Frame too large');
    const now = Date.now();
    let rate = this.rates.get(ws);
    if (!rate || now - rate.start >= 1000) this.rates.set(ws, rate = { start: now, count: 0, bytes: 0 });
    if (++rate.count > 150 || (rate.bytes += raw.length) > 1048576) return ws.close(1008, 'Slow down');
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m?.t) return;
    if (s.id == null) return this.admit(ws, s.code, m);
    if (m.t === 'leave') return this.disconnect(ws, false);
    if (m.t === 'heartbeat') return send(ws, { t:'alive' });
    if (m.t === 'team' && Number.isInteger(m.idx) && TEAMS[m.idx]) {
      this.set(ws, { ...s, team: m.idx });
      return this.roster();
    }
    if (s.id === 0) {
      if (!m.d?.k) return;
      const frame = JSON.stringify({ t:'cast', d:m.d });
      if (m.t === 'to' && m.id > 0) send(this.socket(m.id), frame);
      if (m.t === 'cast') for (const [client, seat] of this.peers) if (seat.id) send(client, frame);
    } else {
      const host = this.socket(0);
      const from = s.id;
      if (m.t === 'ping' && Number.isFinite(m.ts)) send(host, { t:'ping', from, ts:m.ts });
      if (m.t === 'input' && m.d && raw.length < 4096) send(host, { t:'input', from, d:m.d });
      if (m.t === 'avatar' && /^data:image\/(jpeg|png|webp);base64,/.test(m.d)) send(host, { t:'avatar', from, d:m.d });
      if (m.t === 'customteam' && raw.length < 8192) send(host, { t:'customteam', from, def:m.def });
    }
  }
  disconnect(ws, retry) {
    const seat = this.peers.get(ws);
    if (!seat) return;
    this.drop(ws);
    if (seat.id == null) return;
    if (!retry && seat.id === 0) return this.end();
    if (retry) this.waiting.push({ ...seat, expires: Date.now() + GRACE });
    this.save();
    send(this.socket(0), { t:'left', id:seat.id });
    this.roster();
  }
  webSocketClose(ws) { this.disconnect(ws, true); }
  webSocketError(ws) { this.disconnect(ws, true); }
}
