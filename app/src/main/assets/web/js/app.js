/* 浮生一记 · A Record of a Floating Life
   主控制器：时间线 / 写作 / 阅读 / 地图 / 地点 / 设置 / 备份 */

(function (g) {
  'use strict';

  const U = g.U;
  const DB = g.DB;
  const $ = U.$;
  const $$ = U.$$;

  const NATIVE = !!(g.Android && g.Android.platform);
  const RETINA = (g.devicePixelRatio || 1) >= 1.5;

  const MOODS = [
    { key: 'calm', name: '平静', color: '#5F7169', glyph: '平' },
    { key: 'joy', name: '欢喜', color: '#BE8A2C', glyph: '喜' },
    { key: 'miss', name: '思念', color: '#8E7B9E', glyph: '念' },
    { key: 'sad', name: '难过', color: '#4A5D7E', glyph: '悲' },
    { key: 'fret', name: '烦忧', color: '#A6402F', glyph: '烦' },
    { key: 'tired', name: '疲惫', color: '#8A7A66', glyph: '倦' }
  ];

  const WEATHERS = [
    { key: 'sunny', name: '晴' },
    { key: 'cloudy', name: '多云' },
    { key: 'overcast', name: '阴' },
    { key: 'rain', name: '雨' },
    { key: 'thunder', name: '雷' },
    { key: 'snow', name: '雪' },
    { key: 'fog', name: '雾' },
    { key: 'wind', name: '风' }
  ];

  const WX_SVG = {
    sunny: '<circle cx="12" cy="12" r="4"/>' +
      '<path d="M12 2.8v2.2M12 19v2.2M2.8 12h2.2M19 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/>',
    cloudy: '<circle cx="8.2" cy="7.8" r="2.7"/><path d="M8.2 3.1v1.5M3.5 7.8H5M4.4 3.9l1.1 1.1"/>' +
      '<path d="M7.6 18.4h9a3.1 3.1 0 0 0 .3-6.2 4.7 4.7 0 0 0-8.8-.9 3.5 3.5 0 0 0-.5 7.1Z"/>',
    overcast: '<path d="M7.6 17.4h9a3.1 3.1 0 0 0 .3-6.2 4.7 4.7 0 0 0-8.8-.9 3.5 3.5 0 0 0-.5 7.1Z"/>',
    rain: '<path d="M7.6 15.4h9a3.1 3.1 0 0 0 .3-6.2 4.7 4.7 0 0 0-8.8-.9 3.5 3.5 0 0 0-.5 7.1Z"/>' +
      '<path d="M8.8 17.9l-.9 2.4M12 17.9l-.9 2.4M15.2 17.9l-.9 2.4"/>',
    thunder: '<path d="M7.6 14.8h9a3.1 3.1 0 0 0 .3-6.2 4.7 4.7 0 0 0-8.8-.9 3.5 3.5 0 0 0-.5 7.1Z"/>' +
      '<path d="M12.8 16.6l-2.3 3.6h2.3l-1.1 2.6"/>',
    snow: '<path d="M7.6 14.8h9a3.1 3.1 0 0 0 .3-6.2 4.7 4.7 0 0 0-8.8-.9 3.5 3.5 0 0 0-.5 7.1Z"/>' +
      '<path d="M8.6 18.4v1.8M7.7 19.3h1.8M12 19v1.8M11.1 19.9h1.8M15.4 18.4v1.8M14.5 19.3h1.8"/>',
    fog: '<path d="M4.8 9.4h14.4M6.8 12.8h9.6M4.8 16.2h14.4M6.6 19.4h10.8"/>',
    wind: '<path d="M3.8 8.6h9a2.6 2.6 0 1 0-2.6-2.6"/>' +
      '<path d="M3.8 12.6h12.4a2.4 2.4 0 1 1-2.4 2.4"/><path d="M3.8 16.6h6.2"/>'
  };

  const TILES = {
    osm: {
      name: '国际图源',
      note: 'OpenStreetMap · 境内常被墙',
      crs: 'wgs84',
      maxTileZoom: 19,
      url: function (z, x, y) {
        return 'https://tile.openstreetmap.org/' + z + '/' + x + '/' + y + '.png';
      },
      fb: function (z, x, y) {
        return 'https://tile.openstreetmap.de/' + z + '/' + x + '/' + y + '.png';
      }
    },
    amap: {
      name: '国内图源',
      note: '高德瓦片 · 境内稳定',
      crs: 'gcj02',
      maxTileZoom: 18,
      url: function (z, x, y) {
        const s = 1 + ((x + y) % 4);
        return 'https://webrd0' + s + '.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x=' +
          x + '&y=' + y + '&z=' + z;
      },
      fb: null
    }
  };

  const S = {
    view: 'timeline',
    entries: [],
    places: [],
    marks: [],
    settings: { tile: 'amap', showMarks: true },
    filter: { mode: 'all' },
    compose: null,
    editing: null,
    detailId: null,
    sheetPlace: null,
    map: null,
    pickMap: null,
    mapInited: false,
    pickPlace: null,
    busy: false
  };

  const IMG = new Map();     // id -> {blob,w,h,name,url}
  const MARK = new Map();    // id -> {blob,name,url}

  // =========================================================
  // 启动
  // =========================================================

  async function boot() {
    try {
      const st = await DB.meta('settings', null);
      if (st) S.settings = Object.assign(S.settings, st);
      S.filter = S.settings.filter || { mode: 'all' };
      await loadAll();
      buildMoodBar();
      buildWeatherBar();
      bind();
      renderAll();
      remindBackup();
    } catch (e) {
      console.error(e);
      U.toast('启动出错：' + (e && e.message ? e.message : e));
    }
  }

  async function loadAll() {
    const [entries, places, marks, images] = await Promise.all([
      DB.all('entries'), DB.all('places'), DB.all('marks'), DB.all('images')
    ]);
    entries.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    S.entries = entries;
    S.places = places;
    S.marks = marks;

    IMG.clear();
    images.forEach(function (im) { IMG.set(im.id, im); });
    MARK.clear();
    marks.forEach(function (m) { MARK.set(m.id, m); });
  }

  function saveSettings() {
    DB.setMeta('settings', S.settings);
  }

  // =========================================================
  // 通用：弹窗 / 进度 / 图片
  // =========================================================

  function dialog(opt) {
    return new Promise(function (resolve) {
      const box = $('#dlg-box');
      const hasInput = opt.input !== false;
      const type = opt.password ? 'password' : 'text';
      box.innerHTML =
        '<h4>' + U.esc(opt.title || '') + '</h4>' +
        (opt.text ? '<p>' + opt.text.replace(/\n/g, '<br>') + '</p>' : '') +
        (hasInput ? '<input type="' + type + '" id="dlg-in" placeholder="' +
          U.esc(opt.placeholder || '') + '" value="' + U.esc(opt.value || '') + '">' : '') +
        '<div class="dialog-acts">' +
        '<button class="txt-btn" id="dlg-no">' + U.esc(opt.cancelText || '取消') + '</button>' +
        '<button class="txt-btn zhu" id="dlg-ok">' + U.esc(opt.okText || '好') + '</button>' +
        '</div>';

      const mask = $('#dlg');
      mask.classList.add('on');

      const input = $('#dlg-in');
      if (input) setTimeout(function () { input.focus(); }, 60);

      function done(val) {
        mask.classList.remove('on');
        resolve(val);
      }

      $('#dlg-ok').onclick = function () {
        done(hasInput ? (input.value || '') : true);
      };
      $('#dlg-no').onclick = function () { done(null); };
      if (input) {
        input.onkeydown = function (e) {
          if (e.key === 'Enter') done(input.value || '');
        };
      }
      mask.onclick = function (e) {
        if (e.target === mask) done(null);
      };
    });
  }

  async function confirmBox(title, text, okText) {
    const r = await dialog({ title: title, text: text, input: false, okText: okText || '确定' });
    return r === true;
  }

  function progress(on, text, ratio) {
    const el = $('#progress');
    if (on) {
      el.classList.add('on');
      $('#progress-t').textContent = text || '处理中';
      $('#progress-bar').style.width = Math.round((ratio || 0) * 100) + '%';
    } else {
      el.classList.remove('on');
      $('#progress-bar').style.width = '0%';
    }
  }

  function setProgress(text, ratio) {
    $('#progress-t').textContent = text;
    $('#progress-bar').style.width = Math.round(Math.max(0, Math.min(1, ratio)) * 100) + '%';
  }

  function imgUrl(id) {
    const r = IMG.get(id);
    if (!r || !r.blob) return '';
    if (!r.url) r.url = URL.createObjectURL(r.blob);
    return r.url;
  }

  function markUrl(id) {
    const r = MARK.get(id);
    if (!r || !r.blob) return '';
    if (!r.url) r.url = URL.createObjectURL(r.blob);
    return r.url;
  }

  function thumbHtml(id) {
    const u = imgUrl(id);
    return u ? '<img src="' + u + '" alt="">' : '';
  }

  // =========================================================
  // 心情
  // =========================================================

  function moodInfo(key) {
    if (!key) return null;
    if (key.indexOf('mark:') === 0) {
      const id = key.slice(5);
      const m = MARK.get(id);
      if (!m) return null;
      const hasImg = !!m.blob;
      return {
        key: key,
        name: m.name || '标记',
        color: m.color || '#7A6A55',
        glyph: m.glyph || '记',
        url: hasImg ? markUrl(id) : ''
      };
    }
    return MOODS.filter(function (m) { return m.key === key; })[0] || null;
  }

  function moodBadge(key, size) {
    const m = moodInfo(key);
    if (!m) return '';
    const px = size || 15;
    if (m.url) {
      return '<i class="mood-dot" style="--c:' + m.color + ';width:' + px + 'px;height:' + px + 'px;overflow:hidden">' +
        '<img src="' + m.url + '" style="width:100%;height:100%;object-fit:cover">' + '</i>';
    }
    const two = (m.glyph || '').length > 1;
    return '<i class="mood-dot" style="--c:' + m.color + ';width:' + px + 'px;height:' + px + 'px;font-size:' +
      Math.round(px * (two ? 0.42 : 0.57)) + 'px;letter-spacing:0">' + U.esc(m.glyph) + '</i>';
  }

  function buildMoodBar() {
    const grid = $('#mood-grid');
    let html = '';
    MOODS.forEach(function (m) {
      html += '<button class="mood-cell" data-mood="' + m.key + '">' +
        '<span class="mood-glyph" style="--c:' + m.color + '">' + m.glyph + '</span>' +
        '<span class="mood-name">' + m.name + '</span></button>';
    });
    S.marks.forEach(function (m) {
      if (m.hidden) return;
      const info = moodInfo('mark:' + m.id);
      if (!info) return;
      const inner = info.url
        ? '<img src="' + info.url + '" alt="">'
        : U.esc(info.glyph);
      html += '<button class="mood-cell" data-mood="mark:' + m.id + '">' +
        '<span class="mood-glyph" style="--c:' + info.color + '">' + inner + '</span>' +
        '<span class="mood-name">' + U.esc(info.name) + '</span></button>';
    });
    html += '<button class="mood-cell mood-add" id="mood-add">' +
      '<span class="mood-glyph">＋</span>' +
      '<span class="mood-name">自设</span></button>';

    grid.innerHTML = html;

    $$('#mood-grid .mood-cell[data-mood]').forEach(function (btn) {
      btn.onclick = function () {
        if (!S.compose) return;
        const k = btn.dataset.mood;
        S.compose.mood = S.compose.mood === k ? null : k;
        renderComposeTools();
        renderMoodBarState();
        U.haptic(6);
      };
    });

    const addBtn = $('#mood-add');
    if (addBtn) {
      addBtn.onclick = function (ev) {
        if (ev) ev.stopPropagation();
        createMark();
      };
    }
  }

  // ---------------- 自设标记：颜色 + 文字 ----------------

  const MARK_COLORS = [
    '#5F7169', '#BE8A2C', '#8E7B9E', '#4A5D7E',
    '#A6402F', '#8A7A66', '#6E7F55', '#6B4A5B'
  ];

  function createMark() {
    return new Promise(function (resolve) {
      const box = $('#dlg-box');
      let color = MARK_COLORS[0];

      box.innerHTML =
        '<h4>自设标记</h4>' +
        '<p>选一个颜色，写一个字，以后就能像预设一样用在地图和日记上。</p>' +
        '<div class="swatches" id="mk-colors">' +
        MARK_COLORS.map(function (c, i) {
          return '<button class="swatch' + (i === 0 ? ' on' : '') + '" data-c="' + c +
            '" style="--c:' + c + '"></button>';
        }).join('') +
        '</div>' +
        '<div class="mk-row">' +
        '<input type="text" id="mk-glyph" maxlength="2" placeholder="字">' +
        '<input type="text" id="mk-name" maxlength="8" placeholder="名称，如「散步」">' +
        '</div>' +
        '<div class="dialog-acts">' +
        '<button class="txt-btn" id="mk-no">取消</button>' +
        '<button class="txt-btn zhu" id="mk-ok">建好</button>' +
        '</div>';

      const mask = $('#dlg');
      mask.classList.add('on');
      mask.onclick = null;

      $$('#mk-colors .swatch').forEach(function (sw) {
        sw.onclick = function () {
          color = sw.dataset.c;
          $$('#mk-colors .swatch').forEach(function (x) { x.classList.toggle('on', x === sw); });
          U.haptic(4);
        };
      });

      const glyphEl = $('#mk-glyph');
      const nameEl = $('#mk-name');
      setTimeout(function () { if (glyphEl) glyphEl.focus(); }, 80);

      function close() {
        mask.classList.remove('on');
        resolve(null);
      }

      $('#mk-no').onclick = close;

      $('#mk-ok').onclick = async function () {
        let glyph = (glyphEl.value || '').trim();
        let name = (nameEl.value || '').trim();
        if (!glyph) {
          U.toast('先写一个字');
          glyphEl.focus();
          return;
        }
        if (glyph.length > 2) glyph = glyph.slice(0, 2);
        const rec = {
          id: U.uid(),
          name: name || glyph,
          kind: 'text',
          color: color,
          glyph: glyph,
          hidden: 0,
          createdAt: Date.now()
        };
        await DB.put('marks', rec);
        MARK.set(rec.id, rec);
        S.marks.push(rec);
        mask.classList.remove('on');
        buildMoodBar();
        if (S.compose) {
          S.compose.mood = 'mark:' + rec.id;
          renderComposeTools();
          renderMoodBarState();
        }
        renderMe();
        U.haptic(14);
        U.toast('标记「' + rec.name + '」已建好');
        resolve(rec);
      };
    });
  }

  async function deleteMark(id) {
    const m = MARK.get(id);
    if (!m) return;
    const used = S.entries.filter(function (e) { return e.mood === 'mark:' + id; }).length;
    const ok = await confirmBox(
      '移除「' + (m.name || '标记') + '」？',
      used ? '已经用过它的 ' + used + ' 记会保留原来的颜色和字。' : '它会从情绪条里消失。',
      '移除'
    );
    if (!ok) return;
    m.hidden = 1;
    await DB.put('marks', m);
    buildMoodBar();
    renderMe();
    U.toast('已移除');
  }

  function renderMoodBarState() {
    $$('#mood-grid .mood-cell').forEach(function (btn) {
      btn.classList.toggle('on', !!(S.compose && S.compose.mood === btn.dataset.mood));
    });
  }

  // ---------------- 天气 ----------------

  function weatherInfo(key) {
    if (!key) return null;
    return WEATHERS.filter(function (w) { return w.key === key; })[0] || null;
  }

  function wxSvg(key) {
    const body = WX_SVG[key];
    return body ? '<svg viewBox="0 0 24 24">' + body + '</svg>' : '';
  }

  function wxTag(key) {
    const w = weatherInfo(key);
    if (!w) return '';
    return '<span class="wx-tag">' + wxSvg(w.key) + U.esc(w.name) + '</span>';
  }

  function buildWeatherBar() {
    const grid = $('#weather-grid');
    if (!grid) return;
    grid.innerHTML = WEATHERS.map(function (w) {
      return '<button class="mood-cell wx-cell" data-wx="' + w.key + '">' +
        '<span class="mood-glyph wx-glyph">' + wxSvg(w.key) + '</span>' +
        '<span class="mood-name">' + w.name + '</span></button>';
    }).join('');

    $$('#weather-grid .wx-cell').forEach(function (btn) {
      btn.onclick = function () {
        if (!S.compose) return;
        const k = btn.dataset.wx;
        S.compose.weather = S.compose.weather === k ? null : k;
        renderComposeTools();
        renderWeatherBarState();
        U.haptic(6);
      };
    });
  }

  function renderWeatherBarState() {
    $$('#weather-grid .wx-cell').forEach(function (btn) {
      btn.classList.toggle('on', !!(S.compose && S.compose.weather === btn.dataset.wx));
    });
  }

  // =========================================================
  // 时间线
  // =========================================================

  function renderAll() {
    renderTimeline();
    renderPlaces();
    renderMe();
    renderMapStat();
    if (S.mapInited) refreshMapMarkers();
  }

  // =========================================================
  // 时间筛选
  // =========================================================

  function parseDay(v) {
    if (!v) return null;
    const p = String(v).split('-');
    if (p.length !== 3) return null;
    const y = +p[0];
    const m = +p[1];
    const d = +p[2];
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d);
  }

  function filterRange() {
    const f = S.filter || { mode: 'all' };
    const now = new Date();
    if (f.mode === 'days') {
      const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      from.setDate(from.getDate() - (f.days - 1));
      return { from: from.getTime(), to: Infinity };
    }
    if (f.mode === 'year') {
      return {
        from: new Date(f.year, 0, 1).getTime(),
        to: new Date(f.year + 1, 0, 1).getTime()
      };
    }
    if (f.mode === 'range') {
      const a = parseDay(f.from);
      if (!a) return null;
      const b = parseDay(f.to) || a;
      return {
        from: a.getTime(),
        to: new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1).getTime()
      };
    }
    return null;
  }

  function filterLabel() {
    const f = S.filter || { mode: 'all' };
    if (f.mode === 'days') return '近 ' + f.days + ' 天';
    if (f.mode === 'year') return f.year + ' 年';
    if (f.mode === 'range') {
      const a = parseDay(f.from);
      const b = parseDay(f.to) || a;
      if (!a) return '全部时间';
      return (a.getMonth() + 1) + '月' + a.getDate() + '日 – ' + (b.getMonth() + 1) + '月' + b.getDate() + '日';
    }
    return '全部时间';
  }

  function inFilter(ts) {
    const r = filterRange();
    if (!r) return true;
    return ts >= r.from && ts < r.to;
  }

  function visibleEntries() {
    const r = filterRange();
    if (!r) return S.entries;
    return S.entries.filter(function (e) { return e.createdAt >= r.from && e.createdAt < r.to; });
  }

  function applyFilter(f) {
    S.filter = f;
    S.settings.filter = f;
    saveSettings();
    closeModal('filter');
    $('#mood-bar').classList.remove('on');
    renderTimeline();
    U.haptic(6);
  }

  function openFilter() {
    const body = $('#f-body');
    const f = S.filter || { mode: 'all' };

    const years = {};
    S.entries.forEach(function (e) { years[new Date(e.createdAt).getFullYear()] = 1; });
    years[new Date().getFullYear()] = 1;
    const yl = Object.keys(years).map(Number).sort(function (a, b) { return b - a; });

    function opt(mode, label, extra, on) {
      return '<div class="f-opt' + (on ? ' on' : '') + '" data-mode="' + mode + '"' +
        (extra == null ? '' : ' data-extra="' + extra + '"') + '>' +
        '<span>' + label + '</span><span class="ck">✓</span></div>';
    }

    let html = opt('all', '全部时间', null, f.mode === 'all');
    [7, 30, 90].forEach(function (d) {
      html += opt('days', '最近 ' + d + ' 天', d, f.mode === 'days' && f.days === d);
    });
    yl.forEach(function (y) {
      html += opt('year', y + ' 年', y, f.mode === 'year' && f.year === y);
    });

    html += '<div class="f-sec">自定义区间</div>' +
      '<div class="f-range">' +
      '<input type="date" id="f-from" value="' + (f.from || '') + '">' +
      '<span class="f-tilde">至</span>' +
      '<input type="date" id="f-to" value="' + (f.to || '') + '">' +
      '</div>' +
      '<button class="f-apply" id="f-apply">用这个区间</button>';

    body.innerHTML = html;

    $$('#f-body .f-opt').forEach(function (el) {
      el.onclick = function () {
        const mode = el.dataset.mode;
        const ex = el.dataset.extra;
        if (mode === 'all') applyFilter({ mode: 'all' });
        else if (mode === 'days') applyFilter({ mode: 'days', days: +ex });
        else if (mode === 'year') applyFilter({ mode: 'year', year: +ex });
      };
    });

    $('#f-apply').onclick = function () {
      const a = $('#f-from').value;
      const b = $('#f-to').value;
      if (!a) {
        U.toast('先选个开始日期');
        return;
      }
      applyFilter({ mode: 'range', from: a, to: b || a });
    };

    openModal('filter');
  }

  // =========================================================
  // 时间线
  // =========================================================

  function renderTimeline() {
    const box = $('#tl-scroll');
    const list = visibleEntries();
    const total = S.entries.length;
    const active = !!(S.filter && S.filter.mode && S.filter.mode !== 'all');

    $('#tl-sub').textContent = total === 0
      ? '尚未落笔'
      : (active ? filterLabel() + ' · ' + list.length + ' 记'
        : '共 ' + total + ' 记 · ' + placeStats().length + ' 处所');

    if (!list.length) {
      box.innerHTML = active
        ? '<div class="empty">' +
        '<div class="poem">这段时间<br>还没记下什么</div>' +
        '<div class="sub">换个时间看看</div>' +
        '<button class="txt-btn zhu" id="tl-all" style="margin-top:16px">看全部</button></div>'
        : '<div class="empty">' +
        '<div class="poem">布衣菜饭，可乐终身<br>不必作远游计也</div>' +
        '<div class="sub">从今天起，记下一点浮生</div></div>';

      const all = $('#tl-all');
      if (all) all.onclick = function () { applyFilter({ mode: 'all' }); };
      return;
    }

    let html = '';
    let lastMonth = '';
    list.forEach(function (e) {
      const mk = U.monthKey(e.createdAt);
      if (mk !== lastMonth) {
        lastMonth = mk;
        const cnt = list.filter(function (x) { return U.monthKey(x.createdAt) === mk; }).length;
        html += '<div class="month"><b>' + U.monthTitle(e.createdAt) + '</b><i></i><span>' + cnt + ' 记</span></div>';
      }
      html += entryCard(e);
    });
    box.innerHTML = html;
    box.scrollTop = 0;

    $$('#tl-scroll .tl-item').forEach(function (el) {
      el.onclick = function () { openRead(el.dataset.id); };
    });
  }

  function entryCard(e) {
    const p = e.placeId ? placeById(e.placeId) : null;
    const imgs = (e.imageIds || []).slice(0, 3).map(function (id) {
      return '<img src="' + imgUrl(id) + '" alt="">';
    }).join('');

    const text = (e.text || '').trim();
    const mi = moodInfo(e.mood);
    const moodHtml = mi
      ? '<span class="mood-tag">' + moodBadge(e.mood) + U.esc(mi.name) + '</span>'
      : '';
    const wxHtml = wxTag(e.weather);
    const placeHtml = p
      ? '<span class="chip"><svg viewBox="0 0 24 24"><path d="M12 21s6.4-5.9 6.4-10.3A6.4 6.4 0 0 0 12 4.3a6.4 6.4 0 0 0-6.4 6.4C5.6 15.1 12 21 12 21Z"/></svg>' +
        U.esc(p.name || '某处') + '</span>'
      : '';

    return '<article class="tl-item" data-id="' + e.id + '">' +
      '<div class="tl-date"><span class="tl-day">' + U.dayTitle(e.createdAt) + '</span>' +
      '<span class="tl-week">' + U.weekOf(e.createdAt) + '</span></div>' +
      '<div class="tl-body">' +
      (text ? '<div class="tl-text">' + U.esc(text) + '</div>' : '') +
      (imgs ? '<div class="tl-thumbs">' + imgs + '</div>' : '') +
      ((moodHtml || wxHtml || placeHtml) ? '<div class="tl-foot">' + moodHtml + wxHtml + placeHtml + '</div>' : '') +
      '</div></article>';
  }

  function placeById(id) {
    return S.places.filter(function (p) { return p.id === id; })[0] || null;
  }

  function placeStats() {
    const m = new Map();
    S.entries.forEach(function (e) {
      if (!e.placeId) return;
      const cur = m.get(e.placeId) || { id: e.placeId, count: 0, last: 0, first: Infinity };
      cur.count++;
      cur.last = Math.max(cur.last, e.createdAt || 0);
      cur.first = Math.min(cur.first, e.createdAt || 0);
      m.set(e.placeId, cur);
    });
    const list = [];
    m.forEach(function (v) {
      const p = placeById(v.id);
      if (p) list.push(Object.assign({}, v, { place: p }));
    });
    list.sort(function (a, b) { return b.last - a.last; });
    return list;
  }

  // =========================================================
  // 写作
  // =========================================================

  function openCompose(entry) {
    if (entry) {
      const ep = entry.placeId ? placeById(entry.placeId) : null;
      S.editing = entry;
      S.compose = {
        id: entry.id,
        text: entry.text || '',
        imageIds: (entry.imageIds || []).slice(),
        place: ep ? { id: ep.id, name: ep.name, lat: ep.lat, lng: ep.lng, address: ep.address } : null,
        mood: entry.mood || null,
        weather: entry.weather || null,
        createdAt: entry.createdAt
      };
    } else {
      S.editing = null;
      S.compose = {
        id: U.uid(),
        text: '',
        imageIds: [],
        place: null,
        mood: null,
        weather: null,
        createdAt: Date.now()
      };
    }

    $('#c-text').value = S.compose.text;
    $('#c-when').textContent = U.fullWhen(S.compose.createdAt);
    $('#c-cancel').textContent = entry ? '不存了' : '取消';
    $('#c-save').textContent = entry ? '存回' : '存下';
    renderComposeImgs();
    renderComposeTools();
    renderMoodBarState();
    $('#mood-bar').classList.remove('on');
    $('#weather-bar').classList.remove('on');
    openModal('compose');

    if (!entry) {
      setTimeout(function () { $('#c-text').focus(); }, 420);
    }
  }

  function renderComposeImgs() {
    const box = $('#c-imgs');
    const ids = S.compose.imageIds || [];
    let html = ids.map(function (id) {
      return '<div class="img-cell"><img src="' + imgUrl(id) + '" alt="">' +
        '<button class="x" data-del="' + id + '">×</button></div>';
    }).join('');
    html += '<button class="photo-add" id="c-add-img">' +
      '<svg viewBox="0 0 24 24"><rect x="3.6" y="5.4" width="16.8" height="13.2" rx="1.6"/>' +
      '<circle cx="9" cy="10.2" r="1.5"/><path d="M4.4 16.4l4.3-3.6 3.2 2.6 2.7-2.2 4.8 3.6"/></svg>' +
      '<span>' + (ids.length ? '再加一张照片' : '添加照片') + '</span></button>';
    box.innerHTML = html;

    $$('#c-imgs .x').forEach(function (b) {
      b.onclick = function (ev) {
        ev.stopPropagation();
        const id = b.dataset.del;
        S.compose.imageIds = S.compose.imageIds.filter(function (x) { return x !== id; });
        renderComposeImgs();
      };
    });
    const add = $('#c-add-img');
    if (add) add.onclick = addPhoto;
    updateCount();
  }

  function renderComposeTools() {
    const c = S.compose;
    if (!c) return;
    const m = moodInfo(c.mood);
    $('#c-mood-t').textContent = m ? m.name : '无所名';
    $('#c-mood').classList.toggle('on', !!c.mood);

    const w = weatherInfo(c.weather);
    $('#c-weather-t').textContent = w ? w.name : '天气';
    $('#c-weather-ico').innerHTML = wxSvg(w ? w.key : 'overcast');
    $('#c-weather').classList.toggle('on', !!c.weather);

    $('#c-place-t').textContent = c.place ? (c.place.name || '某处') : '此地';
    $('#c-place').classList.toggle('on', !!c.place);
  }

  function updateCount() {
    const t = $('#c-text').value || '';
    $('#c-count').textContent = t.replace(/\s/g, '').length;
  }

  async function addPhoto() {
    if (!S.compose) return;
    let picked;
    if (NATIVE) picked = await nativePickImage();
    else picked = await webPickImage();
    if (!picked) return;
    try {
      progress(true, '处理图片', 0.2);
      const small = await shrink(picked.blob, 1600, 0.82);
      const id = U.uid();
      const rec = { id: id, blob: small.blob, w: small.w, h: small.h, name: picked.name || '' };
      await DB.put('images', rec);
      IMG.set(id, rec);
      S.compose.imageIds.push(id);
      renderComposeImgs();
      progress(false);
      U.haptic(8);
    } catch (e) {
      progress(false);
      U.toast('图片处理失败：' + e.message);
    }
  }

  function shrink(blob, maxSide, quality) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(blob);
      const im = new Image();
      im.onload = function () {
        let w = im.naturalWidth;
        let h = im.naturalHeight;
        const scale = Math.min(1, maxSide / Math.max(w, h));
        w = Math.round(w * scale);
        h = Math.round(h * scale);
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        const ctx = cv.getContext('2d');
        ctx.drawImage(im, 0, 0, w, h);
        URL.revokeObjectURL(url);
        const done = function (b) {
          if (!b) return reject(new Error('无法压缩图片'));
          resolve({ blob: b, w: w, h: h });
        };
        if (cv.toBlob) {
          cv.toBlob(function (b) {
            if (b && b.type === 'image/webp') return done(b);
            cv.toBlob(done, 'image/jpeg', quality);
          }, 'image/webp', quality);
        } else {
          reject(new Error('浏览器不支持图片处理'));
        }
      };
      im.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('图片无法读取'));
      };
      im.src = url;
    });
  }

  async function findOrCreatePlace(pick) {
    const name = (pick.name || '').trim();
    let best = null;
    let bestD = Infinity;
    S.places.forEach(function (p) {
      const d = U.haversine({ lat: p.lat, lng: p.lng }, { lat: pick.lat, lng: pick.lng });
      const sameName = name && (p.name || '') === name;
      if (sameName && d < 400 && d < bestD) {
        best = p;
        bestD = d;
      } else if (!name && d < 60 && d < bestD) {
        best = p;
        bestD = d;
      }
    });
    if (best) return best;

    const rec = {
      id: U.uid(),
      name: name || '某处',
      address: pick.address || '',
      lat: pick.lat,
      lng: pick.lng,
      hidden: 0,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    await DB.put('places', rec);
    S.places.push(rec);
    return rec;
  }

  async function saveCompose() {
    const c = S.compose;
    if (!c) return;
    const text = ($('#c-text').value || '').trim();
    if (!text && !(c.imageIds && c.imageIds.length)) {
      U.toast('还没写什么');
      return;
    }

    let placeId = null;
    if (c.place) {
      if (c.place.id) {
        placeId = c.place.id;
      } else {
        const p = await findOrCreatePlace(c.place);
        placeId = p.id;
      }
    }

    const now = Date.now();
    const rec = {
      id: c.id,
      text: text,
      createdAt: c.createdAt || now,
      updatedAt: now,
      placeId: placeId,
      mood: c.mood || null,
      weather: c.weather || null,
      imageIds: (c.imageIds || []).slice()
    };
    await DB.put('entries', rec);

    const idx = S.entries.findIndex(function (e) { return e.id === rec.id; });
    if (idx >= 0) S.entries[idx] = rec;
    else S.entries.push(rec);
    S.entries.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });

    closeModal('compose');
    $('#mood-bar').classList.remove('on');
    $('#weather-bar').classList.remove('on');
    S.compose = null;
    S.editing = null;
    U.haptic(14);

    let note = placeId ? '已记下，落在此地' : '已记下';
    if (!inFilter(rec.createdAt)) {
      S.filter = { mode: 'all' };
      S.settings.filter = S.filter;
      saveSettings();
      note = '已记下 · 已切回全部时间';
    }
    renderAll();
    U.toast(note);
    maybeRemindSaveBackup();
  }

  // =========================================================
  // 阅读
  // =========================================================

  function openRead(id) {
    const e = S.entries.filter(function (x) { return x.id === id; })[0];
    if (!e) return;
    S.detailId = id;
    const p = e.placeId ? placeById(e.placeId) : null;
    const m = moodInfo(e.mood);
    $('#r-when').textContent = U.fullWhen(e.createdAt);

    let html = '<div class="read-text">' + U.esc(e.text || '') + '</div>';
    const ids = e.imageIds || [];
    if (ids.length) {
      html += '<div class="read-imgs">' + ids.map(function (i) {
        return '<img src="' + imgUrl(i) + '" alt="">';
      }).join('') + '</div>';
    }
    html += '<div class="read-foot">';
    if (m) {
      html += '<span class="mood-tag">' + moodBadge(e.mood, 17) + U.esc(m.name) + '</span>';
    }
    html += wxTag(e.weather);
    if (p) {
      html += '<span class="chip" id="r-place"><svg viewBox="0 0 24 24"><path d="M12 21s6.4-5.9 6.4-10.3A6.4 6.4 0 0 0 12 4.3a6.4 6.4 0 0 0-6.4 6.4C5.6 15.1 12 21 12 21Z"/></svg>' +
        U.esc(p.name || '某处') + '</span>';
    }
    html += '</div>';
    html += '<div class="read-acts"><button class="txt-btn" id="r-del" style="color:var(--ink-3)">删除这一记</button></div>';

    $('#r-body').innerHTML = html;
    $('#r-body').scrollTop = 0;
    openModal('read');

    const pl = $('#r-place');
    if (pl) {
      pl.onclick = function () {
        closeModal('read');
        focusPlace(p.id);
      };
    }
    $('#r-del').onclick = function () { removeEntry(e.id); };
  }

  async function removeEntry(id) {
    const ok = await confirmBox('删掉这一记？', '删掉后就找不回来了。若想留个退路，可以先导出一次备份。', '删掉');
    if (!ok) return;
    await DB.del('entries', id);
    S.entries = S.entries.filter(function (e) { return e.id !== id; });
    await gcImages();
    closeModal('read');
    renderAll();
    U.toast('已删去');
  }

  async function gcImages() {
    const used = new Set();
    S.entries.forEach(function (e) {
      (e.imageIds || []).forEach(function (i) { used.add(i); });
    });
    const all = await DB.all('images');
    for (const im of all) {
      if (!used.has(im.id)) {
        await DB.del('images', im.id);
        IMG.delete(im.id);
      }
    }
  }

  // =========================================================
  // 地图
  // =========================================================

  function tileConf() {
    return TILES[S.settings.tile] || TILES.osm;
  }

  function ensureMap() {
    if (S.mapInited) return;
    const conf = tileConf();
    S.map = new MapView($('#map-wrap'), {
      tiles: conf.url,
      fallbackTiles: conf.fb,
      crs: conf.crs,
      retina: RETINA,
      maxTileZoom: conf.maxTileZoom || 18,
      zoom: 13,
      onTileFail: function () {
        U.toast('地图瓦片加载不畅，可在「我的 → 地图图源」换个源');
      }
    });
    S.mapInited = true;
  }

  function refreshMapMarkers() {
    if (!S.map) return;
    const groups = new Map();
    S.entries.forEach(function (e) {
      if (!e.placeId) return;
      const p = placeById(e.placeId);
      if (!p || p.hidden) return;
      const cur = groups.get(p.id) || { place: p, entries: [], last: 0 };
      cur.entries.push(e);
      cur.last = Math.max(cur.last, e.createdAt || 0);
      groups.set(p.id, cur);
    });

    const conf = tileConf();
    const markers = [];
    groups.forEach(function (v) {
      const latest = v.entries.filter(function (e) { return e.mood; })
        .sort(function (a, b) { return b.createdAt - a.createdAt; })[0] || v.entries[0];
      const info = moodInfo(latest.mood);
      markers.push({
        id: v.place.id,
        lat: v.place.lat,
        lng: v.place.lng,
        color: info ? info.color : '#7A6A55',
        glyph: info ? info.glyph : '记',
        imgUrl: info && info.url ? info.url : '',
        active: false,
        onTap: function () { openPlaceSheet(v.place.id); }
      });
    });

    S.map.setMarkers(S.settings.showMarks ? markers : []);
    renderMapStat();
  }

  function renderMapStat() {
    const count = S.entries.filter(function (e) { return e.placeId; }).length;
    const places = new Set(S.entries.filter(function (e) { return e.placeId; }).map(function (e) { return e.placeId; }));
    const el = $('#map-stat');
    if (el) el.textContent = count + ' 记 · ' + places.size + ' 处';
  }

  function openPlaceSheet(placeId) {
    const p = placeById(placeId);
    if (!p) return;
    const list = S.entries.filter(function (e) { return e.placeId === placeId; })
      .sort(function (a, b) { return b.createdAt - a.createdAt; });
    $('#ms-title').textContent = p.name || '某处';
    $('#ms-sub').textContent = (p.address ? p.address + ' · ' : '') + list.length + ' 记';
    $('#ms-list').innerHTML = list.map(function (e) {
      const t = (e.text || '').trim().replace(/\s+/g, ' ');
      return '<div class="sheet-row" data-id="' + e.id + '">' +
        '<p>' + (t ? U.esc(t) : '（只有照片）') + '</p>' +
        '<b>' + U.dayMonth(e.createdAt) + '</b></div>';
    }).join('') +
      '<div class="sheet-acts">' +
      '<button class="txt-btn" id="ms-toggle">' +
      (p.hidden ? '在地图上显示此处' : '在地图上隐藏此处') + '</button></div>';

    $$('#ms-list .sheet-row').forEach(function (row) {
      row.onclick = function () {
        closeSheet();
        openRead(row.dataset.id);
      };
    });

    const tg = $('#ms-toggle');
    if (tg) {
      tg.onclick = async function (ev) {
        ev.stopPropagation();
        const cur = placeById(placeId) || p;
        const next = cur.hidden ? 0 : 1;
        cur.hidden = next;
        cur.updatedAt = Date.now();
        await DB.put('places', cur);

        // 重新从库里取一遍，避免 S.places 已被 loadAll 换过、手里是陈旧对象
        S.places = await DB.all('places');
        refreshMapMarkers();
        renderPlaces();

        U.toast(next ? '已隐藏此处的标记' : '已在地图上显示');
        if (next) {
          closeSheet();
        } else {
          // 如果全局「地图标记」总开关是关的，取消隐藏后照样看不见，这里顺手打开
          if (!S.settings.showMarks) {
            S.settings.showMarks = true;
            saveSettings();
            refreshMapMarkers();
            U.toast('已显示，并打开了地图标记');
          }
          openPlaceSheet(placeId);
        }
      };
    }

    $('#map-sheet').classList.add('on');
  }

  function closeSheet() {
    $('#map-sheet').classList.remove('on');
  }

  function focusPlace(placeId) {
    const p = placeById(placeId);
    switchTab('map');
    setTimeout(function () {
      ensureMap();
      if (!p) return;
      S.map.setView(p.lat, p.lng, 16);
      openPlaceSheet(placeId);
    }, 80);
  }

  async function locateMe() {
    const loc = await getLocation();
    if (!loc) return;
    ensureMap();
    S.map.setMe(loc.lat, loc.lng);
    S.map.setView(loc.lat, loc.lng, 16);
    U.toast('已定位，精度约 ' + Math.round(loc.acc || 0) + ' 米');
  }

  // =========================================================
  // 地点列表
  // =========================================================

  function renderPlaces() {
    const box = $('#pl-scroll');
    const stats = placeStats();
    $('#pl-sub').textContent = stats.length ? stats.length + ' 处所，皆有记' : '还没有标记过地点';

    if (!stats.length) {
      box.innerHTML = '<div class="empty"><div class="poem">所谓「行万里路」<br>不过是把日子换了个地方过</div>' +
        '<div class="sub">写日记时标记地点，这里就会长出来</div></div>';
      return;
    }

    box.innerHTML = stats.map(function (s) {
      const p = s.place;
      return '<div class="place-card" data-id="' + p.id + '">' +
        '<div><div class="place-name">' + U.esc(p.name || '某处') +
        (p.hidden ? '<span class="hid">已隐藏</span>' : '') + '</div>' +
        '<div class="place-sub">' + U.esc(p.address || (p.lat.toFixed(4) + ', ' + p.lng.toFixed(4))) + '</div></div>' +
        '<div class="place-count"><b>' + s.count + '</b>' + U.dayMonth(s.last) + '</div>' +
        '</div>';
    }).join('');

    $$('#pl-scroll .place-card').forEach(function (el) {
      el.onclick = function () { focusPlace(el.dataset.id); };
    });
  }

  // =========================================================
  // 我的 / 设置
  // =========================================================

  async function renderMe() {
    const box = $('#me-scroll');
    const st = await DB.stats();
    const lastBackup = await DB.meta('lastBackupAt', 0);
    const backupText = lastBackup
      ? U.daysSince(lastBackup) === 0 ? '今天备份过' : U.daysSince(lastBackup) + ' 天前备份'
      : '从未备份';

    box.innerHTML =
      '<div class="stat-grid">' +
      '<div class="stat-cell"><b>' + st.entries + '</b><span>记</span></div>' +
      '<div class="stat-cell"><b>' + st.places + '</b><span>处所</span></div>' +
      '<div class="stat-cell"><b>' + st.images + '</b><span>张照片</span></div>' +
      '<div class="stat-cell"><b>' + st.chars + '</b><span>字</span></div>' +
      '</div>' +

      '<div class="sec"><div class="sec-t">备份与迁移</div>' +
      row('导出全部', '打包成一个 zip，含文字与原始图片 · ' + backupText, 'exp') +
      row('导入备份', '从另一台设备或旧备份合并进来，不会覆盖已有日记', 'imp') +
      row('导出时加密', S.settings.enc ? '已开启：备份包需口令才能打开' : '未开启：备份包可直接查看', 'enc') +
      '</div>' +

      '<div class="sec"><div class="sec-t">地图</div>' +
      row('地图图源 · ' + tileConf().name, tileConf().note, 'tile') +
      row('在地图上显示标记', S.settings.showMarks ? '所有标记点都会出现' : '地图只显示底图', 'marks') +
      row('地点标记的隐藏', '在「地点」里点开某处，可单独隐藏它的标记', 'noop') +
      '</div>' +

      '<div class="sec"><div class="sec-t">自设标记</div>' +
      row('新建标记（颜色 + 文字）', '写作时在情绪条末尾点「＋」也能新建', 'newmark') +
      markRowsHtml() +
      '</div>' +

      '<div class="sec"><div class="sec-t">关于</div>' +
      row('存储方式', '所有内容只存在这台手机，不上传服务器', 'noop') +
      row('坐标', '统一以 WGS-84 记录，换图源不会错位', 'noop') +
      '</div>' +

      '<div class="about">浮生一记<br>' +
      '<span class="en">A Record of a Floating Life</span><br>' +
      '版本 ' + (NATIVE ? g.Android.appVersion() : '1.0.0') + ' · 离线可用<br>' +
      '「布衣菜饭，可乐终身」</div>';

    bindMeRows();
  }

  function row(title, sub, act) {
    return '<div class="row" data-act="' + act + '">' +
      '<div class="grow"><div class="r-title">' + U.esc(title) + '</div>' +
      '<div class="r-sub">' + U.esc(sub) + '</div></div>' +
      '<div class="chev"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></div></div>';
  }

  function bindMeRows() {
    $$('#me-scroll .row').forEach(function (el) {
      el.onclick = function () {
        const a = el.dataset.act;
        if (a === 'exp') doExport();
        else if (a === 'imp') doImport();
        else if (a === 'enc') toggleEnc();
        else if (a === 'tile') pickTile();
        else if (a === 'marks') toggleMarks();
        else if (a === 'newmark') createMark();
      };
    });
    $$('#me-scroll .mark-del').forEach(function (btn) {
      btn.onclick = function (ev) {
        ev.stopPropagation();
        deleteMark(btn.dataset.id);
      };
    });
  }

  function markRowsHtml() {
    const list = S.marks.filter(function (m) { return !m.hidden; });
    if (!list.length) {
      return '<div class="row"><div class="grow"><div class="r-sub">' +
        '还没有自设标记。做一个自己的符号，比用预设更像你。' +
        '</div></div></div>';
    }
    return list.map(function (m) {
      const info = moodInfo('mark:' + m.id);
      if (!info) return '';
      const used = S.entries.filter(function (e) { return e.mood === 'mark:' + m.id; }).length;
      const face = info.url
        ? '<img src="' + info.url + '" alt="" style="width:100%;height:100%;object-fit:cover">'
        : U.esc(info.glyph);
      return '<div class="row mark-row">' +
        '<span class="mood-dot" style="--c:' + info.color +
        ';width:26px;height:26px;font-size:13px;overflow:hidden">' + face + '</span>' +
        '<div class="grow"><div class="r-title">' + U.esc(info.name) + '</div>' +
        '<div class="r-sub">' + (used ? '已用于 ' + used + ' 记' : '还没用过') + '</div></div>' +
        '<button class="mark-del" data-id="' + m.id + '">移除</button></div>';
    }).join('');
  }

  function toggleMarks() {
    S.settings.showMarks = !S.settings.showMarks;
    saveSettings();
    renderMe();
    if (S.mapInited) refreshMapMarkers();
    U.toast(S.settings.showMarks ? '标记已显示' : '标记已隐藏');
  }

  function toggleEnc() {
    S.settings.enc = !S.settings.enc;
    saveSettings();
    renderMe();
  }

  async function pickTile() {
    const keys = Object.keys(TILES);
    const cur = S.settings.tile;
    const idx = keys.indexOf(cur);
    const next = keys[(idx + 1) % keys.length];
    S.settings.tile = next;
    saveSettings();
    const conf = TILES[next];
    if (S.map) S.map.setTiles(conf.url, conf.fb, conf.crs, conf.maxTileZoom);
    renderMe();
    U.toast('图源：' + conf.name);
  }

  // =========================================================
  // 备份：导出
  // =========================================================

  async function doExport() {
    if (S.busy) return;
    if (!S.entries.length) {
      U.toast('还没有内容可以导出');
      return;
    }
    let pass = '';
    if (S.settings.enc) {
      pass = await dialog({
        title: '给备份设个口令',
        text: '口令用来加密整个包。请记牢——忘了就再也打不开这份备份。',
        password: true,
        placeholder: '口令（留空则不加密）'
      });
      if (pass === null) return;
    }

    S.busy = true;
    try {
      progress(true, '整理日记', 0.02);
      await U.nextFrame();

      const files = [];
      const images = [];
      const marks = [];

      const man = {
        app: '浮生一记',
        appEn: 'A Record of a Floating Life',
        schema: 1,
        version: '1.0.0',
        exportedAt: Date.now(),
        exportedAtText: new Date().toLocaleString(),
        coord: 'WGS-84',
        counts: {
          entries: S.entries.length,
          places: S.places.length,
          images: S.entries.reduce(function (n, e) { return n + (e.imageIds || []).length; }, 0),
          marks: S.marks.length
        },
        note: '本包为明文 JSON 与原始图片，任何工具均可读取。'
      };
      files.push({ name: 'manifest.json', data: strBytes(JSON.stringify(man, null, 2)) });

      const entriesLines = S.entries.map(function (e) { return JSON.stringify(e); }).join('\n');
      files.push({ name: 'entries.jsonl', data: strBytes(entriesLines + (entriesLines ? '\n' : '')) });

      const placesLines = S.places.map(function (p) { return JSON.stringify(p); }).join('\n');
      files.push({ name: 'places.jsonl', data: strBytes(placesLines + (placesLines ? '\n' : '')) });

      const usedImages = new Set();
      S.entries.forEach(function (e) {
        (e.imageIds || []).forEach(function (i) { usedImages.add(i); });
      });

      let n = 0;
      const total = usedImages.size + S.marks.length;
      for (const id of usedImages) {
        const rec = IMG.get(id);
        if (!rec) continue;
        const ext = extOf(rec.blob.type);
        const name = 'images/' + id + '.' + ext;
        images.push({ id: id, w: rec.w || 0, h: rec.h || 0, name: rec.name || '', file: name });
        files.push({ name: name, data: rec.blob });
        n++;
        setProgress('打包照片 ' + n + '/' + total, 0.02 + 0.6 * (n / Math.max(1, total)));
        if (n % 4 === 0) await U.nextFrame();
      }

      for (const m of S.marks) {
        const rec = MARK.get(m.id) || m;
        const item = {
          id: m.id,
          name: rec.name || '',
          kind: rec.kind || (rec.blob ? 'image' : 'text'),
          color: rec.color || '',
          glyph: rec.glyph || '',
          hidden: rec.hidden || 0
        };
        if (rec.blob) {
          const ext = extOf(rec.blob.type);
          item.file = 'marks/' + m.id + '.' + ext;
          files.push({ name: item.file, data: rec.blob });
        }
        marks.push(item);
        n++;
        setProgress('打包标记 ' + (rec.name || m.id.slice(0, 6)), 0.02 + 0.6 * (n / Math.max(1, total)));
        if (n % 4 === 0) await U.nextFrame();
      }

      files.push({ name: 'images/index.json', data: strBytes(JSON.stringify(images)) });
      files.push({ name: 'marks/index.json', data: strBytes(JSON.stringify(marks)) });

      setProgress('压缩成一个文件', 0.66);
      await U.nextFrame();
      let out = await ZIP.build(files, function (p, name) {
        setProgress('打包 ' + name.slice(-28), 0.66 + 0.28 * p);
      });

      if (pass) {
        setProgress('加密', 0.95);
        await U.nextFrame();
        out = await CRYPT.wrap(out, pass);
      }

      setProgress('正在写入文件', 0.98);
      await U.nextFrame();
      const fname = 'fusheng-yiji-' + U.fileDateTag() + (pass ? '-locked' : '') + '.zip';
      const saved = await saveFile(out, fname);
      progress(false);

      if (saved) {
        await DB.setMeta('lastBackupAt', Date.now());
        renderMe();
        U.toast('备份已保存 · ' + (out.size / 1048576).toFixed(1) + ' MB');
      }
    } catch (e) {
      progress(false);
      console.error(e);
      if (e && e.message === 'cancelled') U.toast('已取消');
      else U.toast('导出失败：' + (e && e.message ? e.message : e));
    } finally {
      S.busy = false;
    }
  }

  function extOf(mime) {
    if (!mime) return 'bin';
    if (mime.indexOf('webp') >= 0) return 'webp';
    if (mime.indexOf('png') >= 0) return 'png';
    if (mime.indexOf('jpeg') >= 0 || mime.indexOf('jpg') >= 0) return 'jpg';
    if (mime.indexOf('gif') >= 0) return 'gif';
    return 'bin';
  }

  function strBytes(s) {
    return new TextEncoder().encode(s);
  }

  async function saveFile(blob, name) {
    if (NATIVE) return await nativeSave(blob, name);

    // 非原生壳（HarmonyOS / iOS / 浏览器）：优先弹系统分享面板，
    // 因为 <a download> 在 WKWebView 与 ArkWeb 里不一定生效。
    try {
      if (typeof navigator !== 'undefined' && navigator.canShare && typeof File !== 'undefined') {
        const file = new File([blob], name, { type: blob.type || 'application/zip' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: name });
          return true;
        }
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return false;
    }

    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 4000);
    return true;
  }

  // =========================================================
  // 备份：导入
  // =========================================================

  async function doImport() {
    if (S.busy) return;
    S.busy = true;
    try {
      const name = NATIVE ? await nativeOpen() : await webOpen();
      if (!name) {
        S.busy = false;
        return;
      }
      progress(true, '读取备份', 0.05);
      await U.nextFrame();

      const blob = NATIVE ? await nativeReadAll() : name;
      let zipBlob = blob;

      if (await CRYPT.isEncrypted(blob)) {
        progress(false);
        const pass = await dialog({
          title: '这份备份设了口令',
          text: '输入当时设置的口令。',
          password: true,
          placeholder: '口令'
        });
        if (pass === null) {
          S.busy = false;
          return;
        }
        progress(true, '解密', 0.1);
        await U.nextFrame();
        try {
          zipBlob = await CRYPT.unwrap(blob, pass);
        } catch (e) {
          progress(false);
          S.busy = false;
          U.toast(e.message);
          return;
        }
      }

      setProgress('解析备份包', 0.18);
      await U.nextFrame();
      const list = await ZIP.list(zipBlob);
      const byName = new Map();
      list.forEach(function (e) { byName.set(e.name, e); });

      if (!byName.has('manifest.json')) throw new Error('这不是浮生一记的备份包');
      const man = JSON.parse(await ZIP.entryText(zipBlob, byName.get('manifest.json')));
      if (!man || man.schema !== 1) throw new Error('备份包版本不认得');

      const readLines = async function (file) {
        const e = byName.get(file);
        if (!e) return [];
        const t = await ZIP.entryText(zipBlob, e);
        return t.split('\n').filter(function (l) { return l.trim(); })
          .map(function (l) {
            try { return JSON.parse(l); } catch (err) { return null; }
          }).filter(Boolean);
      };

      setProgress('读取内容', 0.26);
      await U.nextFrame();
      const inEntries = await readLines('entries.jsonl');
      const inPlaces = await readLines('places.jsonl');
      const inImgIndex = byName.has('images/index.json')
        ? JSON.parse(await ZIP.entryText(zipBlob, byName.get('images/index.json'))) : [];
      const inMarkIndex = byName.has('marks/index.json')
        ? JSON.parse(await ZIP.entryText(zipBlob, byName.get('marks/index.json'))) : [];

      // ---- 地点 ----
      setProgress('合并地点', 0.34);
      const placeMap = new Map();
      S.places.forEach(function (p) { placeMap.set(p.id, p); });
      let addedPlaces = 0;
      for (const p of inPlaces) {
        if (!p || !p.id) continue;
        const local = placeMap.get(p.id);
        if (!local) {
          const rec = Object.assign({}, p);
          await DB.put('places', rec);
          S.places.push(rec);
          placeMap.set(rec.id, rec);
          addedPlaces++;
        } else if ((p.updatedAt || 0) > (local.updatedAt || 0)) {
          Object.assign(local, p);
          await DB.put('places', local);
        }
      }

      // ---- 图片 ----
      setProgress('合并照片', 0.4);
      let addedImages = 0;
      for (let i = 0; i < inImgIndex.length; i++) {
        const meta = inImgIndex[i];
        if (!meta || !meta.id) continue;
        if (IMG.has(meta.id)) continue;
        const ent = byName.get(meta.file);
        if (!ent) continue;
        const b = ZIP.entryBlob(zipBlob, ent);
        const rec = { id: meta.id, blob: b, w: meta.w || 0, h: meta.h || 0, name: meta.name || '' };
        await DB.put('images', rec);
        IMG.set(rec.id, rec);
        addedImages++;
        if (i % 5 === 0) {
          setProgress('合并照片 ' + (i + 1) + '/' + inImgIndex.length,
            0.4 + 0.2 * ((i + 1) / Math.max(1, inImgIndex.length)));
          await U.nextFrame();
        }
      }

      // ---- 标记 ----
      for (const mm of inMarkIndex) {
        if (!mm || !mm.id || MARK.has(mm.id)) continue;
        const rec = {
          id: mm.id,
          name: mm.name || '标记',
          kind: mm.kind || (mm.file ? 'image' : 'text'),
          color: mm.color || '#7A6A55',
          glyph: mm.glyph || '记',
          hidden: mm.hidden || 0
        };
        if (mm.file) {
          const ent = byName.get(mm.file);
          if (ent) rec.blob = ZIP.entryBlob(zipBlob, ent);
        }
        if (!rec.blob && rec.kind === 'image') continue;
        await DB.put('marks', rec);
        MARK.set(rec.id, rec);
        if (!S.marks.some(function (x) { return x.id === rec.id; })) S.marks.push(rec);
      }

      // ---- 日记 ----
      setProgress('合并日记', 0.66);
      await U.nextFrame();
      const entryMap = new Map();
      S.entries.forEach(function (e) { entryMap.set(e.id, e); });

      let added = 0;
      let updated = 0;
      let conflicts = 0;

      for (let i = 0; i < inEntries.length; i++) {
        const e = inEntries[i];
        if (!e || !e.id) continue;
        const local = entryMap.get(e.id);
        const it = e.updatedAt || e.createdAt || 0;

        if (!local) {
          await DB.put('entries', e);
          S.entries.push(e);
          entryMap.set(e.id, e);
          added++;
        } else {
          const lt = local.updatedAt || local.createdAt || 0;
          if (it > lt) {
            if ((local.text || '') !== (e.text || '')) {
              const copy = Object.assign({}, local, {
                id: U.uid(),
                conflictOf: e.id,
                createdAt: local.createdAt,
                updatedAt: Date.now()
              });
              await DB.put('entries', copy);
              S.entries.push(copy);
              conflicts++;
            }
            await DB.put('entries', e);
            const idx = S.entries.findIndex(function (x) { return x.id === e.id; });
            if (idx >= 0) S.entries[idx] = e;
            entryMap.set(e.id, e);
            updated++;
          }
        }
        if (i % 20 === 0) {
          setProgress('合并日记 ' + (i + 1) + '/' + inEntries.length,
            0.66 + 0.24 * ((i + 1) / Math.max(1, inEntries.length)));
          await U.nextFrame();
        }
      }

      S.entries.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      setProgress('整理索引', 0.96);
      await U.nextFrame();

      buildMoodBar();
      renderAll();
      progress(false);
      U.haptic(20);

      const parts = [];
      if (added) parts.push('新增 ' + added + ' 记');
      if (updated) parts.push('更新 ' + updated + ' 记');
      if (addedPlaces) parts.push('地点 ' + addedPlaces);
      if (addedImages) parts.push('照片 ' + addedImages);
      if (conflicts) parts.push('两版不同，另存了 ' + conflicts + ' 份副本');
      U.toast(parts.length ? '导入完成：' + parts.join('，') : '没有新的内容可导入', 3200);
    } catch (e) {
      progress(false);
      console.error(e);
      U.toast('导入失败：' + (e && e.message ? e.message : e), 3000);
    } finally {
      S.busy = false;
    }
  }

  // =========================================================
  // 原生 / 浏览器 的能力封装
  // =========================================================

  function b64FromBytes(u8) {
    let s = '';
    const CH = 0x8000;
    for (let i = 0; i < u8.length; i += CH) {
      s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    }
    return btoa(s);
  }

  function bytesFromB64(s) {
    const bin = atob(s);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }

  function nativeSave(blob, name) {
    return new Promise(function (resolve, reject) {
      let offset = 0;
      const CH = 512 * 1024;

      g.__onSaveReady = function (ok, err) {
        if (!ok) return reject(Object.assign(new Error('cancelled'), { message: 'cancelled' }));
        pump();
      };
      g.__onSaveDone = function (ok, err) {
        if (ok) resolve(true);
        else reject(new Error(err || '写入失败'));
      };

      async function pump() {
        try {
          while (offset < blob.size) {
            const slice = blob.slice(offset, Math.min(blob.size, offset + CH));
            const u8 = new Uint8Array(await slice.arrayBuffer());
            g.Android.saveChunk(b64FromBytes(u8));
            offset += u8.length;
            setProgress('写入 ' + (offset / 1048576).toFixed(1) + ' MB', 0.98);
            if ((offset / CH) % 6 === 0) await U.nextFrame();
          }
          g.Android.saveEnd();
        } catch (e) {
          reject(e);
        }
      }

      try {
        g.Android.saveBegin(name);
      } catch (e) {
        reject(e);
      }
    });
  }

  function nativeOpen() {
    return new Promise(function (resolve) {
      g.__onOpenReady = function (ok, name) {
        resolve(ok ? (name || 'backup.zip') : null);
      };
      g.Android.openBegin();
    });
  }

  async function nativeReadAll() {
    const parts = [];
    let total = 0;
    for (;;) {
      const s = g.Android.readChunk(512 * 1024);
      if (!s) break;
      const u8 = bytesFromB64(s);
      parts.push(u8);
      total += u8.length;
      if (total > 1500 * 1024 * 1024) throw new Error('文件过大');
      if (parts.length % 40 === 0) {
        setProgress('读取 ' + (total / 1048576).toFixed(1) + ' MB', 0.05);
        await U.nextFrame();
      }
    }
    g.Android.openEnd();
    return new Blob(parts);
  }

  function nativePickImage() {
    return new Promise(function (resolve) {
      let settled = false;
      function done(v) {
        if (settled) return;
        settled = true;
        resolve(v);
      }

      g.__onImagePicked = function (ok, name, mime) {
        if (!ok) return done(null);
        (async function () {
          try {
            const parts = [];
            let total = 0;
            for (;;) {
              const s = g.Android.readChunk(256 * 1024);
              if (!s) break;
              const u8 = bytesFromB64(s);
              parts.push(u8);
              total += u8.length;
              if (total > 64 * 1024 * 1024) break;
              if (parts.length % 12 === 0) await U.nextFrame();
            }
            g.Android.openEnd();
            if (!total) return done(null);
            done({ blob: new Blob(parts, { type: mime || 'image/jpeg' }), name: name || '' });
          } catch (e) {
            try { g.Android.openEnd(); } catch (err) { }
            done(null);
          }
        })();
      };

      g.Android.pickImage();
      setTimeout(function () { done(null); }, 120000);
    });
  }

  function webPickImage() {
    return new Promise(function (resolve) {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'image/*';
      inp.onchange = function () {
        const f = inp.files && inp.files[0];
        resolve(f ? { blob: f, name: f.name } : null);
      };
      inp.click();
    });
  }

  function webOpen() {
    return new Promise(function (resolve) {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.zip,application/zip,application/octet-stream';
      inp.onchange = function () {
        const f = inp.files && inp.files[0];
        resolve(f || null);
      };
      inp.click();
    });
  }

  function getLocation() {
    return new Promise(function (resolve) {
      const fail = function (msg) {
        U.toast(msg || '定位失败');
        resolve(null);
      };
      if (NATIVE) {
        g.__onLocation = function (r) {
          if (r && r.ok) resolve({ lat: r.lat, lng: r.lng, acc: r.acc || 0 });
          else fail(locErrText(r && r.error));
        };
        if (!g.Android.hasLocationPermission()) {
          g.__onPermission = function (ok) {
            if (ok) g.Android.getLocation();
            else fail('没有定位权限');
          };
          g.Android.requestLocationPermission();
        } else {
          g.Android.getLocation();
        }
        return;
      }
      if (!navigator.geolocation) return fail('此设备不支持定位');
      navigator.geolocation.getCurrentPosition(function (pos) {
        resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy || 0 });
      }, function () { fail('定位失败'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    });
  }

  function locErrText(code) {
    if (code === 'no-permission') return '没有定位权限，请到系统设置里打开';
    if (code === 'location-disabled') return '系统定位服务未开启';
    if (code === 'timeout') return '定位超时，试试走到空旷一些的地方';
    return '定位失败';
  }

  // =========================================================
  // 地点选择器
  // =========================================================

  function openPicker() {
    const c = S.compose;
    if (!c) return;
    S.pickPlace = null;
    $('#p-name').value = c.place ? (c.place.name || '') : '';
    $('#p-hint').textContent = '拖动地图，把十字对准地点';
    openModal('picker');

    setTimeout(function () {
      if (!S.pickMap) {
        const conf = tileConf();
        S.pickMap = new MapView($('#pick-map'), {
          tiles: conf.url,
          fallbackTiles: conf.fb,
          crs: conf.crs,
          retina: RETINA,
          maxTileZoom: conf.maxTileZoom || 18,
          zoom: 15,
          minZoom: 3
        });
      }
      const start = c.place || S.lastLoc || { lat: 31.2304, lng: 121.4737 };
      S.pickMap.resize();
      S.pickMap.setView(start.lat, start.lng, c.place ? 16 : 15);

      if (S.lastLoc) S.pickMap.setMe(S.lastLoc.lat, S.lastLoc.lng);
      else promiseLocate(true);
    }, 120);
  }

  async function promiseLocate(silent) {
    const loc = await getLocation();
    if (!loc) return null;
    S.lastLoc = loc;
    if (S.pickMap) {
      S.pickMap.setMe(loc.lat, loc.lng);
      S.pickMap.setView(loc.lat, loc.lng, 16);
    }
    if (S.map) S.map.setMe(loc.lat, loc.lng);
    if (!silent) U.toast('精度约 ' + Math.round(loc.acc) + ' 米');
    return loc;
  }

  async function confirmPick() {
    if (!S.pickMap || !S.compose) return;
    const w = $('#pick-map').clientWidth;
    const h = $('#pick-map').clientHeight;
    const pt = S.pickMap.latLngAt(w / 2, h * 0.42);
    let name = ($('#p-name').value || '').trim();

    if (!name) {
      const near = nearestPlace(pt.lat, pt.lng);
      if (near) name = near.name;
    }
    if (!name) name = '某处';

    S.compose.place = { name: name, lat: pt.lat, lng: pt.lng, address: '' };
    renderComposeTools();
    closeModal('picker');
    U.haptic(8);
  }

  function nearestPlace(lat, lng) {
    let best = null;
    let bd = Infinity;
    S.places.forEach(function (p) {
      const d = U.haversine({ lat: lat, lng: lng }, { lat: p.lat, lng: p.lng });
      if (d < 150 && d < bd) {
        bd = d;
        best = p;
      }
    });
    return best;
  }

  // =========================================================
  // 视图切换与事件
  // =========================================================

  function switchTab(name) {
    S.view = name;
    $$('.view').forEach(function (v) {
      v.classList.toggle('active', v.id === 'view-' + name);
    });
    $$('#tabbar .tab').forEach(function (t) {
      t.classList.toggle('on', t.dataset.tab === name);
    });
    if (name === 'map') {
      setTimeout(function () {
        ensureMap();
        S.map.resize();
        S.map.render();
        refreshMapMarkers();
        if (!S.mapCentered) {
          const stats = placeStats().filter(function (s) { return !s.place.hidden; });
          if (stats.length) {
            S.map.fit(stats.map(function (s) { return { lat: s.place.lat, lng: s.place.lng }; }));
          } else if (S.lastLoc) {
            S.map.setView(S.lastLoc.lat, S.lastLoc.lng, 15);
          }
          S.mapCentered = true;
        }
      }, 60);
    }
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('on');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('on');
  }

  function anyModalOpen() {
    return $$('.modal.on').length > 0;
  }

  async function remindBackup() {
    const last = await DB.meta('lastBackupAt', 0);
    const n = S.entries.length;
    if (n >= 3 && (U.daysSince(last) > 30)) {
      const box = $('#tl-scroll');
      const b = document.createElement('div');
      b.className = 'banner';
      b.innerHTML = '<span class="grow">' +
        (last ? U.daysSince(last) + ' 天没有备份了' : '还没有备份过') +
        '，换手机前记得导出</span><button id="b-gp">去备份</button>';
      box.insertBefore(b, box.firstChild);
      const btn = $('#b-gp');
      if (btn) btn.onclick = function () { doExport(); };
    }
  }

  let backupNagged = false;

  function maybeRemindSaveBackup() {
    if (backupNagged) return;
    if (S.entries.length === 1) {
      backupNagged = true;
      setTimeout(function () {
        U.toast('提示：在「我的 → 导出全部」可随时备份到别的设备', 3400);
      }, 900);
    }
  }

  // =========================================================
  // 绑定
  // =========================================================

  function bind() {
    $$('#tabbar .tab').forEach(function (t) {
      t.onclick = function () { switchTab(t.dataset.tab); };
    });

    $('#fab-write').onclick = function () { openCompose(null); };
    $('#btn-filter').onclick = openFilter;
    $('#btn-today').onclick = function () {
      $('#tl-scroll').scrollTo({ top: 0, behavior: 'smooth' });
    };

    $('#c-cancel').onclick = async function () {
      if (S.compose && ($('#c-text').value || '').trim() && !S.editing) {
        const ok = await confirmBox('不存了？', '写下的这些会丢掉。', '丢掉');
        if (!ok) return;
      }
      closeModal('compose');
      $('#mood-bar').classList.remove('on');
      $('#weather-bar').classList.remove('on');
      S.compose = null;
      S.editing = null;
    };

    $('#c-save').onclick = saveCompose;

    $('#c-text').addEventListener('input', updateCount);

    $('#c-mood').onclick = function () {
      $('#weather-bar').classList.remove('on');
      $('#mood-bar').classList.toggle('on');
      renderMoodBarState();
    };

    $('#c-weather').onclick = function () {
      $('#mood-bar').classList.remove('on');
      $('#weather-bar').classList.toggle('on');
      renderWeatherBarState();
    };

    $('#c-place').onclick = openPicker;
    $('#c-photo').onclick = addPhoto;

    // 点空白处收起情绪条 / 天气条（捕获阶段，避免和按钮自身点击打架）
    document.addEventListener('pointerdown', function (e) {
      const t = e.target;
      const inBar = t.closest && (t.closest('#mood-bar') || t.closest('#weather-bar'));
      if (inBar) return;
      if ($('#mood-bar').classList.contains('on') && !(t.closest && t.closest('#c-mood'))) {
        $('#mood-bar').classList.remove('on');
      }
      if ($('#weather-bar').classList.contains('on') && !(t.closest && t.closest('#c-weather'))) {
        $('#weather-bar').classList.remove('on');
      }
    }, true);

    $('#r-back').onclick = function () { closeModal('read'); };
    $('#r-edit').onclick = function () {
      const e = S.entries.filter(function (x) { return x.id === S.detailId; })[0];
      closeModal('read');
      if (e) setTimeout(function () { openCompose(e); }, 120);
    };

    $('#p-cancel').onclick = function () { closeModal('picker'); };
    $('#p-ok').onclick = confirmPick;
    $('#p-locate').onclick = async function () {
      const loc = await promiseLocate(false);
      if (loc) $('#p-hint').textContent = '已移到当前位置，可微调';
    };

    $('#btn-locate').onclick = locateMe;
    $('#btn-layers').onclick = function () {
      const conf = tileConf();
      dialog({
        title: '地图与显示',
        text: '当前图源：' + conf.name + '（' + conf.note + '）\n标记：' +
          (S.settings.showMarks ? '显示中' : '已隐藏'),
        input: false,
        okText: '切换图源',
        cancelText: '关闭'
      }).then(function (r) {
        if (r === true) pickTile();
      });
    };

    $('#map-wrap').addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.pin,.map-sheet,.map-ctrl,.map-top')) return;
      closeSheet();
    });

    $$('[data-close]').forEach(function (el) {
      el.onclick = function () { closeModal(el.dataset.close); };
    });

    g.__onBack = function () {
      if ($('#mood-bar').classList.contains('on')) {
        $('#mood-bar').classList.remove('on');
        return true;
      }
      if ($('#weather-bar').classList.contains('on')) {
        $('#weather-bar').classList.remove('on');
        return true;
      }
      if ($('#dlg').classList.contains('on')) {
        $('#dlg').classList.remove('on');
        return true;
      }
      if (anyModalOpen()) {
        const open = $$('.modal.on')[0];
        closeModal(open.id);
        if (open.id === 'compose') {
          S.compose = null;
          S.editing = null;
        }
        return true;
      }
      if ($('#map-sheet').classList.contains('on')) {
        closeSheet();
        return true;
      }
      if (S.view !== 'timeline') {
        switchTab('timeline');
        return true;
      }
      return false;
    };

    if (NATIVE) {
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) {
          loadAll().then(function () {
            renderAll();
          }).catch(function () { });
        }
      });
    }
  }

  boot();
})(window);
