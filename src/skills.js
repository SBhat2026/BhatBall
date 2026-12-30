// One button, two intents. Holding keeps the ball close. A quick tap commits
// to a rolling push, even if no opponent is lined up to beat.
export function gateAhead(h, opponents) {
  let nearest = 2.25, gate = null;
  for (const o of opponents) {
    if (o.isGK || o.stunT > 0 || o.tackleT > 0) continue;
    const dx = o.pos.x - h.pos.x, dz = o.pos.z - h.pos.z;
    const forward = dx * h.heading.x + dz * h.heading.z;
    const side = dx * h.heading.z - dz * h.heading.x;
    if (forward > 0.7 && forward < nearest && Math.abs(side) < 0.42) {
      gate = o;
      nearest = forward;
    }
  }
  return gate;
}

export function strikeType(height, power, stamina) {
  if (height > 0.75) return 'volley';
  return power >= 0.74 && power <= 0.9 && stamina >= 0.15 ? 'drive' : 'shot';
}
