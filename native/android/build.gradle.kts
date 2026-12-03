// 根 build 脚本：只声明插件版本，不 apply。模块内 app/build.gradle.kts 再 apply。
plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
}
