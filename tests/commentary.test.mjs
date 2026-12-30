import test from 'node:test';
import assert from 'node:assert/strict';
import {PlayByPlay,chooseAnalysis} from '../src/play-by-play.js';
const f={a:'BRA',b:'ARG',team:'Brazil',side:'A',zone:'on the left',clock:"17'",home:1,away:0};
test('keeps the actual passer, side, interceptor and keeper in the call',()=>{
  const b=new PlayByPlay();
  const line=data=>b.describe({...f,...data}).line;
  assert.match(line({type:'own',passed:true,from:'A',player:'B'}),/A finds B on the left/);
  assert.match(line({type:'own',cut:true,from:'B',player:'C',side:'B'}),/C cuts out the pass from B/);
  assert.match(line({type:'shot',player:'D',kind:'volley',dist:17.8}),/volley from 18/);
  assert.match(line({type:'save',player:'G',side:'B',held:true}),/G holds D’s volley/);
  assert.match(line({type:'goal',player:'E'}),/^E scores! BRA 1–0 ARG/);
  assert.match(line({type:'goal',player:'F',og:true}),/Own goal by F/);
});
test('analyst only speaks a verified option',()=>{
  assert.equal(chooseAnalysis(' 1\n',['live']),'live');
  for (const invalid of ['99','goal','0',null,'1 followed by invented play']) assert.equal(chooseAnalysis(invalid,['live']),null);
});
