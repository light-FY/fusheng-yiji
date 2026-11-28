import { webview } from '@kit.ArkWeb';
import { common } from '@kit.AbilityKit';

/**
 * 与 Android 版相同的思路：把 https://app.local/* 拦截到 rawfile。
 * 这样 Web 侧拿到的是一个真正的 https 安全源，IndexedDB 与 WebCrypto 才能工作
 * （直接用 $rawfile 加载会得到 resource:// 源，存储与加密都会失败）。
 */
const HOST: string = 'app.local';
const BASE: string = 'https://' + HOST + '/';

function mimeOf(path: string): string {
  const p: string = path.toLowerCase();
  if (p.endsWith('.html') || p.endsWith('.htm')) return 'text/html';
  if (p.endsWith('.css')) return 'text/css';
  if (p.endsWith('.js') || p.endsWith('.mjs')) return 'application/javascript';
  if (p.endsWith('.json')) return 'application/json';
  if (p.endsWith('.svg')) return 'image/svg+xml';
  if (p.endsWith('.png')) return 'image/png';
  if (p.endsWith('.jpg') || p.endsWith('.jpeg')) return 'image/jpeg';
  if (p.endsWith('.webp')) return 'image/webp';
  if (p.endsWith('.woff2')) return 'font/woff2';
  return 'application/octet-stream';
}

@Entry
@Component
struct Index {
  controller: webview.WebviewController = new webview.WebviewController();

  private asset(path: string): Uint8Array {
    const ctx = getContext(this) as common.UIAbilityContext;
    return ctx.resourceManager.getRawFileContentSync('web/' + path);
  }

  private serve(path: string): webview.WebResourceResponse | null {
    try {
      const data: Uint8Array = this.asset(path);
      const res: webview.WebResourceResponse = new webview.WebResourceResponse();
      res.setResponseCode(200);
      res.setResponseMimeType(mimeOf(path));
      res.setResponseEncoding('utf-8');
      res.setResponseData(data.buffer as ArrayBuffer);
      return res;
    } catch (e) {
      return null;
    }
  }

  build() {
    Column() {
      Web({ src: BASE + 'index.html', controller: this.controller })
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .databaseAccess(true)
        .geolocationAccess(true)
        .imageAccess(true)
        .onlineImageAccess(true)
        .fileAccess(false)
        .mixedMode(MixedMode.None)
        .onInterceptRequest((event) => {
          if (!event) {
            return null;
          }
          const url: string = event.request.getRequestUrl();
          if (url.indexOf(BASE) !== 0) {
            return null; // 瓦片等外部请求放行
          }
          let path: string = url.substring(BASE.length);
          const q: number = path.indexOf('?');
          if (q >= 0) {
            path = path.substring(0, q);
          }
          if (path.length === 0) {
            path = 'index.html';
          }
          if (path.indexOf('..') >= 0) {
            return null;
          }
          return this.serve(path);
        })
        .onConsole((event) => {
          return false;
        })
        .width('100%')
        .height('100%')
    }
    .width('100%')
    .height('100%')
  }
}
