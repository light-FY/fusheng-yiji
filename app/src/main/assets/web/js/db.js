/* 浮生一记 · 本地数据层（IndexedDB）
   四张表：entries 日记 / places 地点 / images 图片 / marks 自定义标记 / meta 设置
   所有数据只在本机，不上传任何服务器。 */

(function (g) {
  'use strict';

  const NAME = 'fusheng-yiji';
  const VER = 1;
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      const req = indexedDB.open(NAME, VER);
      req.onupgradeneeded = function (e) {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('entries')) {
          const s = db.createObjectStore('entries', { keyPath: 'id' });
          s.createIndex('createdAt', 'createdAt');
          s.createIndex('placeId', 'placeId');
        }
        if (!db.objectStoreNames.contains('places')) {
          const p = db.createObjectStore('places', { keyPath: 'id' });
          p.createIndex('createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains('images')) {
          db.createObjectStore('images', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('marks')) {
          db.createObjectStore('marks', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
      req.onblocked = function () { reject(new Error('数据库被占用，请关闭其他窗口')); };
    });
    return dbp;
  }

  function wrap(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function store(name, mode) {
    const db = await open();
    return db.transaction(name, mode || 'readonly').objectStore(name);
  }

  async function get(name, key) {
    return wrap((await store(name)).get(key));
  }

  async function all(name) {
    return wrap((await store(name)).getAll());
  }

  async function allBy(name, index, value) {
    return wrap((await store(name)).index(index).getAll(value));
  }

  async function put(name, val) {
    return wrap((await store(name, 'readwrite')).put(val));
  }

  async function bulkPut(name, list) {
    if (!list || !list.length) return;
    const db = await open();
    return new Promise(function (resolve, reject) {
      const tx = db.transaction(name, 'readwrite');
      const s = tx.objectStore(name);
      list.forEach(function (v) { s.put(v); });
      tx.oncomplete = function () { resolve(true); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error); };
    });
  }

  async function del(name, key) {
    return wrap((await store(name, 'readwrite')).delete(key));
  }

  async function clear(name) {
    return wrap((await store(name, 'readwrite')).clear());
  }

  async function count(name) {
    return wrap((await store(name)).count());
  }

  async function meta(key, def) {
    const row = await get('meta', key);
    return row ? row.value : def;
  }

  async function setMeta(key, value) {
    return put('meta', { key: key, value: value });
  }

  async function stats() {
    const [entries, places, images, marks] = await Promise.all([
      all('entries'), all('places'), all('images'), all('marks')
    ]);
    let chars = 0;
    let withPlace = 0;
    entries.forEach(function (e) {
      chars += (e.text || '').length;
      if (e.placeId) withPlace++;
    });
    return {
      entries: entries.length,
      places: places.length,
      images: images.length,
      marks: marks.length,
      chars: chars,
      withPlace: withPlace
    };
  }

  g.DB = {
    open: open, get: get, all: all, allBy: allBy, put: put, bulkPut: bulkPut,
    del: del, clear: clear, count: count, meta: meta, setMeta: setMeta, stats: stats
  };
})(window);
