# TURN relay on Fly.io (coturn)

Optional legacy TURN service. Hosted rooms now use tools/rooms. This
deployment is independent and is no longer included in the web client.

**Deployed app:** `bhatball-turn` · dedicated IPv4 `77.83.142.36` · region `sjc`.


## Is the relay actually up?

```bash
node tools/turn/check.mjs
```

Probes STUN + TURN allocate on every transport the game uses (udp/tcp × 3478/443).
**Run this first** whenever Online Rooms hang: a stopped relay is invisible from
the game — the joiner just times out. If a transport is down:

```bash
fly status -a bhatball-turn
fly machine start <MACHINE_ID> -a bhatball-turn
```

Give coturn ~30s after a start before re-checking; the `--aux-server` listener
on 443 answers last, so an immediate probe there can look dead when it is fine.

**Why this keeps happening:** every `[[services]]` block in `fly.toml` must pin
`auto_stop_machines = "off"` / `auto_start_machines = false` /
`min_machines_running = 1`. A single block that omits them inherits Fly's
autostop default and can scale the whole machine to zero — which is exactly how
the relay died on 2026-07-21 (the relay-range port blocks had no autostop
settings) and stayed dead until 2026-09-06.

## Files

- `Dockerfile` — coturn 4.6 (alpine) + entrypoint.
- `entrypoint.sh` — binds coturn to Fly's `fly-global-services` (required for UDP)
  and advertises the dedicated public IPv4 via `external-ip`.
- `fly.toml` — exposes `3478/udp`, `3478/tcp`, and relay range `50000-50039/udp`.

## Recreate / redeploy from scratch

```bash
cd tools/turn/fly
fly apps create bhatball-turn
fly ips allocate-v4 -a bhatball-turn --yes          # dedicated IPv4, ~$2/mo
PW=$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)
fly secrets set -a bhatball-turn EXTERNAL_IP=<THE_IPV4> TURN_PASSWORD="$PW" --stage
fly deploy -a bhatball-turn --ha=false
```

Keep the relay password out of the game and all public files.

## Rotate the password

```bash
PW=$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)
fly secrets set -a bhatball-turn TURN_PASSWORD="$PW"   # triggers a redeploy
```

Use a service that issues short-lived TURN credentials and configure
BHATBALL_ICE_URL in index.html. Never ship the password in a public client.

## Capacity / cost

- Dedicated IPv4: ~$2/mo. Machine: shared-cpu-1x/256MB (within/near free
  allowance). Bandwidth is metered — the config caps each session to 1 Mbps.
- Relay range is 40 UDP ports (`50000-50039`). One port per ICE allocation and one allocation per TURN URL (4), so ~10 concurrent relayed players.
  Widen `min/max-port` in `entrypoint.sh` **and** add matching `[[services]]`
  blocks in `fly.toml` to scale up.
