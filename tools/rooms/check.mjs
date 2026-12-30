import WebSocket from 'ws';
import assert from 'node:assert/strict';

const base = process.argv[2] || 'ws://127.0.0.1:8787';
const code = Array.from({length:4}, () => String.fromCharCode(65+Math.floor(Math.random()*26))).join('');
function connect(t, token) {
  const ws = new WebSocket(base + '/' + code, { origin:'http://localhost:3080' });
  const inbox = [];
  ws.on('message', data => inbox.push(JSON.parse(data)));
  ws.on('open', () => ws.write({ t, name:'Demo', token }));
  ws.write = m => ws.send(JSON.stringify(m));
  ws.take = async t => {
    const end = Date.now()+5000;
    while (Date.now()<end) {
      const i = inbox.findIndex(m => m.t === t);
      if (i >= 0) return inbox.splice(i,1)[0];
      await new Promise(r => setTimeout(r,10));
    }
    throw new Error('Timed out waiting for '+t+' (received '+inbox.map(m=>m.t)+')');
  };
  return ws;
}
try {
  let host = connect('create');
  const h = await host.take('created');
  assert.equal(h.code, code);
  assert.match((await connect('create').take('err')).msg, /in use/);
  let guest = connect('join');
  const g = await guest.take('joined');
  assert.equal(g.id,1);
  assert.equal((await guest.take('roster')).roster[0].token,undefined);
  guest.write({t:'input', from:0, d:{s:true}});
  assert.equal((await host.take('input')).from,1);
  guest.write({t:'team', idx:3});
  await guest.take('roster');
  guest.terminate();
  await host.take('left');
  assert.match((await connect('resume','bad').take('err')).msg,/expired/);
  guest = connect('resume',g.token);
  assert.equal((await guest.take('joined')).id,1);
  assert.equal((await guest.take('roster')).roster[1].team,3);
  host.terminate();
  await guest.take('roster');
  host = connect('resume',h.token);
  assert.ok((await host.take('created')).resumed);
  assert.equal((await host.take('join')).id,1);
  guest.write({t:'cast',d:{k:'fake'}});
  host.write({t:'cast',d:{k:'snap'}});
  assert.equal((await guest.take('cast')).d.k,'snap');
  // Measure the full route separately from rendering or the inbox poll interval.
  const samples=[];
  host.on('message',raw=>{
    const m=JSON.parse(raw);
    if(m.t==='ping') host.write({t:'to',id:m.from,d:{k:'pong',ts:m.ts}});
  });
  for(let i=0;i<15;i++) {
    const elapsed=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('No pong')),3000);
      guest.once('message',raw=>{
        clearTimeout(timer);
        const d=JSON.parse(raw).d;
        assert.equal(d.k,'pong');
        resolve(performance.now()-d.ts);
      });
      guest.write({t:'ping',ts:performance.now()});
    });
    await guest.take('cast');
    samples.push(Math.round(elapsed));
  }
  samples.sort((a,b)=>a-b);
  console.log('15 guest-host-guest samples without rendering (ms)',{min:samples[0],median:samples[7],max:samples.at(-1)});
  host.write({t:'leave'});
  assert.equal((await guest.take('cast')).d.k,'hostleft');
  console.log('Passed admission, roles, team pick, guest and host resume, snapshots and shutdown.');
} catch (err) { console.error(err); process.exit(1); }
