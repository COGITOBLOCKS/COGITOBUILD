import SwiftUI
import UIKit
import UniformTypeIdentifiers
import WebKit

/// Serves the bundled wallet files (the `www` folder) at cogita://wallet/ so the page has its own
/// origin and its own storage, separate from any website. Other links open in Safari.
final class BundleSchemeHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "cogita"
    static let home = URL(string: "cogita://wallet/wallet.html")!
    private let root = Bundle.main.resourceURL!.appendingPathComponent("www", isDirectory: true)

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == "wallet" else { return fail(task) }
        let name = url.path.split(separator: "/").last.map(String.init) ?? "wallet.html"
        // Only flat file names from the www folder: no "..", no subfolders.
        guard !name.isEmpty, !name.hasPrefix("."), !name.contains("/") else { return fail(task) }
        let file = root.appendingPathComponent(name)
        guard let data = try? Data(contentsOf: file) else { return fail(task) }
        let type = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        let headers = ["Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"]
        let res = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!
        task.didReceive(res)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    private func fail(_ task: WKURLSchemeTask) {
        task.didFailWithError(NSError(domain: NSURLErrorDomain, code: NSURLErrorFileDoesNotExist))
    }
}

struct WalletWebView: UIViewRepresentable {
    @Binding var payLink: URL?

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BundleSchemeHandler(), forURLScheme: BundleSchemeHandler.scheme)
        config.websiteDataStore = .default()
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        config.userContentController.add(context.coordinator, name: "cogitaCopy")
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        web.isOpaque = false
        web.backgroundColor = UIColor(red: 11 / 255, green: 13 / 255, blue: 16 / 255, alpha: 1)
        web.scrollView.backgroundColor = web.backgroundColor
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsLinkPreview = false
        web.load(URLRequest(url: BundleSchemeHandler.home))
        context.coordinator.web = web
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {
        guard let link = payLink else { return }
        DispatchQueue.main.async { payLink = nil }
        if let url = Coordinator.walletURL(forPayLink: link) { web.load(URLRequest(url: url)) }
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        weak var web: WKWebView?

        /// https://cogitachain.com/pay?to=…&amount=…&memo=… → the wallet's Send form, filled in.
        static func walletURL(forPayLink link: URL) -> URL? {
            guard link.host == "cogitachain.com", link.path.hasPrefix("/pay"),
                  let given = URLComponents(url: link, resolvingAgainstBaseURL: false) else { return nil }
            var c = URLComponents(url: BundleSchemeHandler.home, resolvingAgainstBaseURL: false)!
            c.queryItems = [URLQueryItem(name: "pay", value: "1")] + (given.queryItems ?? [])
                .filter { ["to", "amount", "memo"].contains($0.name) }
                .map { URLQueryItem(name: $0.name, value: String(($0.value ?? "").prefix(140))) }
            return c.url
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { return decisionHandler(.cancel) }
            if url.scheme == BundleSchemeHandler.scheme { return decisionHandler(.allow) }
            if ["https", "http", "mailto"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
            decisionHandler(.cancel)
        }

        // target="_blank" links.
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = action.request.url, ["https", "http"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
            return nil
        }

        // The page's confirm() and alert() dialogs.
        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
            alert.addAction(UIAlertAction(title: "OK", style: .destructive) { _ in completionHandler(true) })
            present(alert, or: { completionHandler(false) })
        }

        func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
            present(alert, or: completionHandler)
        }

        /// Copy buttons in the wallet (the web clipboard API is not available on a custom scheme).
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.name == "cogitaCopy", let text = message.body as? String, text.count < 4096 else { return }
            UIPasteboard.general.setItems([[UTType.plainText.identifier: text]], options: [.expirationDate: Date().addingTimeInterval(120)])
        }

        private func present(_ alert: UIAlertController, or fallback: @escaping () -> Void) {
            guard let root = web?.window?.rootViewController else { return fallback() }
            var top = root
            while let next = top.presentedViewController { top = next }
            top.present(alert, animated: true)
        }
    }
}
