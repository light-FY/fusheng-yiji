/* 浮生一记 · 备份包加密
   格式： "FSYJ1" (5B) + salt(16B) + iv(12B) + AES-GCM 密文
   密钥由用户口令经 PBKDF2-SHA256 派生，服务器/他人拿到文件也解不开。 */

(function (g) {
  'use strict';

  const MAGIC = new Uint8Array([0x46, 0x53, 0x59, 0x4A, 0x31]); // FSYJ1
  const ITER = 150000;

  function hasCrypto() {
    return !!(g.crypto && g.crypto.subtle && g.crypto.subtle.importKey);
  }

  function rand(n) {
    const b = new Uint8Array(n);
    g.crypto.getRandomValues(b);
    return b;
  }

  async function deriveKey(password, salt) {
    const base = await g.crypto.subtle.importKey(
      'raw', new TextEncoder().encode(password), { name: 'PBKDF2' }, false, ['deriveKey']
    );
    return g.crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: ITER, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function isEncrypted(blob) {
    if (!blob || blob.size < 5) return false;
    const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
    for (let i = 0; i < 5; i++) if (head[i] !== MAGIC[i]) return false;
    return true;
  }

  async function wrap(data, password) {
    if (!hasCrypto()) throw new Error('当前环境不支持加密');
    const salt = rand(16);
    const iv = rand(12);
    const key = await deriveKey(password, salt);
    const buf = data instanceof Blob ? await data.arrayBuffer() : data.buffer || data;
    const ct = new Uint8Array(await g.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv }, key, buf
    ));
    return new Blob([MAGIC, salt, iv, ct], { type: 'application/octet-stream' });
  }

  async function unwrap(blob, password) {
    if (!hasCrypto()) throw new Error('当前环境不支持解密');
    const buf = await blob.arrayBuffer();
    const u8 = new Uint8Array(buf);
    if (u8.length < 5 + 16 + 12 + 16) throw new Error('加密包不完整');
    const salt = u8.slice(5, 21);
    const iv = u8.slice(21, 33);
    const ct = u8.slice(33);
    const key = await deriveKey(password, salt);
    let plain;
    try {
      plain = await g.crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, ct);
    } catch (e) {
      throw new Error('口令不对，或文件已损坏');
    }
    return new Blob([plain], { type: 'application/zip' });
  }

  g.CRYPT = {
    hasCrypto: hasCrypto,
    isEncrypted: isEncrypted,
    wrap: wrap,
    unwrap: unwrap
  };
})(window);
