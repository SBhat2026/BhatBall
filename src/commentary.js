import { PlayByPlay, eventFacts, chooseAnalysis } from './play-by-play.js';

// Match facts are synchronous. Local analysis and voice generation are optional.
const LLM_CDN = 'https://esm.run/@mlc-ai/web-llm';
const LLM_MODEL = 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC';

// Neural TTS (3c): the booth's actual voices. Kokoro-82M runs in a worker off a
// CDN + the HuggingFace ONNX mirror, and REPLACES browser speechSynthesis once
// ready — until then (and if it ever fails) the browser voices carry the booth,
// captions under that. Same deliberate-engagement + graceful-degrade contract as
// the color model. WebGPU when present (fast, small q4f16), else WASM (q8).
const TTS_CDN = 'https://esm.run/kokoro-js';
const TTS_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';

// Piper (vits-web) is the second in-browser engine — the only one that gives
// HYPE real male Spanish voices offline. Voice .onnx weights are fetched from
// the HuggingFace piper-voices mirror on first use and cached (OPFS), so it too
// works offline after warm-up and on a static github.io deploy. English booths
// stay on Kokoro; only personas with a `piper:` map use this.
const PIPER_CDN = 'https://esm.run/@diffusionstudio/vits-web';
const LLM_PERSONA = {
  bbc: 'You are Gary, a measured British football co-commentator. Understated, warm, precise. British English.',
  hype: 'You are Rafa, an excitable Latin football co-commentator. Energetic Spanglish — mostly English with Spanish exclamations.',
  dry: 'You are Stan, a deadpan American soccer analyst. Dry wit, short sentences, mildly unimpressed.',
};

// --- chance quality ------------------------------------------------------------
// Cheap xG from what the shot logic already knows: distance, angle, blockers.
export function xgFor(dist, absZ, blockers = 0) {
  const angle = 1 / (1 + (absZ / Math.max(4, dist)) * 2.2);
  const v = 0.95 * Math.exp(-dist / 11.5) * angle - blockers * 0.055;
  return Math.min(0.9, Math.max(0.02, v));
}

// --- excitement -----------------------------------------------------------------
// One number, 0..1, drives the whole delivery: voice rate/pitch (all engines),
// ElevenLabs style/stability, crowd duck depth (big moments let the roar bleed
// through), and goal-call stretching. Pure so tools can unit-test the curve.
export function excitementFor(type, ctx = {}) {
  const BASE = {
    kickoff: 0.45, goal: 0.72, goal_w: 0.92, goal_t: 0.62, og: 0.5,
    save: 0.45, save_big: 0.78, nearMiss: 0.6, woodwork: 0.68, foul: 0.25,
    penalty: 0.85, corner: 0.32, freekick: 0.35, half: 0.3, full: 0.55,
    golden: 0.95, crowd: 0.5, reply: 0.4,
    chain: 0.28, dominance: 0.32, dribble: 0.35, intent_commit: 0.4,
    intent_bunker: 0.25, intent_counterpress: 0.35, levelLate: 0.5,
    blowout: 0.25, cagey: 0.2, filler: 0.15,
  };
  let e = BASE[type] ?? 0.3;
  if (type.startsWith('goal') || type === 'og') {
    if ((ctx.min ?? 0) >= 75) e += 0.1;      // late drama
    if ((ctx.diff ?? 2) <= 1) e += 0.08;     // equalizer / lead changing hands
    if (ctx.golden) e = Math.max(e, 0.98);   // golden goal IS the match
  }
  if (type === 'penalty' && (ctx.min ?? 0) >= 75) e += 0.1;
  if (type === 'full' && (ctx.diff ?? 2) <= 1) e += 0.2;
  return Math.min(1, e);
}

// Stretch the first GOAL/GOL shout when the moment is big enough — the classic
// call. Case-sensitive on purpose: DRY's lowercase "Goal." stays deadpan, and
// HYPE's pre-stretched GOOOOOOL doesn't match \bGOAL\b so it never doubles up.
export function emphasize(line, e = 0.3) {
  if (e < 0.72) return line;
  const oo = e >= 0.9 ? 'OOOOOO' : 'OOOO';
  return line.replace(/\bGOAL\b/, `G${oo}AL`).replace(/\bGOL\b/, `G${oo}L`);
}

// --- personas -------------------------------------------------------------------
// duo: [play-by-play, analyst] — the analyst register lands in 3d/model color.
// voice.pbp / voice.ana = ordered preferred voice-name fragments (matched
// against speechSynthesis.getVoices() by name, case-insensitive), lang is the
// fallback family. `same: true` = one voice for the whole booth (HYPE).
export const PERSONAS = {
  bbc: {
    // Peter (play-by-play) & Gary (analyst): two distinct British male voices.
    label: 'BBC', duo: ['Peter', 'Gary'], langs: ['en-GB'],
    rate: 1.02, pitch: 1.0, anaRate: 0.96, anaPitch: 0.9,
    voice: {
      pbp: ['Daniel', 'Google UK English Male', 'Arthur', 'Oliver'],
      ana: ['Arthur', 'Oliver', 'Google UK English Male', 'Daniel'],
    },
    // classic British booth: deep authoritative lead + measured analyst
    kokoro: { pbp: 'bm_george', ana: 'bm_lewis' },
    // ElevenLabs premade voices (top tier when the tts-proxy is configured):
    // George = warm British broadcast lead, Daniel = measured British analyst
    eleven: { pbp: 'JBFqnCBsd6RMkjVDRZzb', ana: 'onwK4e9ZLuTAKqWW03F9' },
  },
  hype: {
    // one extremely expressive, excited Latino man — same voice both mics.
    label: 'HYPE', duo: ['Andrés', 'Rafa'], langs: ['es-MX', 'es-US', 'es-ES', 'es-AR', 'es'],
    rate: 1.12, pitch: 1.06, anaRate: 1.04, anaPitch: 0.95, same: true,
    voice: {
      pbp: ['Juan', 'Diego', 'Jorge', 'Carlos', 'Google español de Estados Unidos', 'Google español', 'Paulina', 'Monica', 'Mónica'],
      ana: ['Juan', 'Diego', 'Jorge', 'Carlos', 'Google español de Estados Unidos', 'Google español', 'Paulina', 'Monica', 'Mónica'],
    },
    // Kokoro ships no Spanish in-browser, so HYPE runs on Piper (vits-web):
    // two distinct MALE Spanish voices — Spain (davefx) + Mexico (ald) — a real
    // two-man Latino booth. Browser `same:true` above is only the last-ditch
    // fallback (which still has no male Spanish voice installed).
    piper: { pbp: 'es_ES-davefx-medium', ana: 'es_MX-ald-medium' },
    // flash v2.5 is multilingual, so these read the Spanglish natively:
    // Antoni = energetic warm lead, Liam = brighter second mic
    eleven: { pbp: 'ErXwobaYiN019PkySvjV', ana: 'TX3LPaxmHKxFdv7VOQHJ' },
  },
  dry: {
    // Chuck & Stan: two different chill/deadpan American male voices.
    label: 'DRY', duo: ['Chuck', 'Stan'], langs: ['en-US'],
    rate: 0.96, pitch: 0.92, anaRate: 0.92, anaPitch: 0.85,
    voice: {
      pbp: ['Alex', 'Aaron', 'Google US English', 'Fred'],
      ana: ['Fred', 'Reed', 'Junior', 'Aaron', 'Google US English'],
    },
    // deadpan American booth: steady lead + dry, low analyst
    kokoro: { pbp: 'am_michael', ana: 'am_onyx' },
    // Brian = even American broadcast lead, Bill = older/drier second chair
    eleven: { pbp: 'nPczCjzI2devNBz1zQrb', ana: 'pqHfZKP75CvOlQylNhV4' },
  },
};

// --- booth shell (browser only) -------------------------------------------------------

const MODES = ['off', 'bbc', 'hype', 'dry'];

export class Booth {
  constructor(audio) {
    this.audio = audio;
    this.mode = 'bbc';
    this.match = null;
    this.feed = new PlayByPlay();
    this.captions = true;
    this.engine = 'live';
    this.voiceEngine = 'system';
    this.pace = 'normal';
    this.speaking = false;
    this.lastKeyAt = 0;
    this.lastShot = null;
    this.cool = new Map(); // per-type cooldowns
    this._voices = [];
    this.live = false;
    this.voiceOn = true; // spoken voice on/off; captions render regardless
  }

  initUI(btn, modeEl, ticker) {
    this.btn = btn;
    this.modeEl = modeEl;
    this.ticker = ticker;
    const saved = localStorage.getItem('pp-comm');
    if (MODES.includes(saved)) this.mode = saved;
    const savedVoice = localStorage.getItem('pp-voice');
    this.voiceOn = savedVoice === '1';
    for (const [id,key] of Object.entries({ analyst:'engine', delivery:'voiceEngine', frequency:'pace' })) {
      const el = document.getElementById(id);
      const saved = localStorage.getItem('pp-'+key);
      if ([...el.options].some(o => o.value === saved)) this[key] = saved;
      el.value = this[key];
      el.onchange = () => {
        this[key] = el.value;
        localStorage.setItem('pp-'+key, el.value);
        if (key === 'engine') {
          this._killLlm();
          this._llmDead = false;
          this._warmModel();
        }
        if (key === 'voiceEngine') this._stopSpeech();
      };
    }
    const cc = document.getElementById('captions');
    this.captions = cc.checked = localStorage.getItem('pp-captions') !== '0';
    cc.onchange = () => {
      this.captions = cc.checked;
      localStorage.setItem('pp-captions', cc.checked ? '1' : '0');
      if (!cc.checked) this._hideTicker();
    };
    this.status = document.getElementById('modelStatus');
    this._warmModel();
    this._paintMode();
    btn.onclick = () => this.cycle();

    if (typeof speechSynthesis !== 'undefined') {
      this._voices = speechSynthesis.getVoices();
      speechSynthesis.addEventListener?.('voiceschanged', () => {
        this._voices = speechSynthesis.getVoices();
        this._voicesForMode = null; // recompute persona voices once real list lands
      });
      // TTS on Safari / locked-down Chrome only unlocks from a user gesture. The
      // mic button is one path, but the booth can also be persisted ON from a
      // previous session (no click). Prime on the FIRST interaction anywhere so
      // event-driven match calls actually produce audio.
      const unlock = () => this._prime();
      for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
        window.addEventListener(ev, unlock, { once: true, capture: true });
      }
    }
  }

  cycle() {
    this.epoch++;
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    localStorage.setItem('pp-comm', this.mode);
    this._paintMode();
    this._stopSpeech();
    this._prime(); // this click is a user gesture — use it to unlock TTS
    if (this.mode === 'off') {
      this.audio.duckCrowd(1);
      this._hideTicker();
    } else {
      this.audio.duckCrowd(0.8);
      this._show(`${PERSONAS[this.mode].duo.join(' & ')} in the booth`, PERSONAS[this.mode].duo[0]);
      this._warmModel(); // 3b: deliberate engagement is the download gate
    }
  }

  _paintMode() {
    if (this.modeEl) this.modeEl.textContent = this.mode === 'off' ? 'OFF' : PERSONAS[this.mode].label;
    if (this.btn) this.btn.classList.toggle('on', this.mode !== 'off');
  }

  attach(match) {
    this.detach();
    this.match = match;
    this.feed = new PlayByPlay();
    this.lastKeyAt = this.lastAnalysis = -Infinity;
    this.priority = 0;
    this._warmModel();
    if (this.mode !== 'off' && this.voiceOn) this.audio.duckCrowd(0.8);
  }

  detach() {
    this.match = null;
    this.epoch = (this.epoch || 0) + 1;
    if (this._llm) this._llm.pending = null;
    this._stopSpeech();
    this._hideTicker();
    this.audio.duckCrowd(1);
  }

  evt(type,d = {}) {
    if (!this.match) return;
    const fact = eventFacts(this.match,type,d);
    this.broadcast?.(fact);
    this.receive(fact);
  }

  receive(fact) {
    const call = this.feed.describe(fact);
    if (!call || this.mode === 'off') return;
    const now = performance.now();
    this.epoch++;
    if (call.priority === 0 && this.pace === 'highlights') return;
    const gap = this.pace === 'busy' ? 1150 : 2250;
    if (call.priority < 2 && now-this.lastKeyAt < (this.priority >= 2 ? 2300 : call.priority ? 850 : gap)) return;
    if (fact.type === 'kickoff' && now-this.lastKeyAt < 2500) return;
    this.lastKeyAt = now;
    this.priority = call.priority;
    const line = this.mode === 'hype' && fact.type === 'goal' ? '¡Gol! '+call.line : call.line;
    this._say(line, 'pbp', call.priority >= 2, excitementFor(fact.type));
    this._analyse(fact, now);
  }

  update(dt, live) { this.live = live; }

  _warmModel() {
    if (this.engine === 'live') { this.status.textContent = 'Live calls • no model download'; return; }
    if (this.mode === 'off' || this._llm || this._llmDead) return;
    this.status.textContent = 'Connecting to local analyst…';
    this._llm = {state:'loading', reqId:0};
    if (this.engine === 'ollama') return this._spawnLlm();
    if (!navigator.gpu) return this._killLlm();
    const current = this._llm;
    navigator.gpu.requestAdapter().then(adapter => {
      if (this._llm === current) adapter ? this._spawnLlm() : this._killLlm();
    }).catch(() => { if (this._llm === current) this._killLlm(); });
  }

  _spawnLlm() {
    try {
      const w = new Worker('./src/llm-worker.js', { type: 'module' });
      this._llm.worker = w;
      this._llm.state = 'loading';
      let progressAt = performance.now();
      w.onmessage = (e) => {
        const m = e.data;
        if (this._llm?.worker !== w) return;
        if (m.t === 'progress') progressAt = performance.now();
        else if (m.t === 'ready') {
          this._llm.state = 'ready';
          this.status.textContent = (this.engine === 'ollama' ? 'Gemma 3' : 'Qwen') + ' • ready on device';
        }
        else if (m.t === 'fail') this._killLlm();
        else if (m.t === 'line') this._onModelLine(m);
      };
      w.onerror = () => this._killLlm();
      w.postMessage({ t: 'init', engine:this.engine, cdn: LLM_CDN, model: LLM_MODEL });
      // watchdog: stalled download (blocked/throttled CDN) → give up silently
      const watch = setInterval(() => {
        if (this._llm?.worker !== w || this._llm.state === 'ready') return clearInterval(watch);
        if (performance.now() - progressAt > 30000) { clearInterval(watch); this._killLlm(); }
      }, 5000);
    } catch {
      this._killLlm();
    }
  }

  _killLlm() {
    try { this._llm?.worker?.terminate(); } catch {}
    this._llm = null;
    this._llmDead = true;
    this.status.textContent = 'Model unavailable • live calls active';
  }

  _analyse(fact, now) {
    const L = this._llm;
    if (L?.state !== 'ready' || now-this.lastAnalysis < 6000) return;
    if (L.pending && now-L.pending.at < 6500) return;
    const options = this.feed.options(fact);
    if (!options.length) return;
    const id = ++L.reqId;
    L.pending = { id, epoch:this.epoch, at:now, options };
    this.lastAnalysis = now;
    L.worker.postMessage({t:'gen', id, count:options.length, messages:[
      {role:'system', content: LLM_PERSONA[this.mode] + ' Choose the most informative and least repetitive follow-up. Output only its number.'},
      {role:'user', content: this.feed.history.join(' / ')+'\n'+options.map((o,i)=>(i+1)+'. '+o).join('\n')},
    ]});
  }

  _onModelLine(m) {
    const req = this._llm?.pending;
    if (!req || m.id !== req.id) return;
    this._llm.pending = null;
    const line = chooseAnalysis(m.text, req.options);
    const age = performance.now()-req.at;
    if (!line || age > 4800) return;
    setTimeout(() => {
      if (this.mode === 'off' || this.epoch !== req.epoch || this.speaking || performance.now()-req.at > 5000) return;
      this._say(line,'ana',false);
    }, Math.max(0,2000-age));
  }

  // ---- delivery -------------------------------------------------------------------

  // Resolve the two booth voices for the current persona from the installed
  // set: named preference first, language family as fallback, and (unless the
  // persona is single-voice) guaranteed distinct play-by-play vs analyst.
  _computeVoices() {
    const p = PERSONAS[this.mode];
    this._pbpV = this._anaV = null;
    if (!p) return;
    if (!this._voices.length && typeof speechSynthesis !== 'undefined') {
      this._voices = speechSynthesis.getVoices(); // some engines populate late
    }
    if (!this._voices.length) return;
    // language-family pool (first family that has any installed voice)
    let pool = this._voices.slice();
    for (const lang of [...p.langs, 'en']) {
      const hit = this._voices.filter((v) => v.lang?.startsWith(lang));
      if (hit.length) { pool = hit; break; }
    }
    const byName = (names, exclude) => {
      for (const n of names || []) {
        const v = this._voices.find(
          (x) => x !== exclude && x.name?.toLowerCase().includes(n.toLowerCase()));
        if (v) return v;
      }
      return null;
    };
    const pbp = byName(p.voice?.pbp) || pool[0] || this._voices[0] || null;
    this._pbpV = pbp;
    if (p.same) { this._anaV = pbp; return; } // one voice by design (HYPE)
    this._anaV = byName(p.voice?.ana, pbp) || pool.find((v) => v !== pbp) || pbp;
  }

  _voiceFor(reg) {
    if (this._voicesForMode !== this.mode || (!this._pbpV && this._voices.length)) {
      this._computeVoices();
      this._voicesForMode = this.mode;
    }
    return reg === 'ana' ? this._anaV : this._pbpV;
  }

  // excitement → duck depth: big moments leave more crowd under the voice so
  // the roar carries the call instead of dying beneath it
  _duckFor(e) { return Math.min(0.6, 0.35 + 0.25 * Math.max(0, e - 0.2)); }

  _say(line, reg, interrupt, e = 0.3) {
    const p = PERSONAS[this.mode];
    const who = reg === 'ana' ? p.duo[1] : p.duo[0];
    line = emphasize(line, e); // GOOOAL stretch on the big ones (caption too)
    this._show(line, who); // captions always render, voice or not
    if (!this.voiceOn || this.audio.muted) return;
    // Voice ladder: ElevenLabs (premium, needs the tts-proxy) → neural in-browser
    // (Kokoro for English booths, Piper for HYPE's Spanish) → browser speech.
    // Engaging a persona kicks off the loads; every tier degrades to the next.
    this._warmNeural();
    const ev = this.voiceEngine === 'cloud' && this._elevenVoice(reg);
    if (ev) { this._sayEleven(line, reg, interrupt, e, ev); return; }
    const nv = this.voiceEngine === 'neural' && this._neuralVoice(reg);
    if (nv) { this._sayNeural(line, reg, interrupt, nv, e); return; }
    if (typeof speechSynthesis === 'undefined') return;
    if (!interrupt && this.speaking) return;
    const wasSpeaking = this.speaking;
    if (interrupt) this._stopSpeech();
    this.speaking = true;
    this.audio.duckCrowd(this._duckFor(e));
    const done = () => {
      this.speaking = false;
      clearInterval(this._resumeIv);
      this.audio.duckCrowd(this.mode === 'off' ? 1 : 0.8);
    };
    const speak = () => {
      if (this.mode === 'off' || !this.voiceOn || this.audio.muted) { this.speaking = false; return; }
      try {
        const u = new SpeechSynthesisUtterance(line);
        const v = this._voiceFor(reg);
        if (v) { u.voice = v; u.lang = v.lang; }
        // excitement bends the base persona delivery: quicker + brighter when
        // the moment is big, settling back for asides and filler
        const k = e - 0.35;
        u.rate = Math.max(0.75, Math.min(1.6, (reg === 'ana' ? p.anaRate : p.rate) * (1 + 0.18 * k)));
        u.pitch = Math.max(0.5, Math.min(1.8, (reg === 'ana' ? p.anaPitch : p.pitch) * (1 + 0.12 * k)));
        u.volume = 1;
        u.onend = done;
        u.onerror = done;
        this._utter = u; // retain a reference: Chrome GCs in-flight utterances → silence
        // belt & braces: some engines drop onend
        clearTimeout(this._sayT);
        this._sayT = setTimeout(done, 1000 + line.length * 60);
        // engine can be left paused (backgrounded tab, a prior cancel) → speak
        // then silently does nothing; clear that state before AND after.
        try { if (speechSynthesis.paused) speechSynthesis.resume(); } catch {}
        speechSynthesis.speak(u);
        // some Chrome/macOS builds start synthesis paused → captions but no audio;
        // a resume right after speak, plus a light watchdog, unsticks it
        try { speechSynthesis.resume(); } catch {}
        clearInterval(this._resumeIv);
        this._resumeIv = setInterval(() => {
          try { if (speechSynthesis.speaking) speechSynthesis.resume(); } catch {}
        }, 4000);
      } catch (e) {
        this.speaking = false;
        console.warn('[booth] speak failed', e);
      }
    };
    clearTimeout(this._speakT);
    // Chrome/Safari silently drop a speak() issued in the same tick as cancel().
    // _stopSpeech() (called above whenever interrupt is set) issues that cancel,
    // so ANY interrupted line must let the queue clear first — not just the ones
    // where we were already mid-utterance. This was swallowing every idle-booth
    // play-by-play call (goals, big saves) → the booth looked mute.
    void wasSpeaking;
    if (interrupt) this._speakT = setTimeout(speak, 80);
    else speak();
  }

  // Fire a silent, empty utterance from inside a user gesture so the synth
  // engine is unlocked for later event-driven (non-gesture) calls. Empty text
  // resolves instantly on every engine (a whitespace utterance can wedge the
  // queue on some), and getVoices() usually populates right after.
  _prime() {
    if (this._primed || typeof speechSynthesis === 'undefined') return;
    this._primed = true;
    try {
      const u = new SpeechSynthesisUtterance('');
      u.volume = 0;
      u.onend = u.onerror = () => {};
      speechSynthesis.speak(u);
      speechSynthesis.resume();
      this._voices = speechSynthesis.getVoices();
      this._voicesForMode = null;
    } catch {}
  }

  // Console diagnostic: run `pp.booth.testSpeak()` in devtools. Logs the TTS
  // state and forces one spoken line independent of match/event flow, so we can
  // tell "engine is mute" apart from "events aren't firing".
  testSpeak(text = 'Testing the booth, one two.') {
    const has = typeof speechSynthesis !== 'undefined';
    const info = {
      supported: has,
      voiceCount: (this._voices || []).length,
      primed: !!this._primed,
      mode: this.mode, voiceOn: this.voiceOn, muted: this.audio?.muted,
      paused: has ? speechSynthesis.paused : null,
      speaking: has ? speechSynthesis.speaking : null,
      kokoro: this._tts ? this._tts.state : (this._ttsDead ? 'dead' : 'unloaded'),
      piper: this._piper ? this._piper.state : (this._piperDead ? 'dead' : 'unloaded'),
      eleven: this._el ? this._el.state : (this._elDead ? 'dead' : 'unloaded'),
      engine: this._elevenVoice('pbp') ? 'eleven' : (this._neuralVoice('pbp') || {}).engine || 'browser',
    };
    console.log('[booth] TTS diag', info);
    if (!has) return info;
    try {
      speechSynthesis.cancel();
      setTimeout(() => {
        const u = new SpeechSynthesisUtterance(text);
        const v = this._voiceFor('pbp');
        if (v) { u.voice = v; u.lang = v.lang; }
        u.onstart = () => console.log('[booth] onstart — voice:', v?.name ?? 'default');
        u.onend = () => console.log('[booth] onend');
        u.onerror = (e) => console.warn('[booth] onerror:', e.error);
        speechSynthesis.speak(u);
        speechSynthesis.resume();
      }, 80);
    } catch (e) { console.warn('[booth] testSpeak threw', e); }
    return info;
  }

  _stopSpeech() {
    clearTimeout(this._speakT);
    clearTimeout(this._sayT);
    clearInterval(this._resumeIv);
    this._stopVoice(); // Kokoro path: kill any in-flight PCM + pending synth
    try {
      if (this._utter) { this._utter.onend = null; this._utter.onerror = null; } // stale handler must not clobber new state
      if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    } catch {}
    this.speaking = false;
  }

  // ---- neural voice (Kokoro = English booths, Piper = HYPE Spanish) ---------------
  // Workers synthesize short lines off-thread; playback goes through the audio
  // engine's voice bus so crowd ducking is unchanged. Same interrupt semantics as
  // the browser path: play-by-play barges in, asides/color wait. A persona names
  // its engine by which map it carries (`kokoro:` or `piper:`); we warm only that
  // one, and a line falls back to browser speech until its engine is ready.

  _engState(engine) { return engine === 'piper' ? this._piper : this._tts; }

  // resolve {engine, voice} for this persona+register if its engine is ready and
  // the voice is in the loaded pack; else null → browser fallback for this line
  _neuralVoice(reg) {
    const P = PERSONAS[this.mode];
    if (!P) return null;
    const r = reg === 'ana' ? 'ana' : 'pbp';
    if (P.kokoro && this._tts?.state === 'ready' && this._tts.voices?.has(P.kokoro[r])) {
      return { engine: 'kokoro', voice: P.kokoro[r] };
    }
    if (P.piper && this._piper?.state === 'ready' && this._piper.voices?.has(P.piper[r])) {
      return { engine: 'piper', voice: P.piper[r] };
    }
    return null;
  }

  _warmNeural() {
    const P = PERSONAS[this.mode];
    if (!P) return;
    if (this.voiceEngine === 'cloud') return this._warmEleven();
    if (this.voiceEngine !== 'neural') return;
    if (P.kokoro) this._warmTts();
    if (P.piper) this._warmPiper();
  }

  // ---- premium voice (ElevenLabs via tools/tts-proxy) ------------------------------
  // Highest tier of the ladder: one GET probe when a persona engages; if the
  // Worker exists AND has its key, every line synthesizes server-side (mp3 →
  // the same voice bus). Any failure retires the tier for the session and the
  // in-browser engines carry on — same graceful-degrade contract as the rest.

  _warmEleven() {
    if (this._el || this._elDead || this.mode === 'off') return;
    const cfg = typeof window !== 'undefined' && window.BHATBALL_TTS;
    if (!cfg?.url || typeof fetch === 'undefined') { this._elDead = true; return; }
    this._el = { state: 'probing', url: cfg.url.replace(/\/$/, ''), voices: cfg.voices || null, reqId: 0, pending: null, ctl: null };
    const bail = () => { this._el = null; this._elDead = true; };
    Promise.race([
      fetch(this._el.url).then((r) => r.json()),
      new Promise((_, rej) => setTimeout(() => rej(new Error('probe timeout')), 6000)),
    ]).then((j) => {
      if (!this._el) return;
      if (j?.ok && j.configured) { this._el.state = 'ready'; console.log('[booth] elevenlabs ready'); }
      else bail();
    }).catch(bail);
  }

  // {voice} if the premium tier is live for this persona+register, else null.
  // window.BHATBALL_TTS.voices overrides the persona defaults per deploy.
  _elevenVoice(reg) {
    if (this._el?.state !== 'ready') return null;
    const map = this._el.voices?.[this.mode] || PERSONAS[this.mode]?.eleven;
    const id = map?.[reg === 'ana' ? 'ana' : 'pbp'];
    return id ? { voice: id } : null;
  }

  _sayEleven(line, reg, interrupt, e, ev) {
    if (!interrupt && this.speaking) return;
    if (interrupt) this._stopVoice();
    const el = this._el;
    const id = ++el.reqId;
    this.speaking = true;
    this.audio.duckCrowd(this._duckFor(e));
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    el.pending = { id, reg };
    el.ctl = ctl;
    // watchdog: a synth that never lands must not hold the mic OR mute the moment
    clearTimeout(this._voiceWd);
    this._voiceWd = setTimeout(() => {
      if (el.pending?.id !== id) return;
      el.pending = null;
      try { ctl?.abort(); } catch {}
      this._elFail(line, reg, e, 'timeout');
    }, 6500);
    fetch(el.url, {
      method: 'POST',
      signal: ctl?.signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        text: line,
        voice: ev.voice,
        // excitement → performance: less stability + more style = bigger call
        settings: {
          stability: Math.max(0.2, 0.55 - 0.3 * e),
          style: Math.min(0.75, 0.1 + 0.6 * e),
          similarity_boost: 0.8,
        },
      }),
    }).then((r) => {
      if (!r.ok) throw new Error(`http ${r.status}`);
      return r.arrayBuffer();
    }).then((buf) => {
      if (!this._el || el.pending?.id !== id) return; // superseded/barged-in
      el.pending = null;
      clearTimeout(this._voiceWd);
      if (this.mode === 'off' || !this.voiceOn || this.audio.muted) { this._voiceDone(); return; }
      this._voiceNode = this.audio.playVoiceWav(buf, () => this._voiceDone()); // decodeAudioData handles mp3
      if (!this._voiceNode) { this._voiceDone(); return; }
      this._voiceWd = setTimeout(() => this._voiceDone(), 15000); // backstop
    }).catch((err) => {
      if (!this._el || el.pending?.id !== id) return;
      el.pending = null;
      clearTimeout(this._voiceWd);
      this._elFail(line, reg, e, err);
    });
  }

  _elFail(line, reg, e, err) {
    console.warn('[booth] elevenlabs failed → in-browser voice:', String(err));
    this._el = null;
    this._elDead = true; // retire the tier for the session
    // replay this line down the ladder so the moment isn't silent
    this._say(line, reg, true, e);
  }

  _sayNeural(line, reg, interrupt, nv, e = 0.3) {
    if (!interrupt && this.speaking) return;
    if (interrupt) this._stopVoice(); // barge-in: drop current audio + pending synth
    const P = PERSONAS[this.mode];
    const base = reg === 'ana' ? (P.anaRate ?? 1) : (P.rate ?? 1);
    const rate = base * (1 + 0.18 * (e - 0.35)); // excitement bends the pace
    const eng = this._engState(nv.engine);
    const id = ++eng.reqId;
    this.speaking = true;
    this.audio.duckCrowd(this._duckFor(e));
    // Piper synthesizes fixed-rate; excitement lands at playback instead (a
    // touch of pitch shift comes with it — free adrenaline)
    const pbRate = nv.engine === 'piper' ? Math.max(0.92, Math.min(1.12, 1 + 0.1 * (e - 0.35))) : 1;
    eng.pending = { id, reg, rate: pbRate };
    // watchdog: if synthesis never returns, release the mic so the booth flows
    clearTimeout(this._voiceWd);
    this._voiceWd = setTimeout(() => this._voiceDone(), 4500 + line.length * 90);
    const msg = { t: 'gen', id, text: line, voice: nv.voice };
    if (nv.engine === 'kokoro') msg.speed = Math.max(0.7, Math.min(1.45, rate));
    eng.worker.postMessage(msg);
  }

  _onNeuralAudio(m, engine) {
    const eng = this._engState(engine);
    const req = eng?.pending;
    if (!req || req.id !== m.id) return; // superseded by a newer/interrupting line
    eng.pending = null;
    const data = m.pcm || m.wav;
    if (!data || this.mode === 'off' || !this.voiceOn || this.audio.muted) { this._voiceDone(); return; }
    clearTimeout(this._voiceWd);
    this._voiceNode = m.pcm
      ? this.audio.playVoicePCM(m.pcm, m.sampleRate, () => this._voiceDone(), req.rate ?? 1)
      : this.audio.playVoiceWav(m.wav, () => this._voiceDone(), req.rate ?? 1);
    if (!this._voiceNode) { this._voiceDone(); return; } // no audio graph → caption only
    // backstop in case onended is dropped (WAV length unknown until decoded)
    const secs = m.pcm ? m.pcm.length / (m.sampleRate || 24000) : 12;
    this._voiceWd = setTimeout(() => this._voiceDone(), secs * 1000 + 600);
  }

  _voiceDone() {
    clearTimeout(this._voiceWd);
    this._voiceNode = null;
    this.speaking = false;
    this.audio.duckCrowd(this.mode === 'off' ? 1 : 0.8);
  }

  _stopVoice() {
    clearTimeout(this._voiceWd);
    if (this._tts) this._tts.pending = null;   // invalidate any in-flight synthesis
    if (this._piper) this._piper.pending = null;
    if (this._el) { this._el.pending = null; try { this._el.ctl?.abort(); } catch {} }
    if (this._voiceNode) { try { this._voiceNode.onended = null; this._voiceNode.stop(); } catch {} this._voiceNode = null; }
  }

  _warmTts() {
    if (this.mode === 'off' || this._tts || this._ttsDead) return;
    if (typeof Worker === 'undefined') { this._ttsDead = true; return; }
    const gpu = typeof navigator !== 'undefined' && !!navigator.gpu;
    this._tts = { state: 'loading', worker: null, reqId: 0, pending: null, voices: null };
    try {
      const w = new Worker('./src/tts-worker.js', { type: 'module' });
      this._tts.worker = w;
      let progressAt = performance.now();
      w.onmessage = (e) => {
        const m = e.data;
        if (!this._tts) return;
        if (m.t === 'progress') progressAt = performance.now();
        else if (m.t === 'ready') {
          this._tts.state = 'ready';
          this._tts.voices = new Set(m.voices || []);
          console.log('[booth] kokoro ready —', this._tts.voices.size, 'voices,', gpu ? 'webgpu' : 'wasm');
        } else if (m.t === 'fail') { console.warn('[booth] kokoro fail →browser speech:', m.err); this._killTts(); }
        else if (m.t === 'audio') this._onNeuralAudio(m, 'kokoro');
      };
      w.onerror = () => this._killTts();
      w.postMessage({
        t: 'init', cdn: TTS_CDN, model: TTS_MODEL,
        device: gpu ? 'webgpu' : 'wasm', dtype: gpu ? 'q4f16' : 'q8', warmVoice: 'bm_george',
      });
      // stalled/blocked download → give up silently, browser speech stays
      const watch = setInterval(() => {
        if (!this._tts || this._tts.state === 'ready') return clearInterval(watch);
        if (performance.now() - progressAt > 40000) { clearInterval(watch); this._killTts(); }
      }, 5000);
    } catch { this._killTts(); }
  }

  _killTts() {
    try { this._tts?.worker?.terminate(); } catch {}
    this._tts = null;
    this._ttsDead = true; // browser speech carries the English booths from here
  }

  _warmPiper() {
    if (this.mode === 'off' || this._piper || this._piperDead) return;
    if (typeof Worker === 'undefined') { this._piperDead = true; return; }
    const list = PERSONAS[this.mode]?.piper;
    const voiceList = list ? [...new Set([list.pbp, list.ana])] : [];
    this._piper = { state: 'loading', worker: null, reqId: 0, pending: null, voices: null };
    try {
      const w = new Worker('./src/piper-worker.js', { type: 'module' });
      this._piper.worker = w;
      let progressAt = performance.now();
      w.onmessage = (e) => {
        const m = e.data;
        if (!this._piper) return;
        if (m.t === 'progress') progressAt = performance.now();
        else if (m.t === 'ready') {
          this._piper.state = 'ready';
          this._piper.voices = new Set(m.voices || []);
          console.log('[booth] piper ready —', [...this._piper.voices].join(', '));
        } else if (m.t === 'fail') { console.warn('[booth] piper fail →browser speech:', m.err); this._killPiper(); }
        else if (m.t === 'audio') this._onNeuralAudio(m, 'piper');
      };
      w.onerror = () => this._killPiper();
      w.postMessage({ t: 'init', cdn: PIPER_CDN, voiceList, warmVoice: voiceList[0] });
      const watch = setInterval(() => {
        if (!this._piper || this._piper.state === 'ready') return clearInterval(watch);
        if (performance.now() - progressAt > 45000) { clearInterval(watch); this._killPiper(); }
      }, 5000);
    } catch { this._killPiper(); }
  }

  _killPiper() {
    try { this._piper?.worker?.terminate(); } catch {}
    this._piper = null;
    this._piperDead = true; // browser speech carries HYPE from here
  }

  // audio panel: mute the spoken voice but keep the captions
  setVoice(on) {
    this.voiceOn = on;
    localStorage.setItem('pp-voice', on ? '1' : '0');
    if (!on) this._stopSpeech();
  }

  syncMute() {
    if (this.audio.muted) this._stopSpeech();
  }

  _show(line, who) {
    if (!this.ticker || !this.captions) return;
    const speaker = document.createElement('b');
    speaker.textContent = who;
    this.ticker.replaceChildren(speaker,' '+line);
    this.ticker.classList.remove('hidden');
    this.ticker.style.opacity = 1;
    clearTimeout(this._tickT);
    this._tickT = setTimeout(() => { this.ticker.style.opacity = 0; }, 4200);
  }

  _hideTicker() {
    if (this.ticker) { this.ticker.style.opacity = 0; this.ticker.classList.add('hidden'); }
  }
}
