import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:980,height:680}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e); console.error(e)});
  await page.goto(process.argv[2] || 'http://127.0.0.1:8147/');
  await page.click('#btnPrefs');
  await page.selectOption('#pref-quality','fast');
  await page.selectOption('#pref-angle','wide');
  await page.selectOption('#pref-stripes','checks');
  await page.uncheck('#pref-tags');
  await page.uncheck('#pref-map');
  await page.click('#preferences button:text("Done")');
  await page.click('#gridA > :nth-child(4)');
  await page.reload();
  assert.equal(await page.inputValue('#pref-quality'),'fast');
  assert.equal(await page.locator('#gridA .sel').textContent(),'GER');
  await page.click('#btnStart');
  await page.waitForFunction(()=>window.pp.game?.namesApplied);
  assert.ok(await page.evaluate(()=>{
    const g=window.pp.game;
    return g.cam.mode==='wide' && !g.scene.getObjectByName('nameplate').visible && document.querySelector('#minimap').hidden;
  }));
  assert.deepEqual(errors,[]);
  console.log('Settings and team persist and apply to the match.');
} finally {await browser.close()}
