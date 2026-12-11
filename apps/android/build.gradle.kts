// The only build dependency is the Android Gradle Plugin. The app itself has no libraries:
// it is the Cogita wallet web app (assets/www, made by `npm run build:apps`) in a WebView.
plugins {
    id("com.android.application") version "8.7.3" apply false
}
