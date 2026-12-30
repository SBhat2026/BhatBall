# Studs Up

Play [Studs Up](https://bhatball.pages.dev) or open the [GitHub Pages mirror](https://sbhat2026.github.io/BhatBall/).
The project keeps its original repository, links and save keys.

Play full 11v11, a World Cup, online street matches or a private knockout cup.
The **Set pieces** practice mode lets you repeat a corner or throw-in without
affecting your career. In 11v11, choose your taker with **Tab**. Aim with the
mouse or movement keys and hold Space to extend the projected arc. Release
when the ring reaches your target. In practice, **R** repeats the delivery,
**T** swaps the drill and **Esc** returns to the menu.

**Settings** saves your camera, rendering, pitch pattern, marker, text size,
map, nameplates, hints, mouse aim and motion preferences on this device.
Automatic quality can switch to lighter rendering on slower hardware.

## 🎮 How to play (single player)

Pick your team, an opponent (or 🎲 Random), a stadium, difficulty, and match length — then Kick Off.

| Key | Action |
|---|---|
| **WASD** / arrow keys | Move |
| **Shift** | Sprint |
| **J** | Tap = pass · hold = through ball |
| **I** | Finesse curl |
| **L** | Chip / lob |
| **F** | Hold for close control, tap at a defender to attempt a nutmeg |
| **Space** | Release in the lime zone for a power drive, or strike a falling ball for a volley |
| **Q** | Sombrero flick |
| **E** | Bicycle kick (when the ball is in the air) |
| **K** | Slide tackle |
| **Tab** | Choose a player or restart taker in 11v11 |
| **C** | Cycle broadcast, tactical and first-person views |
| **H** | Controls panel |
| **P** / **Esc** | Pause |
| **M** | Mute |

- **Save & resume** — pause mid-match and choose *Save & return to menu*; the Resume button brings it back later.
- **Difficulties** — Chill, Classic, Legend.

## Run locally

With Node.js 22 and npm installed, run

```sh
git clone https://github.com/SBhat2026/BhatBall.git Studs-Up
cd Studs-Up
npm ci
npm start
```

Open http://localhost:3080. For a standalone file or zip, see
[DISTRIBUTION.md](DISTRIBUTION.md).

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

See [LICENSE](LICENSE).
