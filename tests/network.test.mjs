import test from 'node:test';
import assert from 'node:assert/strict';
import { Net, RemoteInput } from '../src/net.js';
import { PlaybackDelay } from '../src/netview.js';

test('steady playback trims buffering, jitter increases it within bounds', () => {
  const d = new PlaybackDelay();
  for (let i=0;i<120;i++) d.observe(1/30);
  assert.ok(d.seconds <= 0.046);
  for (let i=0;i<20;i++) d.observe(i%2 ? 0.01 : 0.12);
  assert.ok(d.seconds > 0.1 && d.seconds <= 0.15);
});
test('congestion skips obsolete positions but preserves kicks and goals', () => {
  const frames = [], n = new Net();
  n.ws = {readyState:1, bufferedAmount:65536, send:s => frames.push(JSON.parse(s))};
  n.cast({k:'snap'});
  n.sendInput({a:{x:1,z:0}});
  n.sendInput({e:[{type:'shoot'}]});
  n.cast({k:'goal'});
  assert.deepEqual(frames.map(m => m.d.k || m.d.e[0].type), ['shoot','goal']);
});
test('disconnect releases directional controls and pending actions', () => {
  const r = new RemoteInput();
  r.apply({a:{x:2,z:0},s:true,e:[{type:'pass'}]});
  assert.equal(r.moveDir().x,1);
  r.reset();
  assert.deepEqual(r.moveDir(), {x:0,z:0});
  assert.equal(r.sprinting(),false);
  assert.deepEqual(r.takeEvents(),[]);
});
