import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from 'three';
import {GameCamera} from '../src/camera.js';

test('corner, release and camera switches blend position and lens without a jump',()=>{
  const camera=new PerspectiveCamera(45,1.5,.1,600), view=new GameCamera(camera);
  const ball={pos:new Vector3(52,.18,33)};
  const hero={pos:ball.pos,heading:new Vector3(1,0,0)};
  for(const mode of ['corner','broadcast','wide','fp']){
    const sp=mode==='corner'?{kind:mode,x:52,z:33,dir:1}:null;
    if(!sp) view.mode=mode;
    const before=camera.position.clone(), lens=camera.fov;
    view.update(1/60,ball,hero,sp);
    assert.ok(before.distanceTo(camera.position)<.2);
    assert.ok(Math.abs(lens-camera.fov)<.05);
    for(let i=0;i<60;i++) view.update(1/60,ball,hero,sp);
    assert.equal(camera.fov,sp?51:45);
    assert.equal(view.transition,null);
  }
});
