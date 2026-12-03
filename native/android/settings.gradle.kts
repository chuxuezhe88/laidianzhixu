// Gradle 8.7 + AGP 8.5.2 + Kotlin 1.9.24（见 README-android.md「构建步骤」）
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "WorkLifeAndroid"
include(":app")
