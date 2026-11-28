/* 浮生一记 · 基础工具 */

(function (g) {
  'use strict';

  const CN_DIGIT = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

  function uid() {
    if (g.crypto && g.crypto.randomUUID) return g.crypto.randomUUID();
    let s = '';
    const b = new Uint8Array(16);
    if (g.crypto && g.crypto.getRandomValues) g.crypto.getRandomValues(b);
    else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    for (let i = 0; i < 16; i++) s += ('0' + b[i].toString(16)).slice(-2);
    return s.slice(0, 8) + '-' + s.slice(8, 12) + '-4' + s.slice(13, 16) + '-a' + s.slice(17, 20) + '-' + s.slice(20, 32);
  }

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function cnYear(y) {
    return String(y).split('').map(function (c) { return CN_DIGIT[+c]; }).join('');
  }

  function cnMonth(m) {
    if (m <= 10) return CN_DIGIT[m];
    if (m === 11) return '十一';
    return '十二';
  }

  function cnDay(d) {
    if (d <= 10) return '初' + (d === 10 ? '十' : CN_DIGIT[d]);
    if (d < 20) return '十' + CN_DIGIT[d - 10];
    if (d === 20) return '二十';
    if (d < 30) return '廿' + CN_DIGIT[d - 20];
    return '三十';
  }

  const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function monthKey(ts) {
    const d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  }

  function monthTitle(ts) {
    const d = new Date(ts);
    return cnYear(d.getFullYear()) + '年 · ' + cnMonth(d.getMonth() + 1) + '月';
  }

  function dayTitle(ts) {
    const d = new Date(ts);
    return cnDay(d.getDate());
  }

  function dayMonth(ts) {
    const d = new Date(ts);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  function weekOf(ts) {
    return WEEK[new Date(ts).getDay()];
  }

  function timeOf(ts) {
    const d = new Date(ts);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function fullWhen(ts) {
    return dayMonth(ts) + ' ' + weekOf(ts) + ' ' + timeOf(ts);
  }

  function daysSince(ts) {
    if (!ts) return Infinity;
    return Math.floor((Date.now() - ts) / 86400000);
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function $(sel, root) {
    return (root || document).querySelector(sel);
  }

  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  let toastTimer = null;

  function toast(msg, ms) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('on'); }, ms || 2100);
  }

  function haptic(ms) {
    try {
      if (g.Android && g.Android.vibrate) g.Android.vibrate(ms || 8);
    } catch (e) { /* ignore */ }
  }

  function haversine(a, b) {
    const R = 6371000;
    const dLat = (b.lat - a.lat) * Math.PI / 180;
    const dLng = (b.lng - a.lng) * Math.PI / 180;
    const la1 = a.lat * Math.PI / 180;
    const la2 = b.lat * Math.PI / 180;
    const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function distText(m) {
    if (m < 60) return '就在附近';
    if (m < 1000) return Math.round(m) + ' 米';
    return (m / 1000).toFixed(1) + ' 公里';
  }

  function fileDateTag(d) {
    const x = d || new Date();
    return x.getFullYear() + pad2(x.getMonth() + 1) + pad2(x.getDate()) + '-' +
      pad2(x.getHours()) + pad2(x.getMinutes());
  }

  function sleep(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  function nextFrame() {
    return new Promise(function (r) {
      if (g.requestAnimationFrame) g.requestAnimationFrame(function () { r(); });
      else setTimeout(r, 16);
    });
  }

  g.U = {
    uid: uid, pad2: pad2, cnYear: cnYear, cnMonth: cnMonth, cnDay: cnDay,
    monthKey: monthKey, monthTitle: monthTitle, dayTitle: dayTitle, dayMonth: dayMonth,
    weekOf: weekOf, timeOf: timeOf, fullWhen: fullWhen, daysSince: daysSince,
    esc: esc, $: $, $$: $$, clamp: clamp, toast: toast, haptic: haptic,
    haversine: haversine, distText: distText, fileDateTag: fileDateTag,
    sleep: sleep, nextFrame: nextFrame
  };
})(window);
