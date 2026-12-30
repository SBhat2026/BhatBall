import { Net } from './net.js';

// A socket is routed by room code. Session tokens only travel inside frames.
export class Hosted extends Net {
  constructor(url) {
    super();
    this.url = url;
    this.attempt = 0;
  }
  async connect() {} // deferred until a code is known
  create(name) {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    this.code = Array.from(crypto.getRandomValues(new Uint8Array(4)), n => alphabet[n % alphabet.length]).join('');
    this.open({ t:'create', name });
  }
  join(code, name) {
    this.code = code;
    this.open({ t:'join', name });
  }
  open(hello) {
    const ws = this.ws = new WebSocket(this.url + '/' + this.code);
    const timeout = setTimeout(() => { ws.close(); lost(); }, this.token ? 3500 : 8000);
    const lost = () => {
      clearTimeout(timeout);
      if (ws !== this.ws) return;
      this.ws = null;
      clearInterval(this.pulse);
      if (!this.token) return this.handlers.err?.({ msg:'Hosted room unavailable. Retry or switch connection.' });
      if (this.attempt >= 4) return this.handlers.close?.();
      this.handlers.retry?.();
      this.retry = setTimeout(() => this.open({ t:'resume', token:this.token }), 300 * ++this.attempt);
    };
    ws.onclose = lost;
    ws.onopen = () => this.send(hello);
    ws.onmessage = ({data}) => {
      if (ws !== this.ws) return;
      const m = JSON.parse(data);
      this.lastSeen = Date.now();
      if (m.t === 'err') {
        this.close();
        if (this.token) this.handlers.close?.();
        else this.handlers.err?.(m);
        return;
      }
      if (m.token) {
        clearTimeout(timeout);
        this.token = m.token;
        this.attempt = 0;
        this.pulse = setInterval(() => {
          if (Date.now() - this.lastSeen > 9500) { ws.close(); lost(); }
          else this.send({t:'heartbeat'});
        }, 3000);
        if (m.resumed) this.handlers.recovered?.();
      }
      this.handlers[m.t]?.(m);
    };
  }
  close() {
    clearInterval(this.pulse);
    clearTimeout(this.retry);
    this.send({t:'leave'});
    super.close();
    this.ws = null;
  }
}
