import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const browser=await chromium.launch({channel:'chromium',args:['--use-angle=metal']});
try {
  const targets=process.argv.slice(2);
  if (!targets.length) targets.push(pathToFileURL('dist/Studs-Up/studs-up.html').href,'http://127.0.0.1:8147/dist/Studs-Up/');
  for (const url of targets) {
    const page=await browser.newPage({viewport:{width:1060,height:725}});
    const errors=[];
    page.on('pageerror',err=>{errors.push(err);console.error(err)});
    if (url.startsWith('file:')) await page.context().setOffline(true);
    await page.goto(url);
    assert.match(await page.title(),/Studs Up/);
    await page.waitForFunction(()=>window.pp && window.Peer && document.querySelectorAll('#gridA .chip').length===17);
    await page.click('#btnStart');
    await page.waitForFunction(()=>window.pp.game?.match?.state==='PLAY');
    assert.ok(await page.locator('#ticker').textContent());
    await page.keyboard.press('c');
    await page.waitForFunction(()=>window.pp.game.cam.mode==='wide' && !window.pp.game.cam.transition);
    await page.keyboard.press('Escape');
    await page.click('#btnQuitNoSave');
    await page.click('#btnPractice');
    await page.click('#cornerDrill');
    await page.waitForSelector('#restart:visible');
    assert.deepEqual(errors,[]);
    console.log('Playable match, subtitles, camera, and practice passed',url);
    await page.close();
  }
} finally {await browser.close()}
