// Run with Playwright. IKE_FIELD_PHOTO optionally selects a fresh photo of the known cedar plank.
'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const stockPhoto=process.env.IKE_PRICING_STOCK_PHOTO;
const photo = process.env.IKE_FIELD_PHOTO || path.join(__dirname, 'Original-board-photo.jpg');
const fixturePin = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8').match(/const DEFAULT_ENGINE_PIN = '(\d+)'/)[1];
const types = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.css': 'text/css',
  '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

function serveRelease(request, response) {
  const resource = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const file = path.resolve(__dirname, '.' + resource);
  if (!file.startsWith(__dirname + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    response.writeHead(404);
    return response.end();
  }
  response.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream'});
  fs.createReadStream(file).pipe(response);
}

async function run(browser, origin, width, height, centsPerFoot, expected, mobile, stock=false) {
  const options = {viewport: {width, height}, hasTouch: true};
  if (mobile) {
    options.userAgent = mobile === 'iPad' ? 'Mozilla/5.0 (Macintosh; Intel Mac OS X) AppleWebKit/605.1.15 Safari/605.1.15'
      : 'Mozilla/5.0 (iPhone; CPU iPhone OS like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1';
  }
  const context = await browser.newContext(options);
  if (mobile) await context.addInitScript(device => {
    Object.defineProperty(navigator, 'platform', {get: () => device === 'iPad' ? 'MacIntel' : 'iPhone'});
    Object.defineProperty(navigator, 'maxTouchPoints', {get: () => 5});
  }, mobile);
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    let stationOpened = false, externalStationRequests = 0, rateReads = 0;
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) {
        if (stationOpened) externalStationRequests++;
        if (url.pathname.endsWith('/rpc/ike_order_shop_rates')) {
          rateReads++;
          return route.fulfill({json: centsPerFoot ? [{species:'Cedar', centsPerFoot}] : []});
        }
        return route.abort();
      }
      return route.continue();
    });
    await page.goto(origin+'/index.html?surface=engine');
    await page.waitForFunction(() => window.__darkSkyReleaseGateState === 'clear');
    for (const digit of fixturePin) await page.getByRole('button',{name:digit,exact:true}).click();
    const unlock = page.getByRole('button',{name:'Unlock Engine Room'});
    if (await unlock.isVisible()) await unlock.click();
    await page.locator('#engineOperateVessels').click();
    await page.locator('article[data-project-id="ikes-wood-signs"]').getByRole('button',{name:/workstation/i}).click();
    await page.locator('[data-fleet-dock-action="preview"][data-project-id="ikes-wood-signs"]').click();
    await page.getByRole('button',{name:/open private preview/i}).click();
    await page.waitForURL('**/countercraft.html?preview=1*');
    stationOpened = true;
    await page.locator('#ccBegin').click();
    if (mobile) {
      const [picker] = await Promise.all([
        page.waitForEvent('filechooser'), page.locator('#ccTake').click()
      ]);
      assert.equal(await picker.element().getAttribute('capture'), 'environment');
      assert.equal(picker.isMultiple(), false);
      assert(!await page.locator('#ccCamera').isVisible());
      await picker.setFiles(stock?stockPhoto:photo);
    } else {
      await page.locator('#ccFile').setInputFiles(stock?stockPhoto:photo);
    }
    assert((await page.locator('#ccPrice').innerText()).includes(expected));
    assert(rateReads > 0);
    assert.equal(await page.locator('#ccBoardOptions').evaluate(el => el.open), false);
    if(stock)assert.equal(await page.locator('#ccPhotoMeasurement').count(),0);
    else assert.match(await page.locator('#ccPhotoMeasurement').innerText(), /23 9\/16 in long × 9 1\/4 in wide/);
    assert.equal(await page.locator('#ccApp').evaluate(el => getComputedStyle(el).outlineStyle), 'none');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1));
    if (mobile) {
      const proof = await page.locator('#ccPrice').innerText();
      await page.locator('#ccBoardOptions summary').first().click();
      const [retake] = await Promise.all([
        page.waitForEvent('filechooser'), page.locator('#ccTake').click()
      ]);
      assert.equal(await retake.element().getAttribute('capture'), 'environment');
      await retake.setFiles([]);
      await page.locator('#ccBoardOptions summary').first().click();
      assert.equal(await page.locator('#ccPrice').innerText(), proof);
      assert((await page.locator('#ccPrice').innerText()).includes(expected));
    }
    if(stock&&mobile==='iPhone'){
      await page.locator('#ccBoardOptions summary').first().click();
      await page.locator('#ccPricingInches').fill('30');
      await page.locator('#ccApplyPricingLength').click();
      expected='$30.00 · Cedar · 2.5 ft';
      assert.equal(await page.locator('#ccPrice').innerText(),expected);
      assert.equal(await page.locator('#ccPhotoMeasurement').count(),0);
    }
    await page.locator('#ccWording').fill('Test sign');
    await page.locator('#ccPlacement').check();
    await page.locator('#ccNext').click();
    await page.locator('#ccSampleContact').click();
    await page.locator('#ccNext').click();
    assert((await page.locator('.cc-price').innerText()).split(/\n+/).join(' · ').includes(expected));
    await page.locator('#ccApproval').check();
    await page.locator('#ccNext').click();
    await page.locator('#ccShopReview').waitFor();
    assert((await page.locator('#ccApp').innerText()).includes(expected));
    await page.locator('#ccShopReview').click();
    assert((await page.locator('.cc-price').innerText()).includes(expected));
    if(!stock)assert.match(await page.locator('#ccApp').innerText(),/23 9\/16/);
    assert.equal(externalStationRequests, 0);
    console.log('PASS private workstation photo through shop review', width, expected, mobile || 'saved photo');
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium', args:['--no-sandbox']});
  const server = http.createServer(serveRelease);
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    await run(browser,origin,1194,834,900,'$17.67','iPad');
    await run(browser,origin,393,852,1200,'$23.56','iPhone');
    await run(browser,origin,393,852,0,'No current rate for Cedar');
    if(stockPhoto){
      await run(browser,origin,1194,834,900,'About $18.00','iPad',true);
      await run(browser,origin,393,852,1200,'About $24.00','iPhone',true);
      await run(browser,origin,393,852,0,'No current rate for Cedar',undefined,true);
    }
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => {console.error(error); process.exitCode=1;});
