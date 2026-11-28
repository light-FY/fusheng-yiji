# 浮生一记 · iOS 版

WKWebView 壳 + 只监听 `127.0.0.1` 的极小 HTTP 服务。
用 loopback 而不是 `file://` 的原因：`file://` 在 WebKit 里不是安全上下文，
`crypto.subtle`（导出加密）会不可用，IndexedDB 也时灵时不灵；
`http://127.0.0.1` 被认定为安全源，行为与 Android 版一致。

## 生成工程

需要 macOS + Xcode 15 以上。

```bash
cd platforms/ios
brew install xcodegen      # 只需一次
xcodegen generate          # 由 project.yml 生成 FushengYiji.xcodeproj
open FushengYiji.xcodeproj
```

不想装 XcodeGen 的话：Xcode 新建一个 iOS App（Storyboard 或 SwiftUI 均可），
把 `Sources/` 里的 4 个文件拖进去，删掉自动生成的 `AppDelegate`/`SceneDelegate`，
删掉 Info.plist 里的 `UIApplicationSceneManifest`，再把 `Resources/web` 以
**蓝色文件夹引用**（Create folder references）加入 target。

## 打未签名 IPA

```bash
xcodebuild -project FushengYiji.xcodeproj -scheme FushengYiji \
  -configuration Release -sdk iphoneos \
  -derivedDataPath build CODE_SIGNING_ALLOWED=NO build

mkdir -p Payload
cp -R build/Build/Products/Release-iphoneos/FushengYiji.app Payload/
zip -r fusheng-yiji-1.0.6-unsigned.ipa Payload
```

`CODE_SIGNING_ALLOWED=NO` 产出的就是未签名包，符合「无签证」要求。

## 安装到 iPhone

未签名 IPA **不能直接装**（iOS 强制签名）。可选：

- 用 AltStore / Sideloadly 用自己的 Apple ID 重签（免费账号 7 天有效，需每 7 天续签）
- 用付费开发者证书或企业证书重签
- TestFlight（需要 99 美元/年的开发者账号）

## Web 资源

`Resources/web/` 是从 `app/src/main/assets/web` 复制来的，改了 Web 代码要重新同步：

```bash
pwsh -File tools/sync-web.ps1     # Windows
# 或
bash tools/sync-web.sh            # macOS / Linux
```

## 已知未验证 / 限制

- ✅ **已由 GitHub Actions 的 `macos-15` runner 实际构建通过**，产物为
  `fusheng-yiji-1.0.6-unsigned.ipa`（4.55 MB，`Payload/FushengYiji.app/FushengYiji`
  为 162 KB arm64 Mach-O）。workflow 见 `.github/workflows/ios-unsigned.yml`。
- 本机是 Windows，无法本地复现；如需重新出包，在 Actions 里手动运行 **Build unsigned iOS IPA**。
- **导出/导入在 iOS 上目前走 Web 兜底**：`window.Android` 不存在，导出优先调用
  `navigator.share` 分享面板（可存到「文件」），失败才退回 `<a download>`；
  导入用 `<input type=file>`，可用。
- **定位未接通**：`navigator.geolocation` 在 WKWebView 里需要原生授权回调，
  本脚手架未实现，「用当前位置」在 iOS 上预计不可用（可手动拖十字选点）。
- 没有实现 Android 版的 SAF 分块文件桥，所以超大备份包（>数百 MB）在 iOS 上可能吃内存。
