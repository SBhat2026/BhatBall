import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene} from 'three';
import {Match} from '../src/match.js';
import {TEAMS} from '../src/teams.js';
import {delivery,restartInfo} from '../src/restarts.js';
import {encodeSnapshot} from '../src/net.js';

for (const kind of ['corner','throwin']) for(const side of ['A','B']) {
  test(kind+' '+side+' lets the player choose the taker and lands on the preview',()=>{
    const m = new Match(new Scene(), {teamADef:TEAMS[0],teamBDef:TEAMS[1],diffKey:'classic',
      lengthMin:5,seats:[{key:'1',side}],hooks:{banner:()=>{}}});
    const team=m.team(side);
    m.enterSetPiece(kind,team,kind==='corner'?52.5*team.dir:8,34*team.dir);
    const prev=m.setPiece.taker;
    assert.equal(prev.seatKey,'1');
    assert.ok(m.switchControlled('1',prev.idx===4?3:4));
    assert.notEqual(m.setPiece.taker,prev);
    assert.equal(prev.rig.holdBall,false);
    const descriptor=restartInfo(m);
    assert.equal(encodeSnapshot(m).restart.name,m.seats['1'].name);
    const aim={x:team.dir*40,z:1};
    const k=delivery(descriptor,aim,.84,true);
    assert.ok(k.range>delivery(descriptor,aim,0).range);
    assert.ok(k.arc.length<54*3);
    m._setPieceUpdate(.01,{}, {'1':[{type:'shoot',power:.84,aim}]});
    assert.equal(m.state,'SETPIECE');
    m.setPiece.t=3;
    m._setPieceUpdate(.01,{},{});
    assert.equal(m.state,'PLAY');
    assert.equal(m.ball.lastTouch,m.seats['1']);
    assert.equal(m.seats['1'].rig.holdBall,false);
    let lastVy; for(let i=0;i<180;i++){
      m.ball.step(1/60);
      if(i>1 && lastVy<0 && m.ball.vel.y>=0) break; lastVy=m.ball.vel.y;
    }
    const error=Math.hypot(m.ball.pos.x-k.x,m.ball.pos.z-k.z);
    assert.ok(error<.5,'landing error '+error);
  });
}
