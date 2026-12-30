# BhatBall ⚽

A FIFA-style 11v11 soccer game that runs entirely in your web browser — real ball physics, utility-based AI that adapts to how you play, several national teams with authentic formations and play styles, set pieces, skill moves, and a knockout cup.

Built with Three.js. No installs, no accounts, no downloads.

## ▶️ Play now

**https://bhatball.pages.dev** &nbsp;·&nbsp; mirror: **https://sbhat2026.github.io/BhatBall/**

Open either link and press **Kick Off**. They're identical — the `pages.dev` one
is a second domain in case a school/office filter blocks `github.io`.

> **On a locked-down computer** (school Mac, no admin, GitHub blocked, can't
> install git)? See **[DISTRIBUTION.md](DISTRIBUTION.md)** — you can run the whole
> game from a single file emailed or shared over Google Drive, and multiplayer
> still works.

## 🎮 How to play (single player)

Pick your team, an opponent (or 🎲 Random), a stadium, difficulty, and match length — then Kick Off.

| Key | Action |
|---|---|
| **WASD** / arrow keys | Move |
| **Shift** | Sprint |
| **J** | Tap = pass · hold = through ball |
| **Space** | Shoot (hold for power) |
| **I** | Finesse curl |
| **L** | Chip / lob |
| **F** | Hold for close control, tap at a defender to attempt a nutmeg |
| **Space** | Release in the lime zone for a power drive, or strike a falling ball for a volley |
| **Q** | Sombrero flick |
| **E** | Bicycle kick (when the ball is in the air) |
| **K** | Slide tackle |
| **Tab** | Switch player |
| **C** | Camera (broadcast ↔ first-person) |
| **H** | Controls panel |
| **P** / **Esc** | Pause |
| **M** | Mute |

- **Save & resume** — pause mid-match and choose *Save & return to menu*; the Resume button brings it back later.
- **Difficulties** — Chill, Classic, Legend.

## 💻 Running it locally on a Mac (optional)

Only needed if you want to play offline or hack on the code. macOS already ships with everything required:

```bash
git clone https://github.com/SBhat2026/BhatBall.git
cd BhatBall
python3 -m http.server 8000
```

Then open **http://localhost:8000** in your browser. (`python3` is preinstalled on macOS — no downloads. Any static file server works; Node.js is *not* required.)

> **No git / GitHub blocked?** A managed Mac often can't install git (it wants
> Xcode Command Line Tools). Grab the offline bundle instead — see
> **[DISTRIBUTION.md](DISTRIBUTION.md)**: `npm run dist` produces a ~650 KB zip
> (share it via Google Drive or email) and a single double-click `bhatball.html`.
> Both run with the same `python3 -m http.server`.

## 🌐 Multiplayer

Open **Online Room**, host, then share the invite link. For manual entry, use the
same connection mode and four letters. Anyone with the code can join. Play
1v1, street 3v3 or 5v5, or a knockout cup. Extra players can spectate.

| Connection | Best for | How it works |
|---|---|---|
| Hosted (new default) | Different networks or blocked WebRTC | Encrypted WebSockets to one Cloudflare Durable Object per room |
| Same Wi-Fi | Low latency on the same network | PeerJS signalling, then a direct link with internet peer fallback |
| Anywhere | Direct internet play | WebRTC with STUN. Optional short-lived TURN via BHATBALL_ICE_URL |
| LAN server | Offline local play | Run `npm ci && npm start` and open the printed LAN address on each device |

Keep the host tab open and active. Its browser runs physics and AI. Hosted
rooms reserve seats for 20 seconds during brief drops in the same tab. A
refresh loses the private reconnect token. Leaving as host ends the room.
The latency display measures a round trip through the host browser. Playback
adapts to packet timing, so actual delay depends on device and network.

### Development checks

Run `npm ci`, `npm test`, then `npm run rooms:dev` from the repo root.
In another terminal run `node tools/rooms/check.mjs`. To test two browsers,
install Chromium with `npx playwright install chromium`, serve the game on
localhost, and run `node tools/online-smoke.mjs http://localhost:3080 ws://127.0.0.1:8787`.
For a separate deployment, update the allowed origins in tools/rooms/worker.js,
use `npm run rooms:deploy`, then set BHATBALL_ROOMS in index.html to the wss
endpoint. No paid features are required. Free account quotas apply.

## Commentary

Live subtitles start on. The microphone cycles broadcast, hype, dry and off.
Use the speaker panel for caption frequency, voice and optional analysis.
The game sends verified events to spectators and players. The analyst uses
the last five calls to select a relevant factual follow-up. Late replies are
discarded, and match play never waits for inference.

- **Ollama** uses the installed gemma3:1b model on 127.0.0.1:11434. Run the game
  on localhost. If the browser or server blocks access, event captions continue.
- **Qwen** runs in a WebGPU worker after a model download. Use the hosted or
  locally served version for model workers.
- **Device** uses system speech. **Local neural** downloads Kokoro or Piper.
  Only selecting the online ElevenLabs option sends lines to the voice proxy.

Run `node tools/booth-smoke.mjs http://127.0.0.1:3080/` with Ollama and
gemma3:1b available to verify the local model against a simulated volley.

## License

MIT
