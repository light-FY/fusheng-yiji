import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    private var server: LoopbackServer?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        let root = Bundle.main.resourceURL!.appendingPathComponent("web")

        // WKWebView 用 file:// 加载时不是安全上下文，WebCrypto 和 IndexedDB 都不可靠。
        // 起一个只监听 127.0.0.1 的极小 HTTP 服务，得到 http://127.0.0.1 这个安全源，
        // 与 Android 版「https://app.local」的定位一致。
        let srv = LoopbackServer(root: root)
        do {
            try srv.start()
            server = srv
        } catch {
            NSLog("loopback server failed: \(error)")
            return false
        }

        let win = UIWindow(frame: UIScreen.main.bounds)
        win.rootViewController = WebViewController(port: srv.port)
        win.makeKeyAndVisible()
        window = win
        return true
    }

    func applicationWillTerminate(_ application: UIApplication) {
        server?.stop()
    }
}
