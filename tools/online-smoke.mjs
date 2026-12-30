// Two isolated players and an actual relay. Pass the game URL and optionally
// a local Worker URL (otherwise this exercises the configured public service).
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const url = process.argv[2] || 'http://127.0.0.1:8147';
const browser = await chromium.launch(process.env.METAL ? { channel:'chromium',args:['--use-angle=metal'] } : { args:['--enable-unsafe-swiftshader'] });
const errors = [];
const player = async () => {
  const page = await browser.newPage({ viewport:{ width:800,height:540 } });
  page.on('pageerror', err => { console.error(err.message); errors.push(err.message); });
  if (process.env.FAST) await page.addInitScript(()=>localStorage.setItem('studs-up.preferences.v1','{"quality":"fast"}'));
  await page.addInitScript(endpoint => {
    if (endpoint) window.BHATBALL_ROOMS = endpoint;
    const Base = WebSocket;
    window.WebSocket = class extends Base {
      constructor(...args) { super(...args); window.roomSocket = this; }
    };
  }, process.argv[3]);
  return page;
};
try {
  const h = await player(), g = await player();
  await h.goto(url+'/?hosted');
  await h.click('#btnLAN');
  await h.click('#btnHost');
  await h.waitForSelector('#lobbyRoom:visible');
  const code = await h.textContent('#roomCode');
  await g.goto(url+'/?hosted&room='+code);
  await g.click('#btnJoin');
  await h.waitForSelector('#rosterList > :nth-child(2)');
  await h.click('#btnLan1v1');
  await g.waitForFunction(() => window.pp.game?.view?.myIdx() >= 0);
  const seat = await g.evaluate(() => window.pp.game.view.myKey);
  console.log('Match live, seat', seat);
  await g.evaluate(() => { window.before = window.pp.game; window.roomSocket.close(); });
  await g.waitForFunction(() => window.pp.game === window.before && window.pp.game.recoveries === 1 && window.pp.game?.view?.myIdx() >= 0);
  assert.equal(await g.evaluate(() => window.pp.game.view.myKey), seat);
  await g.waitForFunction(() => window.pp.game.view.buf.length >= 6);
  await g.waitForTimeout(4200); // allow two new ping samples after the socket resumes
  console.log(await g.evaluate(() => [document.querySelector('#netPill').textContent,
    Math.round(window.pp.game.view.delay.seconds*1000)+'ms interpolation']));
  await h.evaluate(() => {
    const m=window.pp.game.match;
    m.enterSetPiece('corner',m.teamB,-52.3,-33.8);
  });
  await g.waitForFunction(()=>window.pp.game?.guide.line.visible);
  await g.waitForSelector('#restart:visible');
  await g.keyboard.down('Space');
  await g.waitForTimeout(680);
  await g.keyboard.up('Space');
  await h.waitForFunction(()=>window.pp.game.match.state==='PLAY');
  await g.waitForFunction(()=>!window.pp.game.guide.line.visible);
  console.log('Guest corner delivered and preview cleared.');
  assert.deepEqual(errors,[]);
  console.log('Online match and live seat recovery passed.');
} finally { await browser.close(); }
