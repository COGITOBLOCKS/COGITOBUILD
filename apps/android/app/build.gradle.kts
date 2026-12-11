plugins {
    id("com.android.application")
}

android {
    namespace = "com.cogitachain.wallet"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.cogitachain.wallet"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.6.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Sign release builds with your own upload key (see apps/android/README.md).
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

// The wallet web files must be built first.
val checkWallet by tasks.registering {
    doLast {
        if (!file("src/main/assets/www/wallet.html").exists()) {
            throw GradleException("Run `npm ci && npm run build:apps` in the repository root first.")
        }
    }
}
tasks.named("preBuild") { dependsOn(checkWallet) }
