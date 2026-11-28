# 浮生一记 · HarmonyOS 版

DevEco Studio 工程（Stage 模型）。界面与逻辑复用 `app/src/main/assets/web`，
通过 `rawfile` 打包，用 `onInterceptRequest` 把 `https://app.local/*` 映射到 rawfile，
这样 Web 侧拿到的是真正的 https 安全源——**IndexedDB 与 WebCrypto 才能工作**。

## 构建（Windows 即可）

1. 用 DevEco Studio 打开本目录（`platforms/harmony`）。
2. 首次打开会提示下载 HarmonyOS SDK，需登录华为账号同意协议，等它装完。
3. 如果 `build-profile.json5` 里的 `compatibleSdkVersion` 与你装的 SDK 不一致，改成实际版本
   （例如 `"6.0.0(20)"`）。
4. `Build → Build Hap(s)/APP(s) → Build Hap(s)`。
5. 产物：
   ```
   entry/build/default/outputs/default/entry-default-unsigned.hap
   ```
   没有配置签名时 hvigor 输出的就是 **unsigned** HAP，符合「无签证」要求。

命令行也可以（需先在 DevEco 里跑过一次，让 `hvigor` 依赖就位）：

```powershell
cd platforms/harmony
hvigorw assembleHap --mode module -p product=default -p buildMode=debug --no-daemon
```

## 安装到手机

未签名的 HAP **不能直接安装**。两种做法：

- **自动签名**：DevEco 里 `File → Project Structure → Signing Configs` 勾选
  `Automatically generate signature`（需登录华为账号），重新构建即得已签名包，可直接 `hdc install`。
- **手动签名**：用 SDK 自带的 `hap-sign-tool.jar` 生成证书后签名。

## Web 资源

`entry/src/main/resources/rawfile/web/` 是从 `app/src/main/assets/web` **复制**过来的。
改了 Web 代码后要重新同步：

```powershell
pwsh -File tools/sync-web.ps1
```

## 已知未验证

- ✅ **已在本机构建通过**（command-line-tools 5.0.5.200 + SDK 5.0.1(13) + JDK 17），
  产物 `entry/build/default/outputs/default/entry-default-unsigned.hap`，约 4.75 MB，
  含 `module.json`、`ets/modules.abc`、106 个 rawfile。
- `onInterceptRequest` 的写法已通过 ArkTS 编译（`WebResourceResponse` 是全局类，不在 `webview` 命名空间）；
  但**网页是否真的通过 `https://app.local` 加载、IndexedDB 是否持久化**仍需真机确认。
- 定位：`geolocationAccess(true)` 已开，`navigator.geolocation` 在 ArkWeb 下需系统授权，未实机验证。
- 导出/导入：HarmonyOS 下没有 `window.Android`，走 Web 兜底（分享面板 / 文件选择器），未实机验证。
