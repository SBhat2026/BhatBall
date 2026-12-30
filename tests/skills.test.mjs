import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { Match } from '../src/match.js';
import { TEAMS } from '../src/teams.js';
import { rigFx } from '../src/net.js';

function fixture() {
  const calls = [];
  const m = new Match(new Scene(), {
    teamADef:TEAMS[0], teamBDef:TEAMS[1], seats:[{key:'H',side:'A'}],
    diffKey:'classic', lengthMin:5, hooks:{evt:(type,d)=>calls.push([type,d.kind])},
  });
  const h = m.seats.H;
  h.pos.set(0,0,0);
  h.heading.set(1,0,0);
  m.ball.owner=h;
  const act = (type,power=0) => m._humanActions(h,{moveDir:()=>({x:1,z:0})},[{type,power}]);
  return {m,h,act,calls};
}
test('nutmeg requires possession and a narrow gate, costs stamina, prevents spamming',()=>{
  const {m,h,act,calls}=fixture();
  const o=m.teamB.players[2];
  o.pos.set(1.6,0,0.1);
  act('nutmeg');
  assert.ok(o.stunT>0 && h.sta<1 && m.ball.owner===null);
  assert.deepEqual(calls.at(-1),['skill','nutmeg']);
  m.ball.owner=h;
  h.kickCd=0;
  act('nutmeg');
  assert.equal(m.ball.owner,h);
});
test('missing the gate releases possession without stunning a defender',()=>{
  const {m,act,calls}=fixture();
  for (const p of m.teamB.players) p.pos.z = 4;
  act('nutmeg');
  assert.equal(m.ball.owner,null);
  assert.equal(calls.length,0);
});
test('timed drive and airborne volley are distinct from ordinary strikes',()=>{
  for(const [height,power,kind] of [[0.18,0.78,'drive'],[0.18,1,'shot'],[1.4,0.7,'volley']]){
    const {m,h,act,calls}=fixture();
    m.ball.pos.y=height;
    act('shoot',power);
    assert.deepEqual(calls.at(-1),['shot',kind]);
    if(kind==='volley') assert.ok(rigFx(h.rig)&4096);
    if(kind==='drive') assert.ok(m.ball.speed()>34 && h.sta<1);
  }
});
