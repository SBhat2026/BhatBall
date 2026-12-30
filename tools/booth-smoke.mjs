import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const b=await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  const page=await b.newPage({viewport:{width:800,height:560}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e);console.error(e)});
  page.on('console',m=>{if(['error','log'].includes(m.type())) console.error(m.text().slice(0,240))});
  await page.goto(process.argv[2] || 'http://127.0.0.1:8147/');
  await page.click('#audioBtn');
  await page.selectOption('#analyst','ollama');
  await page.waitForFunction(()=>window.pp.booth._llm?.state==='ready',null,{timeout:8000});
  await page.click('#btnStart');
  await page.waitForFunction(()=>window.pp.game?.match);
  await page.evaluate(()=>{
    const {booth,game}=window.pp;
    game.paused=true;
    booth._llm.worker.addEventListener('message',e=>console.log('worker',JSON.stringify(e.data)));
    game.composer.render = () => {};
    const m=game.match;
    booth.evt('shot',{p:m.seats.H,dist:18,kind:'volley'});
  });
  const caption=await page.textContent('#ticker');
  console.log(caption);
  assert.match(caption,/volley from 18/);
  await page.waitForFunction(()=>document.querySelector('#ticker b')?.textContent==='Gary',null,{timeout:7500});
  console.log('Local model response',await page.textContent('#ticker'));
  assert.deepEqual(errors,[]);
} finally {await b.close()}
