# 第三方组件与许可

## LXGW WenKai（霞鹜文楷）

- 用途：界面与正文字体，位于 `app/src/main/assets/web/fonts/`（Regular 一档，按
  unicode-range 切成 97 个 woff2 子集）
- 许可：SIL Open Font License 1.1
- 许可全文：[`licenses/LXGW-WenKai-OFL.txt`](licenses/LXGW-WenKai-OFL.txt)
- 上游：https://github.com/lxgw/LxgwWenKai

## 地图瓦片

- 默认「国内图源」使用高德瓦片的公开接口，按需请求，不是官方 SDK 授权。
  个人/小范围使用没问题；**如果要公开分发或商用，请先确认符合高德服务条款**，
  或改用有正式授权的地图服务。
- 备选「国际图源」使用 OpenStreetMap（WGS-84），在中国大陆通常不可达。

## 运行时依赖

Android 壳只使用系统 API（WebView / LocationManager / Storage Access Framework），
未引入任何第三方 Android 库，APK 体积里除字体外没有额外依赖。

## 关于本仓库不包含的东西

- **签名密钥**（`keystore/`）不在仓库里，也不应该提交。它一旦公开，任何人就能
  以你的名义签发升级包。
- 字体压缩包、构建产物、测试脚手架均在 `.gitignore` 中。
