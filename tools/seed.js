/* 测试用数据种子：只存在于 preview/site，不进入 APK */
(function () {
  'use strict';
  const DB = window.DB;

  function canvasImage(w, h, painter) {
    return new Promise(function (res) {
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext('2d');
      painter(ctx, w, h);
      cv.toBlob(function (b) { res(b); }, 'image/webp', 0.8);
    });
  }

  function paintDusk(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#2c3444');
    g.addColorStop(0.55, '#7d5f4e');
    g.addColorStop(1, '#d8a06a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,220,170,.55)';
    ctx.beginPath();
    ctx.arc(w * 0.68, h * 0.42, w * 0.09, 0, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(20,24,32,.55)';
    for (let i = 0; i < 5; i++) {
      const bw = w * (0.1 + i * 0.03);
      ctx.fillRect(w * (0.05 + i * 0.19), h * (0.62 + (i % 2) * 0.05), bw, h);
    }
  }

  function paintLeaf(ctx, w, h) {
    ctx.fillStyle = '#f3ead8';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(160,120,70,.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.1, h * (0.15 + i * 0.09));
      ctx.bezierCurveTo(w * 0.4, h * (0.1 + i * 0.09), w * 0.6, h * (0.22 + i * 0.09), w * 0.92, h * (0.12 + i * 0.09));
      ctx.stroke();
    }
    ctx.fillStyle = '#a6402f';
    ctx.beginPath();
    ctx.ellipse(w * 0.45, h * 0.5, w * 0.14, h * 0.07, -0.5, 0, 7);
    ctx.fill();
  }

  function paintWater(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#cfd8d6');
    g.addColorStop(0.5, '#8fa6a4');
    g.addColorStop(1, '#4f6462');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.moveTo(0, h * (0.2 + i * 0.05));
      ctx.lineTo(w, h * (0.22 + i * 0.05));
      ctx.stroke();
    }
  }

  function paintDesk(ctx, w, h) {
    ctx.fillStyle = '#e8dcc6';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c9b48f';
    ctx.fillRect(w * 0.1, h * 0.15, w * 0.8, h * 0.7);
    ctx.strokeStyle = 'rgba(90,70,50,.25)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.14, h * (0.28 + i * 0.09));
      ctx.lineTo(w * 0.86, h * (0.28 + i * 0.09));
      ctx.stroke();
    }
    ctx.fillStyle = '#a6402f';
    ctx.fillRect(w * 0.62, h * 0.2, w * 0.16, h * 0.16);
  }

  async function makeImg(painter, w, h) {
    const blob = await canvasImage(w || 900, h || 1200, painter);
    const id = U.uid();
    await DB.put('images', { id: id, blob: blob, w: w || 900, h: h || 1200, name: 'seed' });
    return id;
  }

  async function seed() {
    const now = Date.now();
    const day = 86400000;

    const p1 = { id: U.uid(), name: '武康路', address: '上海市徐汇区 · 梧桐树下', lat: 31.2093, lng: 121.4365, hidden: 0, createdAt: now - 40 * day, updatedAt: now - 40 * day };
    const p2 = { id: U.uid(), name: '外滩', address: '上海市黄浦区 · 江边', lat: 31.2397, lng: 121.4998, hidden: 0, createdAt: now - 30 * day, updatedAt: now - 30 * day };
    const p3 = { id: U.uid(), name: '西湖', address: '浙江省杭州市 · 断桥', lat: 30.2590, lng: 120.1490, hidden: 0, createdAt: now - 20 * day, updatedAt: now - 20 * day };
    const p4 = { id: U.uid(), name: '家里', address: '上海市静安区', lat: 31.2245, lng: 121.4468, hidden: 1, createdAt: now - 10 * day, updatedAt: now - 10 * day };
    await DB.bulkPut('places', [p1, p2, p3, p4]);

    const i1 = await makeImg(paintDusk, 900, 1200);
    const i2 = await makeImg(paintLeaf, 900, 900);
    const i3 = await makeImg(paintWater, 1200, 900);
    const i4 = await makeImg(paintDesk, 900, 1200);

    const mkId = U.uid();
    await DB.put('marks', { id: mkId, blob: await canvasImage(240, 240, paintLeaf), name: '落叶' });

    const entries = [
      {
        id: U.uid(), createdAt: now - 2 * 3600000, updatedAt: now - 2 * 3600000,
        placeId: p1.id, mood: 'calm',
        text: '下午在武康路走了很久。梧桐叶子落了一半，路上铺着一层褐色的光。\n\n在一家小咖啡店坐到天色发蓝，隔壁桌两个人在谈一个不会实现的计划，说得那么认真。',
        imageIds: [i1, i2]
      },
      {
        id: U.uid(), createdAt: now - 3 * day, updatedAt: now - 3 * day,
        placeId: p4.id, mood: 'tired',
        text: '一整天没出门。把窗帘拉到只剩一条缝，光从那里进来，像一把很薄的刀。\n\n晚上煮了面，忘了放盐。',
        imageIds: []
      },
      {
        id: U.uid(), createdAt: now - 6 * day, updatedAt: now - 6 * day,
        placeId: p2.id, mood: 'joy',
        text: '江风有点凉，对岸的灯一盏一盏亮起来。有人在对岸放烟花，很矮，几乎要沉到水里。\n\n站着看了十分钟，什么都没想。',
        imageIds: [i3]
      },
      {
        id: U.uid(), createdAt: now - 11 * day, updatedAt: now - 11 * day,
        placeId: p3.id, mood: 'miss',
        text: '在断桥边上坐了一个下午。湖面很静，偶尔有船过去，把倒影划开又合上。\n\n想起一些很久以前的事，具体是什么记不清了，只记得那时候也是这样的天气。',
        imageIds: [i4]
      },
      {
        id: U.uid(), createdAt: now - 20 * day, updatedAt: now - 20 * day,
        placeId: p4.id, mood: 'fret',
        text: '有些事悬着，落不下来，也走不开。',
        imageIds: []
      },
      {
        id: U.uid(), createdAt: now - 34 * day, updatedAt: now - 34 * day,
        placeId: p1.id, mood: 'mark:' + mkId,
        text: '路过那棵树，叶子已经黄透了。',
        imageIds: []
      },
      {
        id: U.uid(), createdAt: now - 48 * day, updatedAt: now - 48 * day,
        placeId: p3.id, mood: 'sad',
        text: '离开的时候下了雨，车站的人都在跑。我没有伞，也不着急。',
        imageIds: []
      }
    ];
    await DB.bulkPut('entries', entries);
    await DB.setMeta('lastBackupAt', now - 41 * day);
    await DB.setMeta('settings', { tile: 'amap', showMarks: true, enc: true });
  }

  async function run() {
    const q = new URLSearchParams(location.search);
    const view = q.get('v') || 'timeline';

    if (!(await DB.meta('demoSeeded', false))) {
      await seed();
      await DB.setMeta('demoSeeded', true);
    }
    await window.__test.refresh();

    if (view === 'map') {
      window.__test.switchTab('map');
    } else if (view === 'places') {
      window.__test.switchTab('places');
    } else if (view === 'me') {
      window.__test.switchTab('me');
    } else if (view === 'compose') {
      window.__test.openCompose(null);
    } else if (view === 'read') {
      const first = window.__test.state.entries[0];
      window.__test.openRead(first.id);
    } else if (view === 'picker') {
      window.__test.openCompose(null);
      setTimeout(function () { window.__test.openPicker(); }, 400);
    }
    document.documentElement.setAttribute('data-ready', '1');
  }

  window.__seedRun = run;
  setTimeout(run, 60);
})();
