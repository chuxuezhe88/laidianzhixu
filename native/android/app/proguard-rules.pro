# 当前 release 未开混淆（isMinifyEnabled = false），此文件只为将来开混淆时兜底。
# 一旦打开 minify，下面两条是必须的：系统按类名反射实例化 AppWidgetProvider，
# WebView 按方法名 + 注解找桥方法，两者都不能被改名。

-keep class com.xiren.worklife.** extends android.appwidget.AppWidgetProvider { *; }
-keepclassmembers class com.xiren.worklife.WidgetBridge {
    @android.webkit.JavascriptInterface <methods>;
}
