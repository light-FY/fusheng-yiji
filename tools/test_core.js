/* 核心逻辑功能测试（Node 环境，不依赖浏览器）
   覆盖：ZIP 打包/解析、加密包往返、坐标转换、墨卡托投影往返 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const WEB = path.join(ROOT, 'app', 'src', 'main', 'assets', 'web', 'js');

global.window = { crypto: require('crypto').webcrypto };

function load(name) {
  const file = path.join(WEB, name);
  vm.runInThisContext(fs.readFileSync(file, 'utf8'), { filename: file });
}

load('zip.js');
load('crypto.js');
load('map.js');

const W = global.window;
const enc = new TextEncoder();
const results = [];

function ok(name, detail) {
  results.push(['PASS', name, detail || '']);
  console.log('  PASS  ' + name + (detail ? '  ' + detail : ''));
}

function fail(name, err) {
  results.push(['FAIL', name, String(err && err.message || err)]);
  console.log('  FAIL  ' + name + '  ' + (err && err.message || err));
}

async function testZip() {
  const bin = new Uint8Array(300 * 1024);
  for (let i = 0; i < bin.length; i++) bin[i] = (i * 31 + 7) & 255;

  const text = '浮生一记 · 测试\n第二行 with ascii & emoji 🍂';
  const files = [
    { name: 'manifest.json', data: enc.encode('{"schema":1,"app":"浮生一记"}') },
    { name: 'entries.jsonl', data: enc.encode(text) },
    { name: 'images/big.webp', data: bin }
  ];

  const zip = await W.ZIP.build(files);
  const raw = new Uint8Array(await zip.arrayBuffer());
  fs.writeFileSync(path.join(ROOT, 'preview', 'test-roundtrip.zip'), Buffer.from(raw));
  ok('zip build', raw.length + ' bytes');

  const list = await W.ZIP.list(zip);
  assert.strictEqual(list.length, 3, 'entry count');
  ok('zip list', list.length + ' entries');

  const byName = new Map(list.map(e => [e.name, e]));
  for (const f of files) {
    const e = byName.get(f.name);
    assert.ok(e, 'missing entry ' + f.name);
    const got = await W.ZIP.entryBytes(zip, e);
    assert.strictEqual(got.length, f.data.length, 'length of ' + f.name);
    for (let i = 0; i < got.length; i++) {
      if (got[i] !== f.data[i]) throw new Error('byte mismatch in ' + f.name + ' at ' + i);
    }
  }
  ok('zip extract bytes identical', '3 files, incl. 300KB binary');

  const t = await W.ZIP.entryText(zip, byName.get('entries.jsonl'));
  assert.strictEqual(t, text);
  ok('zip utf-8 text', 'unicode + emoji intact');

  const crc = W.ZIP.crc32(enc.encode('123456789'));
  assert.strictEqual(crc, 0xCBF43926, 'crc32 known vector');
  ok('crc32 known vector', '0xCBF43926');
}

async function testCrypto() {
  const blob = new Blob([enc.encode('秘密的日记内容 · secret')]);
  const wrapped = await W.CRYPT.wrap(blob, '口令1234');
  const isEnc = await W.CRYPT.isEncrypted(wrapped);
  assert.strictEqual(isEnc, true);
  ok('crypto wrap', (wrapped.size) + ' bytes, magic detected');

  const plain = await W.CRYPT.unwrap(wrapped, '口令1234');
  const back = new TextDecoder().decode(await plain.arrayBuffer());
  assert.strictEqual(back, '秘密的日记内容 · secret');
  ok('crypto round trip', 'password with CJK chars');

  let threw = false;
  try {
    await W.CRYPT.unwrap(wrapped, 'wrong');
  } catch (e) {
    threw = true;
    ok('crypto wrong password rejected', e.message);
  }
  assert.ok(threw, 'wrong password must throw');

  const plainBlob = new Blob([enc.encode('not encrypted')]);
  assert.strictEqual(await W.CRYPT.isEncrypted(plainBlob), false);
  ok('crypto detects plain zip');
}

function testGeo() {
  const cities = [
    ['Shanghai', 31.2304, 121.4737],
    ['Beijing', 39.9042, 116.4074],
    ['Chengdu', 30.5728, 104.0668],
    ['Urumqi', 43.8256, 87.6168],
    ['Lhasa', 29.6520, 91.1721],
    ['Tokyo(out of CN)', 35.6762, 139.6503]
  ];
  let worst = 0;
  for (const [name, lat, lng] of cities) {
    const g = W.MapView.wgs2gcj(lat, lng);
    const b = W.MapView.gcj2wgs(g.lat, g.lng);
    const dlat = Math.abs(b.lat - lat);
    const dlng = Math.abs(b.lng - lng);
    const err = Math.max(dlat, dlng) * 111000; // 近似米
    worst = Math.max(worst, err);
    if (err > 1) throw new Error(name + ' round trip error ' + err.toFixed(3) + 'm');
  }
  ok('wgs84 <-> gcj02 round trip', 'worst ' + worst.toFixed(4) + ' m over 6 cities');

  // 上海应产生数百米量级的偏移
  const g = W.MapView.wgs2gcj(31.2304, 121.4737);
  const offset = Math.hypot((g.lat - 31.2304) * 111000, (g.lng - 121.4737) * 95000);
  assert.ok(offset > 100 && offset < 900, 'gcj offset out of expected range: ' + offset);
  ok('gcj offset magnitude', offset.toFixed(0) + ' m at Shanghai');

  // 东京不应偏移（境外不加密）
  const t = W.MapView.wgs2gcj(35.6762, 139.6503);
  assert.ok(Math.abs(t.lat - 35.6762) < 1e-12);
  ok('out of china untouched', 'Tokyo identical');

  // 投影往返
  let maxErr = 0;
  for (const z of [3, 8, 13, 15, 18]) {
    for (const lat of [-80, -33, 0, 31.23, 60, 85]) {
      const lng = 121.47;
      const p = W.MapView.project(lat, lng, z);
      const u = W.MapView.unproject(p.x, p.y, z);
      maxErr = Math.max(maxErr, Math.abs(u.lat - lat), Math.abs(u.lng - lng));
    }
  }
  assert.ok(maxErr < 1e-9, 'mercator round trip error ' + maxErr);
  ok('mercator project/unproject', 'max err ' + maxErr.toExponential(2));
}

(async () => {
  console.log('== fusheng-yiji core tests ==');
  for (const [name, fn] of [['zip', testZip], ['crypto', testCrypto], ['geo', testGeo]]) {
    try {
      await fn();
    } catch (e) {
      fail(name, e);
    }
  }

  const bad = results.filter(r => r[0] === 'FAIL');
  console.log('\n' + (bad.length ? 'FAILED ' + bad.length : 'ALL ' + results.length + ' CHECKS PASSED'));
  process.exit(bad.length ? 1 : 0);
})();
