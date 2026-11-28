/* DOM 烟测：在 jsdom + fake-indexeddb 里真实跑一遍启动、写作、阅读、地图
   目的不是像素，而是抓运行时异常与渲染断链。 */

const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const fidb = require('fake-indexeddb');

const SITE = path.resolve(__dirname, '..', 'preview', 'site');
const results = [];

function ok(name, detail) {
  results.push(['PASS', name]);
  console.log('  PASS  ' + name + (detail ? '  ' + detail : ''));
}
function fail(name, err) {
  results.push(['FAIL', name]);
  console.log('  FAIL  ' + name + '  ' + (err && err.message || err));
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}

const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => {
  const m = String(e && e.message || e);
  if (/Could not parse CSS|Not implemented|Error: Could not/i.test(m)) return;
  errors.push(m);
});

const html = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
const dom = new JSDOM(html, {
  url: 'https://app.local/index.html',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
  virtualConsole: vc
});
const win = dom.window;
Object.defineProperty(win, 'devicePixelRatio', { value: 3, configurable: true });

// ---- 环境补齐 ----
win.indexedDB = new fidb.IDBFactory();
win.IDBKeyRange = fidb.IDBKeyRange;
win.crypto = require('crypto').webcrypto;
win.TextEncoder = TextEncoder;
win.TextDecoder = TextDecoder;
win.URL.createObjectURL = () => 'blob:stub';
win.URL.revokeObjectURL = () => {};
win.requestAnimationFrame = cb => setTimeout(() => cb(Date.now()), 0);
win.cancelAnimationFrame = id => clearTimeout(id);
win.onerror = (msg, src, line, col, err) => {
  errors.push('window.onerror: ' + msg + ' @' + line + ':' + col + (err && err.stack ? '\n' + err.stack : ''));
};
win.addEventListener('unhandledrejection', e => {
  errors.push('unhandledrejection: ' + (e.reason && e.reason.stack || e.reason));
});

// Blob polyfill（jsdom 的 Blob 有时缺 arrayBuffer）
if (!win.Blob || !win.Blob.prototype.arrayBuffer) {
  win.Blob = class Blob {
    constructor(parts, opts) {
      this._parts = parts || [];
      this.type = (opts && opts.type) || '';
      this.size = this._parts.reduce((n, p) => n + (p.byteLength || p.size || 0), 0);
    }
    async arrayBuffer() {
      const bufs = [];
      for (const p of this._parts) {
        if (p instanceof Uint8Array) bufs.push(Buffer.from(p));
        else if (p instanceof ArrayBuffer) bufs.push(Buffer.from(p));
        else if (p && p._parts) bufs.push(Buffer.from(await p.arrayBuffer()));
        else if (typeof p === 'string') bufs.push(Buffer.from(p));
      }
      const b = Buffer.concat(bufs);
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    }
    slice(a, b) { return new win.Blob([this._parts[0].slice(a, b)]); }
  };
}

function loadJs(name) {
  const code = fs.readFileSync(path.join(SITE, 'js', name), 'utf8');
  win.eval(code);
}

const wait = ms => new Promise(r => setTimeout(r, ms));

async function until(fn, timeout, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try {
      if (fn()) return true;
    } catch (e) { /* keep waiting */ }
    await wait(40);
  }
  throw new Error('timeout waiting for ' + label);
}

(async () => {
  console.log('== fusheng-yiji DOM smoke test ==');

  try {
    ['util.js', 'db.js', 'zip.js', 'crypto.js', 'map.js'].forEach(loadJs);
    loadJs('app.js');

    await until(() => win.__test && win.__test.state, 4000, '__test hook');
    ok('scripts evaluated', 'app.js parsed and ran');

    await until(() => win.document.querySelector('#tl-sub') && win.document.querySelector('#tl-sub').textContent !== '—',
      4000, 'boot render');
    const sub0 = win.document.querySelector('#tl-sub').textContent;
    assert(/尚未落笔/.test(sub0), 'empty state expected, got: ' + sub0);
    assert(win.document.querySelector('.empty'), 'empty placeholder missing');
    ok('first-run empty state', sub0);
  } catch (e) {
    fail('boot', e);
  }

  try {
    const DB = win.DB;
    const now = Date.now();
    const place = {
      id: 'p1', name: '武康路', address: '上海市徐汇区', lat: 31.2093, lng: 121.4365,
      hidden: 0, createdAt: now - 86400000, updatedAt: now - 86400000
    };
    await DB.put('places', place);
    await DB.put('entries', {
      id: 'e1', text: '梧桐叶子落了一半。', createdAt: now - 3600000, updatedAt: now - 3600000,
      placeId: 'p1', mood: 'calm', imageIds: []
    });
    await DB.put('entries', {
      id: 'e2', text: '一整天没出门。', createdAt: now - 5 * 86400000, updatedAt: now - 5 * 86400000,
      placeId: null, mood: 'tired', imageIds: []
    });
    await win.__test.refresh();
    const items = win.document.querySelectorAll('#tl-scroll .tl-item');
    assert(items.length === 2, 'expected 2 timeline items, got ' + items.length);
    const sub = win.document.querySelector('#tl-sub').textContent;
    assert(/共 2 记/.test(sub), 'sub line wrong: ' + sub);
    assert(win.document.querySelector('#tl-scroll .month'), 'month header missing');
    assert(/梧桐叶子落了一半/.test(win.document.querySelector('#tl-scroll').innerHTML), 'entry text not rendered');
    ok('timeline renders entries', items.length + ' items, ' + sub);
  } catch (e) {
    fail('timeline render', e);
  }

  try {
    win.__test.openCompose(null);
    const sheet = win.document.querySelector('#compose');
    assert(sheet.classList.contains('on'), 'compose modal not opened');
    const ta = win.document.querySelector('#c-text');
    ta.value = '今天在江边站了很久。';
    ta.dispatchEvent(new win.Event('input'));
    assert(win.document.querySelector('#c-count').textContent === '10',
      'char counter wrong: ' + win.document.querySelector('#c-count').textContent);

    // 选个心情
    win.document.querySelector('#c-mood').click();
    assert(win.document.querySelector('#mood-bar').classList.contains('on'), 'mood bar not open');
    const moodCells = win.document.querySelectorAll('#mood-grid .mood-cell');
    assert(moodCells.length >= 6, 'mood cells missing: ' + moodCells.length);
    moodCells[1].click();
    assert(win.document.querySelector('#c-mood-t').textContent === '欢喜',
      'mood not applied: ' + win.document.querySelector('#c-mood-t').textContent);
    ok('compose: input, counter, mood picker', '6+ moods, label updates');

    // 天气
    win.document.querySelector('#c-weather').click();
    assert(win.document.querySelector('#weather-bar').classList.contains('on'), 'weather bar not open');
    assert(!win.document.querySelector('#mood-bar').classList.contains('on'), 'mood bar should close');
    const wxCells = Array.prototype.slice.call(win.document.querySelectorAll('#weather-grid .wx-cell'));
    assert(wxCells.length === 8, 'weather options: ' + wxCells.length);
    const rainCell = wxCells.filter(function (c) { return c.dataset.wx === 'rain'; })[0];
    assert(rainCell, 'no rain option');
    rainCell.click();
    assert(win.document.querySelector('#c-weather-t').textContent === '雨',
      'weather label wrong: ' + win.document.querySelector('#c-weather-t').textContent);
    assert(win.document.querySelector('#c-weather-ico').innerHTML.indexOf('svg') >= 0, 'weather icon missing');
    ok('compose: weather picker', wxCells.length + ' options, label + icon update');

    win.document.querySelector('#c-save').click();
    await until(() => !win.document.querySelector('#compose').classList.contains('on'), 3000, 'compose close');
    const all = await win.DB.all('entries');
    assert(all.length === 3, 'entry not saved, count=' + all.length);
    const saved = all.filter(e => e.text === '今天在江边站了很久。')[0];
    assert(saved && saved.mood === 'joy', 'saved entry mood wrong');
    assert(saved.weather === 'rain', 'saved entry weather wrong: ' + saved.weather);
    await until(() => win.document.querySelectorAll('#tl-scroll .tl-item').length === 3, 3000, 'timeline refresh');
    assert(/wx-tag/.test(win.document.querySelector('#tl-scroll').innerHTML), 'weather tag not rendered in timeline');
    ok('save entry closes sheet and updates timeline', '3 entries, mood + weather persisted');
  } catch (e) {
    fail('compose + save', e);
  }

  try {
    win.__test.openRead('e1');
    assert(win.document.querySelector('#read').classList.contains('on'), 'read modal not opened');
    assert(/梧桐叶子落了一半/.test(win.document.querySelector('#r-body').innerHTML), 'read body empty');
    assert(win.document.querySelector('#r-place'), 'place chip missing in read view');
    ok('read view', 'text + place chip');
    win.document.querySelector('#r-back').click();
    assert(!win.document.querySelector('#read').classList.contains('on'), 'read modal not closed');
    ok('read close', 'back button works');
  } catch (e) {
    fail('read view', e);
  }

  try {
    win.__test.switchTab('map');
    await until(() => win.document.querySelector('#map-markers .pin'), 4000, 'map marker');
    const pins = win.document.querySelectorAll('#map-markers .pin');
    assert(pins.length === 1, 'expected 1 pin, got ' + pins.length);
    assert(win.document.querySelector('#map-tiles'), 'tile layer missing');
    ok('map tab', pins.length + ' pin rendered');

    pins[0].dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    await until(() => win.document.querySelector('#map-sheet').classList.contains('on'), 3000, 'place sheet');
    assert(/武康路/.test(win.document.querySelector('#ms-title').textContent), 'sheet title wrong');
    ok('pin tap opens place sheet', win.document.querySelector('#ms-title').textContent);

    const toggle = win.document.querySelector('#ms-toggle');
    assert(toggle, 'hide toggle missing');
    toggle.click();
    await wait(400);
    const ph = await win.DB.get('places', 'p1');
    assert(ph.hidden === 1, 'hidden flag not persisted');
    await until(() => win.document.querySelectorAll('#map-markers .pin').length === 0, 3000, 'pin removed');
    assert(/已隐藏/.test(win.document.querySelector('#pl-scroll').innerHTML), 'hidden badge missing after hide');
    ok('hide place marker', 'persisted + pin removed');

    // 隐藏之后从「地点」重新进入并显示回来
    win.__test.switchTab('places');
    await wait(160);
    const card = win.document.querySelector('#pl-scroll .place-card');
    assert(card, 'no place card after hiding');
    card.click();
    await wait(320);
    assert(win.document.querySelector('#map-sheet').classList.contains('on'), 'sheet did not reopen');
    const tg2 = win.document.querySelector('#ms-toggle');
    assert(tg2, 'toggle missing when re opened');
    assert(/显示/.test(tg2.textContent), 'toggle should offer 显示, got: ' + tg2.textContent);
    tg2.click();
    await wait(350);
    const pins2 = win.document.querySelectorAll('#map-markers .pin');
    assert(pins2.length === 1, 'marker did not come back: ' + pins2.length);
    const p2 = await win.DB.get('places', 'p1');
    assert(p2.hidden === 0, 'hidden flag not cleared');
    ok('unhide marker works', pins2.length + ' pin back');
  } catch (e) {
    fail('map tab', e);
  }

  try {
    const m = win.__test.state.map;
    assert(m, 'map instance missing');

    // 1) 视野中心应与设定坐标一致（GCJ-02 图源下往返换算不能漂）
    m.setView(31.2304, 121.4737, 14);
    const c0 = m.getCenter();
    const d0 = Math.hypot((c0.lat - 31.2304) * 111000, (c0.lng - 121.4737) * 95000);
    assert(d0 < 1, 'setView/getCenter mismatch: ' + d0.toFixed(2) + ' m');

    // 2) 零位移拖动后中心必须原地不动（旧实现在此处会跳约 500 米）
    m._pan(0, 0);
    const c1 = m.getCenter();
    const d1 = Math.hypot((c1.lat - 31.2304) * 111000, (c1.lng - 121.4737) * 95000);
    assert(d1 < 1, 'zero-drag shifted center by ' + d1.toFixed(1) + ' m');
    ok('pan is CRS-safe', 'zero-drag drift ' + d1.toFixed(3) + ' m');

    // 3) 拖出去再拖回来，应回到原处
    m._pan(90, 40);
    m._pan(-90, -40);
    const c2 = m.getCenter();
    const d2 = Math.hypot((c2.lat - 31.2304) * 111000, (c2.lng - 121.4737) * 95000);
    assert(d2 < 3, 'round-trip drag drift ' + d2.toFixed(1) + ' m');
    ok('drag round trip', 'drift ' + d2.toFixed(2) + ' m');
  } catch (e) {
    fail('map pan', e);
  }

  try {
    const tiles = win.document.querySelectorAll('#map-tiles img');
    assert(tiles.length > 0, 'no tiles requested');
    const wpx = tiles[0].style.width;
    const expect = win.__test.state.map.opts.retina ? '128px' : '256px';
    assert(wpx === expect, 'tile css width ' + wpx + ', expected ' + expect);
    ok('retina tiling', tiles.length + ' tiles @ ' + wpx);
  } catch (e) {
    fail('retina tiling', e);
  }

  try {
    // 高层级 + 大经度：绝对像素坐标会到五千万级，超出布局定点范围就会塌成一条
    const m = win.__test.state.map;
    m.w = 415;
    m.h = 577;
    m.setView(34.7616, 113.6615, 18);

    const imgs = Array.prototype.slice.call(win.document.querySelectorAll('#map-tiles img'));
    assert(imgs.length > 0, 'no tiles at z18');

    let minL = Infinity;
    let maxR = -Infinity;
    let maxAbs = 0;
    const s = m._s;
    const tx = m._tx;
    const ty = m._ty;
    imgs.forEach(function (img) {
      const l = parseFloat(img.style.left) || 0;
      const t = parseFloat(img.style.top) || 0;
      const wd = parseFloat(img.style.width) || 0;
      // 图层内坐标 → 屏幕坐标
      const sl = l * s + tx;
      const sr = (l + wd) * s + tx;
      minL = Math.min(minL, sl);
      maxR = Math.max(maxR, sr);
      maxAbs = Math.max(maxAbs, Math.abs(l), Math.abs(t));
    });

    assert(maxAbs < 20000, 'tile offset blew up: ' + Math.round(maxAbs) + 'px');
    assert(m._TZ <= 18, 'tile zoom ' + m._TZ + ' exceeds provider max (blank tiles)');
    assert(m._TS >= 128, 'tile size degenerated: ' + m._TS);
    if (minL > 1 || maxR < m.w - 1) {
      console.log('    [diag] w=' + m.w + ' h=' + m.h + ' Z=' + m._Z + ' s=' + m._s +
        ' TZ=' + m._TZ + ' TS=' + m._TS + ' ex=' + m._ex + ' tx=' + m._tx.toFixed(2) +
        ' count=' + imgs.length);
      console.log('    [diag] tiles=' + imgs.map(function (i) {
        return (parseFloat(i.style.left) || 0) + 'x' + (parseFloat(i.style.top) || 0);
      }).join(' '));
    }
    assert(minL <= 1, 'left gap: ' + Math.round(minL));
    assert(maxR >= m.w - 1, 'right gap: tiles end at ' + Math.round(maxR) + ' < ' + m.w);
    ok('tiles stay bounded at z18', 'x ' + Math.round(minL) + '..' + Math.round(maxR) + ', |offset| ' + Math.round(maxAbs));
  } catch (e) {
    fail('high zoom tiling', e);
  }

  try {
    win.__test.switchTab('places');
    await wait(120);
    const cards = win.document.querySelectorAll('#pl-scroll .place-card');
    assert(cards.length === 1, 'expected 1 place card, got ' + cards.length);
    assert(/武康路/.test(cards[0].innerHTML), 'place name missing in card');
    ok('places tab', cards.length + ' card rendered');

    win.__test.switchTab('me');
    await wait(200);
    const meHtml = win.document.querySelector('#me-scroll').innerHTML;
    assert(/导出全部/.test(meHtml) && /导入备份/.test(meHtml), 'settings rows missing');
    assert(/地图图源/.test(meHtml), 'tile row missing');
    assert(/离 线 可用|离线可用/.test(meHtml) || /离线可用/.test(meHtml), 'about missing');
    ok('me tab', 'settings rows + about rendered');
  } catch (e) {
    fail('places/me tab', e);
  }

  try {
    win.__test.openCompose(null);
    win.__test.openPicker();
    await until(() => win.document.querySelector('#picker').classList.contains('on'), 3000, 'picker open');
    assert(win.document.querySelector('#pick-map'), 'pick map missing');
    ok('place picker opens', 'map instance created in modal');
  } catch (e) {
    fail('place picker', e);
  }

  try {
    win.__test.openCompose(null);
    await wait(250);
    const addCell = win.document.querySelector('#mood-add');
    assert(addCell, 'mood-add cell missing');
    addCell.click();
    await wait(150);
    assert(win.document.querySelector('#dlg').classList.contains('on'), 'mark dialog not open');

    const gEl = win.document.querySelector('#mk-glyph');
    const nEl = win.document.querySelector('#mk-name');
    assert(gEl && nEl, 'mark dialog inputs missing');
    gEl.value = '散';
    nEl.value = '散步';
    win.document.querySelector('#mk-ok').click();

    await until(() => win.document.querySelectorAll('#mood-grid .mood-cell[data-mood]').length === 7,
      3000, 'new mark cell in mood bar');
    const marks = await win.DB.all('marks');
    assert(marks.length === 1, 'mark not persisted: ' + marks.length);
    assert(marks[0].glyph === '散' && marks[0].color, 'mark fields wrong');
    assert(win.__test.state.compose.mood === 'mark:' + marks[0].id, 'new mark not auto-selected');
    ok('create text mark', marks[0].name + ' · ' + marks[0].color);

    win.document.querySelector('#c-cancel').click();
    await wait(200);
    assert(!win.document.querySelector('#compose').classList.contains('on'), 'compose not closed');
    ok('compose closes cleanly', '');
  } catch (e) {
    fail('create text mark', e);
  }

  try {
    win.document.querySelector('#btn-filter').click();
    await wait(120);
    assert(win.document.querySelector('#filter').classList.contains('on'), 'filter sheet not open');

    const opts = Array.prototype.slice.call(win.document.querySelectorAll('#f-body .f-opt'));
    assert(opts.length >= 4, 'filter options missing: ' + opts.length);
    const labels = opts.map(function (o) { return o.textContent.replace('✓', '').trim(); });
    assert(labels[0] === '全部时间', 'first option should be 全部时间: ' + labels[0]);
    assert(labels.some(function (l) { return /最近 7 天/.test(l); }), 'no 7-day option');

    // 按 7 天筛：3 条都在 7 天内
    const d7 = opts.filter(function (o) { return /最近 7 天/.test(o.textContent); })[0];
    d7.click();
    await wait(150);
    assert(!win.document.querySelector('#filter').classList.contains('on'), 'sheet should close after pick');
    let items = win.document.querySelectorAll('#tl-scroll .tl-item');
    assert(items.length === 3, '7-day filter should keep 3, got ' + items.length);
    assert(/近 7 天 · 3 记/.test(win.document.querySelector('#tl-sub').textContent),
      'subtitle wrong: ' + win.document.querySelector('#tl-sub').textContent);
    ok('filter: last 7 days', items.length + ' 记');

    // 自定义到 2020 年：应为空，并出现「看全部」
    win.document.querySelector('#btn-filter').click();
    await wait(120);
    win.document.querySelector('#f-from').value = '2020-01-01';
    win.document.querySelector('#f-to').value = '2020-01-31';
    win.document.querySelector('#f-apply').click();
    await wait(150);
    items = win.document.querySelectorAll('#tl-scroll .tl-item');
    assert(items.length === 0, 'custom range should be empty, got ' + items.length);
    const sub2 = win.document.querySelector('#tl-sub').textContent;
    assert(/1月1日 – 1月31日/.test(sub2), 'range label wrong: ' + sub2);
    const allBtn = win.document.querySelector('#tl-all');
    assert(allBtn, 'no 看全部 button in filtered empty state');
    ok('filter: custom range empty state', sub2);

    allBtn.click();
    await wait(150);
    items = win.document.querySelectorAll('#tl-scroll .tl-item');
    assert(items.length === 3, 'back to all should show 3, got ' + items.length);
    assert(win.__test.state.filter.mode === 'all', 'filter state not reset');
    ok('filter: reset to all', items.length + ' 记');

    const saved = await win.DB.meta('settings', {});
    assert(saved.filter && saved.filter.mode === 'all', 'filter not persisted in settings');
    ok('filter persisted', 'settings.filter saved');
  } catch (e) {
    fail('time filter', e);
  }

  try {
    win.__test.state.settings.enc = false;
    win.HTMLAnchorElement.prototype.click = function () { };
    await win.__test.doExport();
    await wait(200);
    const toastText = win.document.querySelector('#toast').textContent;
    if (toastText) console.log('    (toast) ' + toastText);
    assert(!win.document.querySelector('#progress').classList.contains('on'), 'progress overlay stuck after export');
    const last = await win.DB.meta('lastBackupAt', 0);
    assert(last > 0, 'lastBackupAt not recorded');
    ok('export with text marks', 'completed, no crash');
  } catch (e) {
    fail('export', e);
  }

  console.log('');
  if (errors.length) {
    console.log('RUNTIME ERRORS (' + errors.length + '):');
    errors.slice(0, 6).forEach(e => console.log('  ! ' + e.split('\n')[0]));
  }
  const bad = results.filter(r => r[0] === 'FAIL');
  console.log((bad.length || errors.length) ? 'FAILED' : 'ALL ' + results.length + ' DOM CHECKS PASSED');
  process.exit(bad.length ? 1 : 0);
})();
