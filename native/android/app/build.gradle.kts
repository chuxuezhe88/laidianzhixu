import java.io.FileInputStream
import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// 签名材料不进仓库：native/android/signing.properties + 本地 keystore。
val signingPropsFile = rootProject.file("signing.properties")
val signingProps = Properties()
if (signingPropsFile.exists()) {
    FileInputStream(signingPropsFile).use { signingProps.load(it) }
}

android {
    namespace = "com.xiren.worklife"
    compileSdk = 34

    signingConfigs {
        if (signingPropsFile.exists()) {
            create("release") {
                storeFile = rootProject.file(signingProps.getProperty("storeFile"))
                storePassword = signingProps.getProperty("storePassword")
                keyAlias = signingProps.getProperty("keyAlias")
                keyPassword = signingProps.getProperty("keyPassword")
            }
        }
    }

    defaultConfig {
        applicationId = "com.xiren.worklife"
        minSdk = 26
        targetSdk = 34
        versionCode = 1360300
        versionName = "136.3.0"
    }

    buildFeatures {
        // MainActivity 里用 BuildConfig.DEBUG 决定是否开 WebView 远程调试。
        // AGP 8.x 默认不再生成 BuildConfig，必须显式打开（不确定的话打开也只会多一个类）。
        buildConfig = true
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            // 体积目标 ≤ 6 MB；不混淆以免 RemoteViews / 反射实例化的 Provider 出问题
            isMinifyEnabled = false
            isShrinkResources = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // 签名配置由本地 signing.properties 注入，仓库内不留 keystore（见 README-android.md）
            signingConfig = signingConfigs.findByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.webkit:webkit:1.11.0")
    // 不引 appcompat：MainActivity 用 framework Activity + framework Material 主题，
    // 少一个依赖就少一份 APK 体积与 Theme 冲突风险。
    // 不引 Gson/Moshi：快照用 Android 自带的 org.json 解析。
    // v136.3：投影器与 JS 共用黄金夹具的 JVM 单测。
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
