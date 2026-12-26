// Run: node tests/zbor.cjs — Zbor: posamezni glasovi iz full.musicxml in posodobitev ob novi reviziji (GitHub je posnemanje)
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
const part = (id, name, notes) => `<part id="${id}">` + notes.map((n, i) => `<measure number="${i + 1}">${i ? '' : '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>'}<note><pitch><step>${n[0]}</step><octave>${n[1]}</octave></pitch><duration>4</duration></note></measure>`).join('') + '</part>';
const xml = (names) => `<?xml version="1.0"?><score-partwise version="4.0"><part-list>${names.map((n, i) => `<score-part id="P${i}"><part-name>${n}</part-name></score-part>`).join('')}</part-list>` +
  part('P0', 'S', [['E', 5], ['D', 5]]) + part('P1', 'A', [['C', 5], ['B', 4]]) + part('P2', 'T', [['G', 3], ['G', 3]]) + part('P3', 'B', [['C', 3], ['G', 2]]) + '</score-partwise>';
let setRev = '1', rev = 'r1', full = xml(['S', 'A', 'T', 'B']);
(async () => {
  const server = http.createServer((req, res) => {
    let n = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (n === '/') n = '/index.html';
    fs.readFile(path.join(root, n), (e, d) => { if (e) { res.writeHead(404).end(); return; } res.setHeader('Content-Type', n.endsWith('.html') ? 'text/html' : n.endsWith('.js') ? 'application/javascript' : 'application/octet-stream'); res.end(d); });
  });
  await new Promise(r => server.listen(0, 'localhost', r));
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  try {
    const ctx = await browser.newContext(); const errors = [];
    await ctx.route(/https:\/\/(fonts|cdnjs)\./, r => r.abort());
    await ctx.route('https://api.github.com/**', r => {
      const p = new URL(r.request().url()).pathname.replace('/repos/T/zbor-note', '');
      if (p === '/contents/scores.json') return r.fulfill({ body: JSON.stringify([{ id: 'zr-test', title: 'Test zbor', comp: 'X', pages: 1, pdf: 'scores/zr-test.pdf', rev }]) });
      if (p === '/contents/sets.json') return r.fulfill({ body: JSON.stringify([{ id: 'polnocnica-test', name: 'Test potega', date: '2026-12-24', items: ['z:zr-test', 'z:zr-test'] }, { id: 'set-1', name: 'Testni nastop', rev: setRev, date: '2026-12-24', items: [setRev === '2' ? 'z:zr-test#Uvod – popravljen' : 'z:zr-test#Uvod', 'z:zr-test#Darovanje', setRev === '2' ? 'c:301#Konec' : 'z:zr-test#Konec'], prev: [['z:zr-test', 'z:zr-test', 'z:zr-test']] }]) });
      if (p === '/contents/scores/zr-test.pdf') return r.fulfill({ body: pdf });
      if (p === '/contents/out/zr-test') return r.fulfill({ body: JSON.stringify([{ name: '1.musicxml' }, { name: 'full.musicxml' }]) });
      if (p === '/contents/out/zr-test/full.musicxml') return r.fulfill({ body: full });
      if (p === '/contents/out/zr-test/1.musicxml') return r.fulfill({ body: xml(['Piano', 'Piano2']) });
      if (p === '' ) return r.fulfill({ body: '{}' });
      return r.fulfill({ status: 404, body: '{}' });
    });
    const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); // vrstici z gumbi pokaže šele dotik na sredino strani
    { const click = page.click.bind(page); page.click = async (sel, o) => { if (/^#r-/.test(sel) && await page.evaluate(() => { const r = document.querySelector('#reader'); return !!r && !r.hidden && r.classList.contains('quiet'); })) { await page.waitForSelector('#stage canvas'); await page.waitForTimeout(150); const v = page.viewportSize(); await page.mouse.click(v.width / 2, v.height * 0.45); await page.waitForTimeout(350); } return click(sel, o); }; }
    await page.goto(`http://localhost:${server.address().port}`);
    const notes = () => page.evaluate(() => new Promise(r => { const q = indexedDB.open('pesmarica', 2); q.onsuccess = () => { const g = q.result.transaction('meta').objectStore('meta').get('notes'); g.onsuccess = () => { r((g.result || {})['z:zr-test'] || null); q.result.close(); }; }; }));
    const waitNotes = async (ok) => { for (let i = 0; i < 80; i++) { const d = await notes(); if (d && ok(d)) return d; await page.waitForTimeout(250); } throw new Error('note niso prišle'); };
    await page.click('#tab-zbor'); await page.click('[data-zsetup]');
    await page.fill('[data-repo]', 'T/zbor-note'); await page.fill('[data-tok]', 'tok'); await page.click('[data-ok]');
    const n1 = await waitNotes(() => true);
    const d1 = { v: n1.voices, names: n1.voiceNames, ev: n1.ev.map(e => [e[2], e[3]]) };
    assert.equal(d1.v, 4); assert.deepEqual(d1.names, ['S', 'A', 'T', 'B']);
    assert.deepEqual(d1.ev.filter(e => e[1] === 2).map(e => e[0]), [55, 55], 'tenor ostane tenor');
    assert.deepEqual(d1.ev.filter(e => e[1] === 3).map(e => e[0]), [48, 43], 'bas ostane bas');
    console.log('Checking new revision');
    rev = 'r2'; full = full.replace('<step>G</step><octave>3</octave>', '<step>A</step><octave>3</octave>');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await waitNotes(d => d.ev.some(e => e[2] === 57 && e[3] === 2));
    console.log('Checking prebuilt set');
    await page.click('#tab-zbor'); await page.click('[data-editset="set-1"]');
    assert.deepEqual(await page.locator('.setlab').allTextContents(), ['Uvod', 'Darovanje', 'Konec']);
    await page.click('[data-setplayat="0"]'); await page.waitForFunction(() => document.querySelector('#r-sub').textContent.startsWith('Uvod · 1/3'));
    await page.click('#r-plan-next'); await page.waitForFunction(() => document.querySelector('#r-sub').textContent.startsWith('Darovanje · 2/3'));
    setRev = '2'; await page.reload(); await page.click('#tab-zbor'); await page.waitForTimeout(2500);
    assert.equal(await page.locator('[data-editset="set-1"]').count(), 1, 'nastop se ne podvoji');
    await page.click('[data-editset="set-1"]'); assert.equal(await page.locator('.setlab').first().textContent(), 'Uvod – popravljen');
    assert.ok((await page.locator('.setrow2').nth(2).textContent()).includes('Maša 5'), 'zamenjana skladba');
    console.log('Checking swipe to next song');
    const drag = async d => { await page.mouse.move(400, 400); await page.mouse.down(); await page.mouse.move(400 + d / 2, 400, { steps: 4 }); await page.mouse.move(400 + d, 400, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(700); };
    const sub = () => page.textContent('#r-sub');
    await page.click('[data-setplayat="0"]'); await page.waitForTimeout(700);
    assert.ok(await page.evaluate(() => document.querySelector('#reader').classList.contains('quiet')), 'ob odprtju se vidijo samo note');
    await drag(-250); assert.ok((await sub()).includes('2/3'), 'poteg dela v vsakem nastopu');
    await page.evaluate(() => { location.hash = ''; }); await page.waitForTimeout(600); await page.reload(); await page.click('#tab-zbor');
    await page.click('[data-editset="polnocnica-test"]'); await page.click('[data-setplayat="0"]'); await page.waitForTimeout(700);
    await drag(-250); assert.ok((await sub()).includes('2/2'), 'poteg odpre naslednjo skladbo');
    await drag(250); assert.ok((await sub()).includes('1/2'), 'poteg nazaj odpre prejšnjo skladbo');
    const up = async d => { await page.mouse.move(400, 500); await page.mouse.down(); await page.mouse.move(402, 500 - d / 2, { steps: 4 }); await page.mouse.move(403, 500 - d, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(900); };
    await up(260); assert.ok((await sub()).includes('2/2'), 'poteg navzgor odpre naslednjo skladbo');
    assert.ok(await page.evaluate(() => document.querySelector('#reader').classList.contains('quiet')), 'po potegu navzgor se vidijo samo note');
    await up(260); assert.ok((await sub()).includes('2/2'), 'na koncu ostane pri zadnji');
    await up(-260); assert.ok((await sub()).includes('1/2'), 'poteg navzdol odpre prejšnjo skladbo');
    await up(-260); assert.ok((await sub()).includes('1/2') && await page.evaluate(() => !document.querySelector('#reader').hidden), 'pri prvi skladbi poteg navzdol ne zapre not');
    await up(260); await page.click('#r-plan-prev'); await page.waitForTimeout(700); assert.ok((await sub()).includes('1/2'), 'gumb Prejšnja');
    await up(260); await page.click('#r-back'); await page.waitForTimeout(700);
    assert.equal(await page.locator('.plan-actions [data-playset]').count(), 2, 'nadaljuj in od začetka');
    await page.click('[data-playset][data-at="1"]'); await page.waitForTimeout(700); assert.ok((await sub()).includes('2/2'), 'nadaljuje, kjer je ostal');
    { // z dvema prstoma navzdol: ven iz not
      const cd = await page.context().newCDPSession(page), P = (y, n = 2) => [{ x: 300, y, id: 1 }, { x: 420, y, id: 2 }].slice(0, n), T = (type, touchPoints) => cd.send('Input.dispatchTouchEvent', { type, touchPoints });
      const two = async d => { await T('touchStart', P(200, 1)); await T('touchStart', P(200)); for (let i = 1; i <= 8; i++) { await T('touchMove', P(200 + d * i / 8)); await page.waitForTimeout(25); } await page.waitForTimeout(60); await T('touchEnd', []); await page.waitForTimeout(900); };
      const hidden = () => page.evaluate(() => document.querySelector('#reader').hidden);
      await two(30); assert.ok(!await hidden() && (await sub()).includes('2/2'), 'kratek poteg z dvema prstoma ne zapre');
      await two(350); assert.ok(await hidden(), 'poteg z dvema prstoma navzdol zapre note');
      await page.click('[data-playset][data-at="1"]'); await page.waitForTimeout(700); assert.ok(!await hidden() && (await sub()).includes('2/2'), 'po izhodu nadaljuje');
    }
    await page.click('#r-plan-list'); assert.equal(await page.locator('.dropset [data-go]').count(), 2, 'seznam nastopa');
    await page.click('.dropset [data-go="0"]'); await page.waitForTimeout(700); assert.ok((await sub()).includes('1/2'), 'skok s seznama');
    await page.click('#r-plan-list'); await page.click('.dropset [data-go="1"]'); await page.waitForTimeout(700); assert.ok((await sub()).includes('2/2'));
    if (process.env.SHOT) { await page.click('#stage', { position: { x: 400, y: 400 } }); await page.waitForTimeout(300); await page.screenshot({ path: process.env.SHOT }); }
    await drag(250); assert.ok((await sub()).includes('1/2'));
    console.log('Checking player layout');
    await page.click('#r-play'); await page.waitForTimeout(600); await page.click('#pl-play'); await page.waitForTimeout(400);
    const boxes = await page.evaluate(() => { const b = q => document.querySelector(q).getBoundingClientRect(); return { stage: b('#stage').bottom, bar: b('#playerbar').top, h: b('#playerbar').height, bottom: b('#playerbar').bottom, vh: innerHeight }; });
    assert.ok(boxes.stage <= boxes.bar + 1 && boxes.h < 70 && Math.abs(boxes.bottom - boxes.vh) < 1, 'predvajalnik ne prekriva not ' + JSON.stringify(boxes));
    await page.click('#pl-more'); const vb = await page.locator('#playerbar .vb:visible').evaluateAll(bs => bs.map(b => { const r = b.getBoundingClientRect(); return [r.left, r.right, b.scrollWidth <= b.clientWidth + 1]; }));
    assert.ok(vb.length && vb.every((b, i) => b[2] && (!i || b[0] >= vb[i - 1][1] || b[0] < vb[i - 1][0])), 'gumbi glasov se ne prekrivajo');
    await page.click('#pl-close'); await page.waitForTimeout(300); assert.equal(await page.evaluate(() => document.querySelector('#stage').getBoundingClientRect().bottom), boxes.vh);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ passed: true, voices: d1.names, revision: true }));
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
