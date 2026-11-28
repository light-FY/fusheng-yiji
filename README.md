# 浮生一记 · A Record of a Floating Life

<img src="preview/icon-512.png" width="96" align="right" alt="icon">

一个只在手机本地的日记 App：写字、贴图、在地图上标一个地点、记下当时的天气。
全部数据存在这台手机上，不注册、不上传、不联网也能写（地图瓦片除外）。

---

## 安装

- 安装包：`dist/fusheng-yiji-1.0.6.apk`（4.6 MB）
- 要求：Android 8.0 及以上（minSdk 26）
- 传给别人时用网盘/直链，**不要用微信直接发 apk**（会被拦），装的时候允许「未知来源」

## 三个平台

界面与业务逻辑只有一份：`app/src/main/assets/web/`（原生 HTML/CSS/JS）。
各平台只是壳，负责三件事——给 Web 一个安全源、把系统能力桥给它、打包。

| 平台 | 状态 | 产物 |
|---|---|---|
| Android | ✅ 可安装（已签名） | `fusheng-yiji-1.0.6.apk` · 4.60 MB |
| HarmonyOS | ✅ 已构建（未签名） | `fusheng-yiji-1.0.6-unsigned.hap` · 4.75 MB |
| iOS | ✅ 已构建（未签名） | `fusheng-yiji-1.0.6-unsigned.ipa` · 4.55 MB · arm64 |

三个包都挂在 [Release](https://github.com/light-FY/fusheng-yiji/releases/tag/v1.0.6)。

- **HAP** 用 HarmonyOS command-line-tools 5.0.5.200 + SDK 5.0.1(13) + JDK 17 本地编译，
  `hvigorw assembleHap --mode module -p product=default -p buildMode=debug`，未配置签名时 hvigor 自动跳过签名。
- **IPA** 由 GitHub Actions 的 `macos-15` runner 构建（`CODE_SIGNING_ALLOWED=NO`），
  workflow 在 `.github/workflows/ios-unsigned.yml`，工程由 XcodeGen 生成。

**未签名**意味着：HAP 要在 DevEco 里用华为账号签名后才能 `hdc install`；
IPA 要用 Sideloadly / AltStore 拿自己的 Apple ID 重签（免费账号 7 天有效）。


改完 Web 代码后，同步到两个平台工程：

```powershell
pwsh -File tools/sync-web.ps1     # 或 bash tools/sync-web.sh
```


---

## 用法

| 想做的事 | 怎么做 |
|---|---|
| 写一记 | 首页右下角「＋」 |
| 按时间筛选 | 首页右上角漏斗：最近 7/30/90 天、按年份、自定义区间 |
| 标地点 | 写作页底部「此地」→ 拖地图把十字对准，或点右侧定位按钮 |
| 标情绪 | 写作页底部「无所名」→ 六个预设（平静/欢喜/思念/难过/烦忧/疲惫） |
| 标天气 | 写作页底部「天气」→ 晴/多云/阴/雨/雷/雪/雾/风（手动选，不联网） |
| **自设标记** | 写作页情绪条**末尾的「＋」**，或「我的 → 新建标记」；填一个颜色 + 一个字 |
| 加照片 | 写作页文字下方的「添加照片」按钮，或底部「照片」 |
| 看某地写过的 | 地图上点标记 → 底部弹出该处的所有日记 |
| 从日记跳到地点 | 打开一记 → 点地点标签 |
| 隐藏某处标记 | 地图上点标记 →「在地图上隐藏此处」；也可从「地点」里点开隐藏的那处恢复 |
| 备份 | 我的 → 导出全部（可设口令加密） |
| 换手机 | 旧机导出 → 传文件 → 新机导入（会合并，不会覆盖已有日记） |

标记和照片是两件事：**标记只来自你自己设的「颜色 + 文字」**（或旧的图片标记），
照片只用于日记配图，两者互不相干。

---

## 数据放在哪

全部在本机 WebView 的 IndexedDB 里，**没有任何服务器**。

导出的备份是一个普通 zip，任何工具都能打开：

```
manifest.json        版本、导出时间、条目数
entries.jsonl        一行一条日记（纯 JSON）
places.jsonl         地点
images/index.json    图片索引（尺寸、原文件名）
images/<id>.webp     原始图片
marks/index.json     自定义标记索引
marks/<id>.png       自定义标记图
```

开加密时，整个 zip 会被 AES-256-GCM 包一层，格式为
`"FSYJ1" + salt(16) + iv(12) + 密文`，密钥由口令经 PBKDF2-SHA256（15 万次）派生。
**口令丢了就真的打不开**，这是设计如此。

导入是**合并**而不是覆盖：按日记 id 去重，两边都改过的会保留较新的那份，
旧版本另存成一条「副本」而不是丢弃。

---

## 地图与坐标

- 坐标统一以 **WGS-84** 存储。
- 默认图源是**高德瓦片**（GCJ-02 坐标系）。渲染时才做 WGS-84 → GCJ-02 转换，
  所以换图源不会让已标的地点错位。上海一带两者相差约 480 米，这一步不能省。
- **拖动地图时，中心点必须整体转回 WGS-84 再存**。只转纬度不转经度的话，
  每拖一次就会偏约 480 米——v1.0.0 就是这个 bug，v1.0.1 已修。
- 高分屏（devicePixelRatio ≥ 1.5）用 retina 取瓦片：放大一级取图、按 128px 绘制，
  得到 2 倍像素密度，地图不再发虚。手势松手时把缩放吸附到整数层级，避免像素级拉伸。
- **瓦片层级有上限**：高德 z=19、z=20 返回的是 179 字节的空白图（不是错误，是 200 的正常响应）。
  retina 会去取高一级瓦片，所以最高层级时必须回落到 256px 绘制，否则整屏变白。图源各自带 maxTileZoom。
- **瓦片坐标必须相对化**：Z=18 时一块瓦片的绝对像素坐标会到 5474 万，
  超过 Chromium 布局定点数（2^31/64 ≈ 3355 万）后坐标被钳位，所有瓦片塌到边界，
  表现为「放大后只剩左边一条瓦片」。现在以视野中心所在瓦片为原点，
  变换值恒在几百像素内。v1.0.1 及以前有这个 bug，v1.0.2 已修。
- 「我的 → 地图图源」可切到 OpenStreetMap（WGS-84 原生，但**境内常被墙**）。
- 瓦片层加了 `sepia(.28) saturate(.62)` 滤镜，让冷色调地图落进宣纸底色里，同时保住对比度。
- 无网时地图显示纸色底 + 已有标记，日记照常可写可看。

---

## 字体

打包了**霞鹜文楷 Regular**（SIL OFL 1.1），按 unicode-range 切成 97 个子集，
浏览器只加载用到的分片。这样在默认只有无衬线中文字的设备上也能保持「手记」的气质。

---

## 重新构建

需要：JDK 17、Android SDK（build-tools 35、platform android-36）。**不需要 Gradle，不需要联网。**

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File build.ps1
```

流程：`aapt2 compile → aapt2 link → javac → d8 → 合成 → zipalign → apksigner`

签名文件在 `keystore/fusheng.keystore`（别名 `fusheng`，口令 `fusheng1`）。

> ⚠️ **这个 keystore 要留好。** 换了它，新版本就无法覆盖安装，用户只能卸载重装（数据在本地，卸载即丢，务必先导出）。

工程结构：

```
app/src/main/
  AndroidManifest.xml
  java/com/fusheng/yiji/MainActivity.java     WebView 壳 + 资源拦截 + SAF 文件桥
  java/com/fusheng/yiji/LocationHelper.java   单次定位
  assets/web/                                 全部界面与逻辑（原生 HTML/CSS/JS）
    index.html  css/  js/  fonts/
tools/   图标生成、打包、测试设施
```

---

## 测试

```powershell
node tools/test_core.js     # ZIP 读写、加密往返、坐标转换、投影（13 项）
node tools/test_dom.js      # jsdom 里真跑一遍交互（26 项，需先 npm i jsdom fake-indexeddb）
```

DOM 测试里有三项是专门钉住地图 bug 的回归断言：零位移拖动后中心必须不动
（旧实现会跳约 480 米）、retina 瓦片必须是 128px、以及 Z18 下瓦片偏移必须保持在
一万像素以内（旧实现是 5474 万，会超出布局定点范围而塌成一条）。

---

## 已知限制

- 只有 Android。iPhone 装不了 APK。
- 地图瓦片需要联网；完全离线时没有底图。
- 没有账号与自动同步，换机靠导出/导入（这是刻意的取舍）。
- 高德瓦片走的是公开瓦片接口，不是官方 SDK 授权；个人小范围使用没问题，若要公开分发应换成正式授权的图源。
- 视觉与手感尚未在真机/模拟器上验证（构建环境禁止了 Chromium 与模拟器所需的系统调用），逻辑层已通过 39 项自动检查。
