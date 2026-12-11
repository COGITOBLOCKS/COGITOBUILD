import SwiftUI

/// The Cogita wallet (the same web app as https://cogitachain.com/wallet) in a WKWebView.
@main
struct CogitaWalletApp: App {
    @State private var payLink: URL?

    var body: some Scene {
        WindowGroup {
            WalletWebView(payLink: $payLink)
                .ignoresSafeArea(.container, edges: .bottom)
                .background(Color(red: 11 / 255, green: 13 / 255, blue: 16 / 255))
                .preferredColorScheme(.dark)
                // https://cogitachain.com/pay?… (once Universal Links are set up) opens the Send form.
                .onOpenURL { url in payLink = url }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in payLink = activity.webpageURL }
        }
    }
}
