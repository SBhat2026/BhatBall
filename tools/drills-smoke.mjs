import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage({viewport:{width:900,height:600}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e);console.error(e)});
  await page.goto((process.argv[2] || 'http://127.0.0.1:8147/')+'?drill=corner');
  for (const kind of ['corner','throwin']) {
    await page.waitForFunction(kind => window.pp.game?.match.setPiece?.kind===kind && window.pp.game.guide.line.visible,kind);
    const prev = await page.evaluate(()=>window.pp.game.match.setPiece.taker.idx);
    await page.keyboard.press('Tab');
    await page.locator('#tabGrid .chip').nth(prev===2?1:2).click();
    assert.notEqual(await page.evaluate(()=>window.pp.game.match.setPiece.taker.idx), prev);
    await page.mouse.move(478,261);
    await page.keyboard.down('Space');
    await page.waitForTimeout(640);
    console.log(kind,await page.textContent('#restart'));
    await page.keyboard.up('Space');
    await page.waitForFunction(()=>window.pp.game.match.state==='PLAY' && !window.pp.game.guide.line.visible);
    await page.keyboard.press('r');
    await page.waitForFunction(kind=>window.pp.game.match.setPiece?.kind===kind,kind);
    await page.keyboard.press('t');
  }
  await page.keyboard.press('Escape');
  await page.waitForSelector('#menu:visible');
  assert.deepEqual(errors,[]);
  console.log('Both deliveries, taker changes, repeat, swap and exit passed.');
} finally { await browser.close(); }
