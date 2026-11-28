/* 浮生一记 · 极简 ZIP 读写（不压缩 / 兼容解压）
   写入用 store（不压缩，图片本身已是压缩格式），读取同时支持 store 与 deflate。 */

(function (g) {
  'use strict';

  let TABLE = null;

  function table() {
    if (TABLE) return TABLE;
    TABLE = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      TABLE[i] = c >>> 0;
    }
    return TABLE;
  }

  function crc32(u8) {
    const t = table();
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) {
      crc = (crc >>> 8) ^ t[(crc ^ u8[i]) & 0xFF];
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  const enc = new TextEncoder();
  const dec = new TextDecoder('utf-8');

  function dosTime(d) {
    return ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF;
  }

  function dosDate(d) {
    return (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
  }

  function isBytes(v) {
    return !!v && (v instanceof Uint8Array ||
      Object.prototype.toString.call(v) === '[object Uint8Array]');
  }

  function isBuffer(v) {
    return !!v && (v instanceof ArrayBuffer ||
      Object.prototype.toString.call(v) === '[object ArrayBuffer]');
  }

  async function bytesOf(data) {
    if (isBytes(data)) return data;
    if (isBuffer(data)) return new Uint8Array(data);
    if (data && typeof data.arrayBuffer === 'function') {
      return new Uint8Array(await data.arrayBuffer());
    }
    throw new Error('不支持的数据类型');
  }

  /**
   * @param {{name:string,data:Blob|Uint8Array}[]} files
   * @returns {Promise<Blob>}
   */
  async function build(files, onProgress) {
    const now = new Date();
    const t = dosTime(now);
    const d = dosDate(now);
    const parts = [];
    const central = [];
    let offset = 0;

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const nameBytes = enc.encode(f.name);
      const u8 = await bytesOf(f.data);
      const crc = crc32(u8);
      const size = u8.length;

      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034B50, true);
      lh.setUint16(4, 20, true);
      lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true);
      lh.setUint16(10, t, true);
      lh.setUint16(12, d, true);
      lh.setUint32(14, crc, true);
      lh.setUint32(18, size, true);
      lh.setUint32(22, size, true);
      lh.setUint16(26, nameBytes.length, true);
      lh.setUint16(28, 0, true);

      parts.push(new Uint8Array(lh.buffer), nameBytes, f.data);
      central.push({ nameBytes: nameBytes, crc: crc, size: size, offset: offset });
      offset += 30 + nameBytes.length + size;

      if (onProgress) onProgress((i + 1) / files.length, f.name);
      if ((i & 3) === 3) await new Promise(function (r) { setTimeout(r, 0); });
    }

    let cdSize = 0;
    const cdParts = [];
    central.forEach(function (c) {
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014B50, true);
      ch.setUint16(4, 20, true);
      ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true);
      ch.setUint16(12, t, true);
      ch.setUint16(14, d, true);
      ch.setUint32(16, c.crc, true);
      ch.setUint32(20, c.size, true);
      ch.setUint32(24, c.size, true);
      ch.setUint16(28, c.nameBytes.length, true);
      ch.setUint16(30, 0, true);
      ch.setUint16(32, 0, true);
      ch.setUint16(34, 0, true);
      ch.setUint16(36, 0, true);
      ch.setUint32(38, 0, true);
      ch.setUint32(42, c.offset, true);
      cdParts.push(new Uint8Array(ch.buffer), c.nameBytes);
      cdSize += 46 + c.nameBytes.length;
    });

    const eocd = new DataView(new ArrayBuffer(22));
    eocd.setUint32(0, 0x06054B50, true);
    eocd.setUint16(4, 0, true);
    eocd.setUint16(6, 0, true);
    eocd.setUint16(8, central.length, true);
    eocd.setUint16(10, central.length, true);
    eocd.setUint32(12, cdSize, true);
    eocd.setUint32(16, offset, true);
    eocd.setUint16(20, 0, true);

    return new Blob(parts.concat(cdParts, [new Uint8Array(eocd.buffer)]), { type: 'application/zip' });
  }

  async function readRange(blob, start, len) {
    const end = Math.min(blob.size, start + len);
    return new Uint8Array(await blob.slice(start, end).arrayBuffer());
  }

  function u16(u8, i) { return u8[i] | (u8[i + 1] << 8); }

  function u32(u8, i) {
    return (u8[i] | (u8[i + 1] << 8) | (u8[i + 2] << 16) | (u8[i + 3] << 24)) >>> 0;
  }

  /**
   * 读中央目录，返回 [{name, method, csize, usize, localOffset, dataStart}]
   */
  async function list(blob) {
    if (blob.size < 22) throw new Error('文件太小，不是有效的备份包');
    const tailLen = Math.min(blob.size, 66000);
    const tail = await readRange(blob, blob.size - tailLen, tailLen);

    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail[i] === 0x50 && tail[i + 1] === 0x4B && tail[i + 2] === 0x05 && tail[i + 3] === 0x06) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error('找不到 ZIP 结尾，文件可能已损坏');

    const total = u16(tail, eocd + 10);
    const cdSize = u32(tail, eocd + 12);
    const cdOffset = u32(tail, eocd + 16);
    if (total === 0) return [];

    const cd = await readRange(blob, cdOffset, cdSize);
    const out = [];
    let p = 0;

    for (let n = 0; n < total; n++) {
      if (p + 46 > cd.length) break;
      if (u32(cd, p) !== 0x02014B50) break;
      const method = u16(cd, p + 10);
      const csize = u32(cd, p + 20);
      const usize = u32(cd, p + 24);
      const nameLen = u16(cd, p + 28);
      const extraLen = u16(cd, p + 30);
      const commentLen = u16(cd, p + 32);
      const localOffset = u32(cd, p + 42);
      const name = dec.decode(cd.subarray(p + 46, p + 46 + nameLen));
      out.push({
        name: name, method: method, csize: csize, usize: usize,
        localOffset: localOffset, dataStart: -1
      });
      p += 46 + nameLen + extraLen + commentLen;
    }

    // 补出每条的 dataStart
    for (const e of out) {
      const lh = await readRange(blob, e.localOffset, 30);
      if (lh.length < 30) { e.dataStart = -1; continue; }
      const nl = u16(lh, 26);
      const el = u16(lh, 28);
      e.dataStart = e.localOffset + 30 + nl + el;
    }
    return out;
  }

  function entryBlob(blob, entry) {
    if (entry.dataStart < 0) throw new Error('条目损坏：' + entry.name);
    return blob.slice(entry.dataStart, entry.dataStart + entry.csize);
  }

  async function entryBytes(blob, entry) {
    const raw = entryBlob(blob, entry);
    if (entry.method === 0) {
      return new Uint8Array(await raw.arrayBuffer());
    }
    if (entry.method === 8) {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('此浏览器不支持解压该备份包');
      }
      const ds = new DecompressionStream('deflate-raw');
      const stream = raw.stream().pipeThrough(ds);
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }
    throw new Error('不支持的压缩方式：' + entry.method);
  }

  async function entryText(blob, entry) {
    return dec.decode(await entryBytes(blob, entry));
  }

  g.ZIP = {
    build: build,
    list: list,
    entryBlob: entryBlob,
    entryBytes: entryBytes,
    entryText: entryText,
    crc32: crc32
  };
})(window);
