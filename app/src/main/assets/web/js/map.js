/* 浮生一记 · 轻量地图引擎
   墨卡托投影 + 瓦片拼接 + 手势缩放 + 标记层。
   数据一律以 WGS-84 存储；若瓦片源是 GCJ-02（国内图源），仅在渲染时转换。 */

(function (g) {
  'use strict';

  const TILE = 256;
  const PI = Math.PI;
  const A = 6378245.0;
  const EE = 0.00669342162296594323;

  function outOfChina(lat, lng) {
    return !(lng >= 72.004 && lng <= 137.8347 && lat >= 0.8293 && lat <= 55.8271);
  }

  function tLat(x, y) {
    let r = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    r += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
    r += (20.0 * Math.sin(y * PI) + 40.0 * Math.sin(y / 3.0 * PI)) * 2.0 / 3.0;
    r += (160.0 * Math.sin(y / 12.0 * PI) + 320 * Math.sin(y * PI / 30.0)) * 2.0 / 3.0;
    return r;
  }

  function tLng(x, y) {
    let r = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    r += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
    r += (20.0 * Math.sin(x * PI) + 40.0 * Math.sin(x / 3.0 * PI)) * 2.0 / 3.0;
    r += (150.0 * Math.sin(x / 12.0 * PI) + 300.0 * Math.sin(x / 30.0 * PI)) * 2.0 / 3.0;
    return r;
  }

  function wgs2gcj(lat, lng) {
    if (outOfChina(lat, lng)) return { lat: lat, lng: lng };
    let dLat = tLat(lng - 105.0, lat - 35.0);
    let dLng = tLng(lng - 105.0, lat - 35.0);
    const radLat = lat / 180.0 * PI;
    let magic = Math.sin(radLat);
    magic = 1 - EE * magic * magic;
    const sqrtMagic = Math.sqrt(magic);
    dLat = (dLat * 180.0) / ((A * (1 - EE)) / (magic * sqrtMagic) * PI);
    dLng = (dLng * 180.0) / (A / sqrtMagic * Math.cos(radLat) * PI);
    return { lat: lat + dLat, lng: lng + dLng };
  }

  function gcj2wgs(lat, lng) {
    if (outOfChina(lat, lng)) return { lat: lat, lng: lng };
    let wlat = lat;
    let wlng = lng;
    for (let i = 0; i < 6; i++) {
      const p = wgs2gcj(wlat, wlng);
      const dLat = p.lat - lat;
      const dLng = p.lng - lng;
      wlat -= dLat;
      wlng -= dLng;
      if (Math.abs(dLat) < 1e-9 && Math.abs(dLng) < 1e-9) break;
    }
    return { lat: wlat, lng: wlng };
  }

  function project(lat, lng, z) {
    const size = TILE * Math.pow(2, z);
    const x = (lng + 180) / 360 * size;
    const sin = Math.sin(lat * PI / 180);
    const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * PI)) * size;
    return { x: x, y: y };
  }

  function unproject(x, y, z) {
    const size = TILE * Math.pow(2, z);
    const lng = x / size * 360 - 180;
    const n = PI - 2 * PI * y / size;
    const lat = 180 / PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
    return { lat: lat, lng: lng };
  }

  function MapView(root, opts) {
    this.root = root;
    this.opts = Object.assign({
      minZoom: 3,
      maxZoom: 18,
      zoom: 14,
      lat: 31.2304,
      lng: 121.4737,
      crs: 'wgs84',
      retina: false,
      maxTileZoom: 18,
      tiles: null,
      fallbackTiles: null,
      interactive: true,
      onMove: null,
      onTap: null
    }, opts || {});

    const tilesEl = root.querySelector('[id$="tiles"]');
    const markersEl = root.querySelector('[id$="markers"]');
    const meEl = root.querySelector('[id$="me"]');
    this.tilesEl = tilesEl;
    this.markersEl = markersEl;
    this.meEl = meEl;

    this.z = this.opts.zoom;
    this.lat = this.opts.lat;
    this.lng = this.opts.lng;
    this.tileCache = new Map();
    this.markers = [];
    this.pointers = new Map();
    this.lastDist = 0;
    this.lastMid = null;
    this.dragMoved = 0;
    this.downAt = 0;
    this.tapCandidate = null;
    this.failCount = 0;
    this.warned = false;

    this._bind();
    this.resize();
    this.render();

    const self = this;
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(function () { self.resize(); self.render(); });
      this.ro.observe(root);
    } else {
      this._onResize = function () { self.resize(); self.render(); };
      g.addEventListener('resize', this._onResize);
    }
  }

  MapView.prototype.crsToDisp = function (lat, lng) {
    return this.opts.crs === 'gcj02' ? wgs2gcj(lat, lng) : { lat: lat, lng: lng };
  };

  MapView.prototype.dispToCrs = function (lat, lng) {
    return this.opts.crs === 'gcj02' ? gcj2wgs(lat, lng) : { lat: lat, lng: lng };
  };

  MapView.prototype.resize = function () {
    this.w = this.root.clientWidth || 320;
    this.h = this.root.clientHeight || 480;
  };

  MapView.prototype.setTiles = function (fn, fallback, crs, maxTileZoom) {
    this.opts.tiles = fn;
    this.opts.fallbackTiles = fallback || null;
    if (crs) this.opts.crs = crs;
    if (maxTileZoom) this.opts.maxTileZoom = maxTileZoom;
    this.tileCache.forEach(function (img) { img.remove(); });
    this.tileCache.clear();
    this.render();
  };

  MapView.prototype.setView = function (lat, lng, z) {
    this.lat = Math.max(-85, Math.min(85, lat));
    this.lng = lng;
    if (typeof z === 'number') this.z = Math.max(this.opts.minZoom, Math.min(this.opts.maxZoom, z));
    this.render();
  };

  MapView.prototype.getCenter = function () {
    return this.latLngAt(this.w / 2, this.h / 2);
  };

  MapView.prototype.latLngAt = function (px, py) {
    const Z = this.zoomInt();
    const s = Math.pow(2, this.z - Z);
    const c = this.crsToDisp(this.lat, this.lng);
    const cz = project(c.lat, c.lng, Z);
    const tx = this.w / 2 - cz.x * s;
    const ty = this.h / 2 - cz.y * s;
    const p = unproject((px - tx) / s, (py - ty) / s, Z);
    return this.dispToCrs(p.lat, p.lng);
  };

  MapView.prototype.zoomInt = function () {
    let Z = Math.round(this.z);
    Z = Math.max(this.opts.minZoom, Math.min(this.opts.maxZoom, Z));
    return Z;
  };

  MapView.prototype.render = function () {
    // 容器尺寸可能在弹层展开后才确定，这里兜一次，避免用 0/旧尺寸布局
    const cw = this.root.clientWidth;
    const ch = this.root.clientHeight;
    if ((cw && Math.abs(cw - this.w) > 1) || (ch && Math.abs(ch - this.h) > 1)) {
      this.resize();
    }

    const Z = this.zoomInt();
    const s = Math.pow(2, this.z - Z);
    const c = this.crsToDisp(this.lat, this.lng);
    const cz = project(c.lat, c.lng, Z);

    // retina 取高一级瓦片，但不能超过图源真实存在的层级
    // （高德 z=19 起返回 179 字节的空白图，取到就会变成一片白）
    const wantRetina = this.opts.retina ? 1 : 0;
    const maxTZ = this.opts.maxTileZoom || 18;
    let TZ = Z + wantRetina;
    if (TZ > maxTZ) TZ = maxTZ;
    const TS = TILE * Math.pow(2, Z - TZ);

    // 以「中心所在瓦片」的左上角为原点：世界坐标在高层级可达上千万像素，
    // 直接当 CSS 坐标会超出布局系统的定点数范围而塌陷（表现为只剩一条瓦片）。
    // 减去原点后，所有变换值都只剩几十到几百像素。
    const ex = Math.floor(cz.x / TS) * TS;
    const ey = Math.floor(cz.y / TS) * TS;
    const tx = (ex - cz.x) * s + this.w / 2;
    const ty = (ey - cz.y) * s + this.h / 2;

    this._Z = Z;
    this._s = s;
    this._TZ = TZ;
    this._TS = TS;
    this._ex = ex;
    this._ey = ey;
    this._tx = tx;
    this._ty = ty;

    this.tilesEl.style.transformOrigin = '0 0';
    this.tilesEl.style.transform = 'translate3d(' + tx + 'px,' + ty + 'px,0) scale(' + s + ')';

    this._tiles();
    this._markers();
    this._me();

    if (this.opts.onMove) this.opts.onMove(this.getCenter(), this.z);
  };

  MapView.prototype._tiles = function () {
    const TS = this._TS;
    const TZ = this._TZ;
    const s = this._s;
    const n = Math.pow(2, TZ);

    // 屏幕左上角对应的世界坐标（单位：显示层级 Z 的像素）
    const left = this._ex - this._tx / s;
    const top = this._ey - this._ty / s;
    const right = left + this.w / s;
    const bottom = top + this.h / s;

    const x0 = Math.floor(left / TS);
    const x1 = Math.floor(right / TS);
    const y0 = Math.floor(top / TS);
    const y1 = Math.floor(bottom / TS);

    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 80) {
      return;
    }

    const want = new Set();
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        if (y < 0 || y >= n) continue;
        const wx = ((x % n) + n) % n;
        const key = TZ + '/' + wx + '/' + y;
        want.add(key);
        let img = this.tileCache.get(key);
        if (!img) {
          img = document.createElement('img');
          img.draggable = false;
          img.alt = '';
          img.style.width = TS + 'px';
          img.style.height = TS + 'px';
          img.__x = x;
          img.__y = y;
          const self = this;
          img.onload = function () { img.classList.add('loaded'); };
          img.onerror = function () {
            self.failCount++;
            if (img.dataset.fb !== '1' && self.opts.fallbackTiles) {
              img.dataset.fb = '1';
              img.src = self.opts.fallbackTiles(TZ, wx, y);
              return;
            }
            img.classList.add('loaded');
            img.style.opacity = '0';
            if (self.failCount === 4 && !self.warned && self.opts.onTileFail) {
              self.warned = true;
              self.opts.onTileFail();
            }
          };
          img.src = this.opts.tiles(TZ, wx, y);
          this.tilesEl.appendChild(img);
          this.tileCache.set(key, img);
        } else {
          img.__x = x;
          img.__y = y;
        }
      }
    }

    // 原点 ex/ey 会随平移改变，所有缓存瓦片都要按新原点重新定位
    const ex = this._ex;
    const ey = this._ey;
    this.tileCache.forEach(function (img) {
      img.style.left = (img.__x * TS - ex) + 'px';
      img.style.top = (img.__y * TS - ey) + 'px';
    });

    this.tileCache.forEach(function (img, key) {
      if (!want.has(key)) {
        img.remove();
        this.tileCache.delete(key);
      }
    }, this);
  };

  MapView.prototype.setMarkers = function (list) {
    this.markers = list || [];
    this._rebuildMarkers();
    this.render();
  };

  MapView.prototype._rebuildMarkers = function () {
    const self = this;
    this.markersEl.innerHTML = '';
    this.markers.forEach(function (m) {
      const pin = document.createElement('div');
      pin.className = 'pin' + (m.active ? ' active' : '');
      pin.style.setProperty('--c', m.color || '#4A423A');
      const inner = document.createElement('div');
      inner.className = 'pin-in';
      if (m.imgUrl) {
        const im = document.createElement('img');
        im.src = m.imgUrl;
        inner.appendChild(im);
      } else {
        const sp = document.createElement('span');
        sp.textContent = m.glyph || '记';
        inner.appendChild(sp);
      }
      pin.appendChild(inner);
      pin.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (m.onTap) m.onTap(m);
      });
      m._el = pin;
      self.markersEl.appendChild(pin);
    });
  };

  MapView.prototype._markers = function () {
    const Z = this._Z;
    const s = this._s;
    const ex = this._ex;
    const ey = this._ey;
    const tx = this._tx;
    const ty = this._ty;
    this.markers.forEach(function (m) {
      if (!m._el) return;
      const d = this.crsToDisp(m.lat, m.lng);
      const p = project(d.lat, d.lng, Z);
      const x = (p.x - ex) * s + tx;
      const y = (p.y - ey) * s + ty;
      if (x < -60 || x > this.w + 60 || y < -60 || y > this.h + 60) {
        m._el.style.display = 'none';
        return;
      }
      m._el.style.display = '';
      m._el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
    }, this);
  };

  MapView.prototype.setMe = function (lat, lng) {
    this.meLL = { lat: lat, lng: lng };
    this.render();
  };

  MapView.prototype.hideMe = function () {
    this.meLL = null;
    if (this.meEl) this.meEl.classList.remove('on');
  };

  MapView.prototype._me = function () {
    if (!this.meEl) return;
    if (!this.meLL) {
      this.meEl.classList.remove('on');
      return;
    }
    const d = this.crsToDisp(this.meLL.lat, this.meLL.lng);
    const p = project(d.lat, d.lng, this._Z);
    const x = (p.x - this._ex) * this._s + this._tx;
    const y = (p.y - this._ey) * this._s + this._ty;
    this.meEl.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
    this.meEl.classList.add('on');
  };

  MapView.prototype.fit = function (points, pad) {
    if (!points || !points.length) return;
    const p = pad == null ? 0.18 : pad;
    let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
    points.forEach(function (q) {
      minLat = Math.min(minLat, q.lat);
      maxLat = Math.max(maxLat, q.lat);
      minLng = Math.min(minLng, q.lng);
      maxLng = Math.max(maxLng, q.lng);
    });
    if (minLat === maxLat && minLng === maxLng) {
      this.setView(minLat, minLng, 15);
      return;
    }
    const nw = this.crsToDisp(maxLat, minLng);
    const se = this.crsToDisp(minLat, maxLng);
    let z = 17;
    while (z > this.opts.minZoom) {
      const a = project(nw.lat, nw.lng, z);
      const b = project(se.lat, se.lng, z);
      const dw = Math.abs(b.x - a.x) / (this.w * (1 - p * 2));
      const dh = Math.abs(b.y - a.y) / (this.h * (1 - p * 2));
      if (dw <= 1 && dh <= 1) break;
      z -= 1;
    }
    const mid = this.dispToCrs((nw.lat + se.lat) / 2, (nw.lng + se.lng) / 2);
    this.setView(mid.lat, mid.lng, z);
  };

  MapView.prototype.zoomBy = function (delta) {
    this.z = Math.max(this.opts.minZoom, Math.min(this.opts.maxZoom, this.z + delta));
    this.render();
  };

  // ---------------- 手势 ----------------

  MapView.prototype._bind = function () {
    if (!this.opts.interactive) return;
    const self = this;
    const el = this.root;

    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    el.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('.map-sheet,.map-ctrl,.map-top,.pick-form,.pick-ctrl')) {
        return;
      }
      el.setPointerCapture && el.setPointerCapture(e.pointerId);
      self.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      self.dragMoved = 0;
      self.downAt = Date.now();
      if (self.pointers.size === 2) {
        self.lastDist = self._dist();
        self.lastMid = self._mid();
      }
    });

    el.addEventListener('pointermove', function (e) {
      const p = self.pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      self.dragMoved += Math.abs(dx) + Math.abs(dy);

      if (self.pointers.size === 1) {
        self._pan(dx, dy);
      } else if (self.pointers.size >= 2) {
        const d = self._dist();
        const mid = self._mid();
        if (self.lastDist > 0 && d > 0) {
          const delta = Math.log(d / self.lastDist) / Math.LN2;
          self.z = Math.max(self.opts.minZoom, Math.min(self.opts.maxZoom, self.z + delta));
        }
        if (self.lastMid) {
          self._pan(mid.x - self.lastMid.x, mid.y - self.lastMid.y);
        } else {
          self.render();
        }
        self.lastDist = d;
        self.lastMid = mid;
      }
    });

    function up(e) {
      const was = self.pointers.size;
      self.pointers.delete(e.pointerId);
      if (self.pointers.size < 2) {
        self.lastDist = 0;
        self.lastMid = null;
      }
      if (self.pointers.size === 0) self._settle();
      if (was === 1 && self.pointers.size === 0) {
        if (self.dragMoved < 8 && Date.now() - self.downAt < 320) {
          if (self.opts.onTap) self.opts.onTap(e.clientX, e.clientY);
        }
      }
    }

    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);

    el.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.zoomBy(-e.deltaY * 0.0022);
    }, { passive: false });

    el.addEventListener('dblclick', function (e) {
      e.preventDefault();
      self.zoomBy(1);
    });
  };

  MapView.prototype._pan = function (dx, dy) {
    const Z = this.zoomInt();
    const s = Math.pow(2, this.z - Z);
    const c = this.crsToDisp(this.lat, this.lng);
    const cz = project(c.lat, c.lng, Z);
    const np = unproject(cz.x - dx / s, cz.y - dy / s, Z);
    // 关键：np 是「显示坐标系」的反投影，必须整体转回 WGS-84 再存，
    // 否则在 GCJ-02 图源下每拖动一次就会偏移约 500 米。
    const w = this.dispToCrs(np.lat, np.lng);
    this.lat = Math.max(-85, Math.min(85, w.lat));
    this.lng = w.lng;
    this.render();
  };

  // 手势结束时把缩放吸附到整数层级：静止时瓦片恒为 1:1 绘制，不会因缩放倍数发虚
  MapView.prototype._settle = function () {
    const r = Math.max(this.opts.minZoom, Math.min(this.opts.maxZoom, Math.round(this.z)));
    if (Math.abs(this.z - r) > 1e-6) {
      this.z = r;
      this.render();
    }
  };

  MapView.prototype._dist = function () {
    const a = Array.from(this.pointers.values());
    if (a.length < 2) return 0;
    const dx = a[0].x - a[1].x;
    const dy = a[0].y - a[1].y;
    return Math.sqrt(dx * dx + dy * dy);
  };

  MapView.prototype._mid = function () {
    const a = Array.from(this.pointers.values());
    if (a.length < 2) return null;
    return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 };
  };

  MapView.prototype.destroy = function () {
    if (this.ro) this.ro.disconnect();
    if (this._onResize) g.removeEventListener('resize', this._onResize);
    this.tileCache.forEach(function (img) { img.remove(); });
    this.tileCache.clear();
    if (this.markersEl) this.markersEl.innerHTML = '';
  };

  MapView.wgs2gcj = wgs2gcj;
  MapView.gcj2wgs = gcj2wgs;
  MapView.project = project;
  MapView.unproject = unproject;

  g.MapView = MapView;
})(window);
