// Cogita Wallet for Windows and Mac: the same wallet as https://cogitachain.com/wallet, in a native
// window. The wallet files are bundled into the app and served from the app's own origin
// (tauri://localhost on Mac, https://tauri.localhost on Windows), so the encrypted wallet is kept in
// the app's own storage, separate from any browser.
//
// The page gets no access to the computer: no commands or plugins are exposed to it (there is no
// capabilities file). Links to other sites open in the default browser, never inside the app.

// No console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

/// True for the app's own pages; everything else is another site.
fn is_app_page(url: &Url) -> bool {
    match url.scheme() {
        "tauri" => url.host_str() == Some("localhost"),
        "http" | "https" => url.host_str() == Some("tauri.localhost"),
        _ => false,
    }
}

/// Links the app may hand to the default browser or mail app.
fn opens_outside(url: &Url) -> bool {
    matches!(url.scheme(), "https" | "mailto")
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let handle = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("wallet.html".into()))
                .title("Cogita Wallet")
                .inner_size(480.0, 840.0)
                .min_inner_size(360.0, 560.0)
                .use_https_scheme(true)
                .on_navigation(move |url| {
                    if is_app_page(url) {
                        return true;
                    }
                    if opens_outside(url) {
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    false
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Cogita Wallet could not start");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn u(s: &str) -> Url {
        Url::parse(s).unwrap()
    }

    #[test]
    fn app_pages_stay_in_the_app() {
        assert!(is_app_page(&u("tauri://localhost/wallet.html")));
        assert!(is_app_page(&u("https://tauri.localhost/wallet.html?v=1")));
        assert!(is_app_page(&u("http://tauri.localhost/wallet.html")));
    }

    #[test]
    fn other_sites_leave_the_app() {
        assert!(!is_app_page(&u("https://cogitachain.com/")));
        assert!(!is_app_page(&u("https://tauri.localhost.example.com/")));
        assert!(!is_app_page(&u("tauri://evil/wallet.html")));
        assert!(!is_app_page(&u("file:///etc/passwd")));
        assert!(opens_outside(&u("https://cogitachain.com/")));
        assert!(opens_outside(&u("mailto:info@cogitachain.com")));
        assert!(!opens_outside(&u("http://example.com/")));
        assert!(!opens_outside(&u("file:///C:/Windows/System32/calc.exe")));
        assert!(!opens_outside(&u("javascript:alert(1)")));
    }
}
