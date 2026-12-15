package com.xiren.worklife

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import org.json.JSONObject
import java.io.ByteArrayOutputStream

/**
 * WebView 外壳。
 *
 * 关键决策（PRD-Android A-F01 / A-F02）：
 * - 用 [WebViewAssetLoader] 把 `assets/` 映射到 `https://appassets.androidplatform.net/assets/`，
 *   **不用 file 协议**：它的 origin 是 null，secure context 相关能力（crypto / 剪贴板 /
 *   部分 storage API）会全部失效，云同步那类依赖 origin 的逻辑也无从判断来源。
 * - `javaScriptEnabled` / `domStorageEnabled` / `databaseEnabled` 必须全开。
 *   漏 `domStorageEnabled` 的表现是「数据存了但重开就丢」，而且**不报任何错**。
 * - `allowFileAccess = false`：走 asset loader 之后不再需要文件访问，关掉能少一条攻击面。
 *
 * 桥注入顺序是硬约束：`addJavascriptInterface` 必须在 `loadUrl` **之前**，
 * 否则页面 `boot()` 首帧那次 `widgetPublish('boot')` 会因为找不到宿主而静默丢掉。
 */
class MainActivity : Activity() {

    companion object {
        /** 深链 extra：`adb shell am start -n com.xiren.worklife/.MainActivity --es page library` */
        const val EXTRA_PAGE = "page"

        private const val TAG = "WB.MainActivity"

        /**
         * 本地资源域名使用 Android 官方 WebViewAssetLoader 的标准地址。
         *
         * 公开源码不绑定作者自己的云端域名；云同步配置为空时，应用按纯本地模式运行。
         * `/assets/` 由 WebViewAssetLoader 本地拦截，离线可用，不产生真实网络请求。
         */
        private const val ASSET_HOST = "appassets.androidplatform.net"
        private const val ASSET_PATH = "/assets/"
        private const val START_URL = "https://$ASSET_HOST/assets/index.html"
        private const val BRIDGE_NAME = "WBWidget"

        /** 深链白名单：页面所有 data-page 都是小写字母（home / library / action…） */
        private val PAGE_ID = Regex("^[a-z]{1,16}$")

        /** 页面渲染导航是同步的，但 boot() 之后可能还有一次重排，失败时补试两次 */
        private const val MAX_PAGE_RETRY = 2
        private const val RETRY_DELAY_MS = 400L
        private const val REQ_PICK_JSON = 7301
        private const val REQ_SAVE_JSON = 7302
        private const val REQ_NOTIFY = 7303
        /** 导入文件上限：避免 SAF 选中超大文件时先 OOM 再报错 */
        private const val MAX_JSON_BYTES = 32 * 1024 * 1024
        private const val NOTIFY_CHANNEL = "action_reminders"
        private const val NOTIFY_ID = 7304
        private val CALLBACK_ID = Regex("^[A-Za-z_$][A-Za-z0-9_$]{0,63}$")
    }

    private lateinit var webView: WebView
    private lateinit var assetLoader: WebViewAssetLoader

    /** 当前 SAF 请求的回调名与待写入内容；同时只允许一个文件操作。 */
    private var pendingFileCallback: String? = null
    private var pendingJsonText: String? = null

    /** 待跳转的 page（来自启动 Intent 或 onNewIntent），页面没就绪前先存着 */
    private var pendingPage: String? = null
    private var pageReady = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        // v136.3：即使用户安装后不再改时间，也要有下一次零点补底。
        try { WidgetRefreshScheduler.scheduleNext(this) } catch (_: Throwable) {
        }

        webView = findViewById(R.id.web_view)
        // 深色底，避免 WebView 首帧白闪（页面本身就是深色皮肤）
        webView.setBackgroundColor(0xFF191919.toInt())

        assetLoader = WebViewAssetLoader.Builder()
            // 必须显式设域名：默认是 appassets.androidplatform.net，与 START_URL 不一致会直接白屏
            .setDomain(ASSET_HOST)
            .addPathHandler(ASSET_PATH, WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        pendingPage = sanitizePage(intent?.getStringExtra(EXTRA_PAGE))

        configureSettings()

        // 顺序不能换：先注入桥，再挂 client，最后才 loadUrl
        webView.addJavascriptInterface(WidgetBridge(this, this), BRIDGE_NAME)
        webView.addJavascriptInterface(NotifyBridge(), "WBNotify")
        webView.webViewClient = createClient()
        if (BuildConfig.DEBUG) {
            // 把页面 console 的输出转到 Logcat。白屏时不必连 chrome://inspect 就知道原因：
            //   adb logcat -s WB.Web
            // release 包不挂，避免留一个可读日志的入口。
            webView.webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(msg: ConsoleMessage): Boolean {
                    Log.d("WB.Web", msg.message() + " @" + msg.lineNumber() + ":" + msg.sourceId())
                    return true
                }
            }
        }
        webView.loadUrl(START_URL)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val page = sanitizePage(intent.getStringExtra(EXTRA_PAGE)) ?: return
        pendingPage = page
        // 页面已经在，就直接点导航；没在就等 onPageFinished
        if (pageReady) applyPendingPage(attempt = 0)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureSettings() {
        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.allowFileAccessFromFileURLs = false
        settings.allowUniversalAccessFromFileURLs = false
        settings.mediaPlaybackRequiresUserGesture = true
        // 调试包才开远程调试（chrome://inspect）；release 包关掉，免得留一个可读 WebView 的入口
        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true)
        }
    }

    private fun createClient(): WebViewClientCompat = object : WebViewClientCompat() {

        override fun shouldInterceptRequest(
            view: WebView,
            request: WebResourceRequest
        ): WebResourceResponse? {
            return try {
                val resp = assetLoader.shouldInterceptRequest(request.url) ?: return null
                // 【2026-11-11 真机踩的坑】页面是从 https 的 URL 加载的，WebView 会把这个
                // 「看起来来自网络」的响应**缓存**起来。于是重装 APK 之后，跑的还是上一版页面，
                // 改了什么都不会生效 —— 现场表现是「代码明明改了，App 里没变化」，
                // 只有清应用数据（或清 WebView 缓存）才恢复，极难联想到缓存。
                // 资源本来就随包发布、体积只有一个 HTML，缓存没有任何收益，直接禁掉。
                val headers = resp.responseHeaders?.toMutableMap()
                    ?: mutableMapOf<String, String>()
                headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
                headers["Pragma"] = "no-cache"
                resp.responseHeaders = headers
                resp
            } catch (t: Throwable) {
                Log.w(TAG, "asset 拦截失败：${request.url}", t)
                null
            }
        }

        override fun shouldOverrideUrlLoading(
            view: WebView,
            request: WebResourceRequest
        ): Boolean {
            val url = request.url
            if (url.host == ASSET_HOST) return false // 自己人，交给 asset loader
            return openExternally(url)
        }

        override fun onPageFinished(view: WebView, url: String?) {
            super.onPageFinished(view, url)
            if (url == null || !url.startsWith("https://$ASSET_HOST")) return
            pageReady = true
            applyPendingPage(attempt = 0)
        }
    }

    /**
     * 外链交给系统浏览器。返回 true = 已接管（WebView 不再尝试自己加载）。
     * 非 http(s) 的 scheme（intent: / file: 等）一律拒绝，不做任何转发。
     */
    private fun openExternally(uri: Uri): Boolean {
        val scheme = uri.scheme
        if (scheme != "http" && scheme != "https") return true
        return try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
            true
        } catch (t: Throwable) {
            Log.w(TAG, "外链打不开：$uri", t)
            true
        }
    }

    /**
     * SAF 选择 JSON。回调名由页面传入，只允许简单标识符，避免拼 JS 时被注入。
     * 用户取消也会回调 false，保证页面不会一直停在「等待选择」。
     */
    fun pickJsonFile(callback: String?) {
        val cb = sanitizeCallback(callback) ?: return
        pendingFileCallback = cb
        pendingJsonText = null
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "application/json"
            putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "text/plain", "*/*"))
        }
        try {
            startActivityForResult(intent, REQ_PICK_JSON)
        } catch (t: Throwable) {
            Log.w(TAG, "无法打开文件选择器", t)
            clearPendingFile()
            notifyFileCallback(cb, false, null, "picker")
        }
    }

    /** SAF 保存 JSON。先记下内容，用户选好目标后再写，取消则不发成功。 */
    fun saveJsonFile(name: String?, content: String?, callback: String?) {
        val cb = sanitizeCallback(callback) ?: return
        if (content == null) {
            notifyFileCallback(cb, false, null, "empty_content")
            return
        }
        pendingFileCallback = cb
        pendingJsonText = content
        val safeName = (name ?: "来点秩序-数据.json").replace(Regex("[\\\\/:*?\"<>|]"), "_")
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "application/json"
            putExtra(Intent.EXTRA_TITLE, safeName)
        }
        try {
            startActivityForResult(intent, REQ_SAVE_JSON)
        } catch (t: Throwable) {
            Log.w(TAG, "无法打开保存选择器", t)
            clearPendingFile()
            notifyFileCallback(cb, false, null, "picker")
        }
    }

    private fun sanitizeCallback(raw: String?): String? {
        val value = raw?.trim() ?: return null
        return if (CALLBACK_ID.matches(value)) value else null
    }

    private fun clearPendingFile() {
        pendingFileCallback = null
        pendingJsonText = null
    }

    fun notifyFileCallback(callback: String?, ok: Boolean, text: String?, reason: String? = null) {
        if (!::webView.isInitialized) return
        val name = sanitizeCallback(callback) ?: return
        val payload = if (text == null) "null" else JSONObject.quote(text)
        val reasonJson = if (reason == null) "null" else JSONObject.quote(reason)
        val js = "(function(){try{var f=window[" + JSONObject.quote(name) +
            "];if(typeof f==='function')f(" + ok + "," + payload + "," + reasonJson + ");}catch(e){}})();"
        webView.evaluateJavascript(js, null)
    }

    @Deprecated("SAF 仍走 framework Activity 的 onActivityResult")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != REQ_PICK_JSON && requestCode != REQ_SAVE_JSON) {
            super.onActivityResult(requestCode, resultCode, data)
            return
        }
        val cb = pendingFileCallback
        val uri = data?.data
        if (resultCode != RESULT_OK || uri == null) {
            clearPendingFile()
            notifyFileCallback(cb, false, null, "canceled")
            return
        }
        try {
            if (requestCode == REQ_PICK_JSON) {
                val read = readJsonText(uri)
                clearPendingFile()
                notifyFileCallback(cb, read.second == null, read.first, read.second)
            } else {
                val text = pendingJsonText
                if (text == null) {
                    clearPendingFile()
                    notifyFileCallback(cb, false, null, "empty_content")
                    return
                }
                contentResolver.openOutputStream(uri, "wt")?.use { out ->
                    out.bufferedWriter(Charsets.UTF_8).use { it.write(text) }
                } ?: throw IllegalStateException("无法打开目标文件")
                clearPendingFile()
                notifyFileCallback(cb, true, null)
            }
        } catch (t: Throwable) {
            Log.w(TAG, "SAF 读写失败", t)
            clearPendingFile()
            notifyFileCallback(cb, false, null, if (requestCode == REQ_PICK_JSON) "read" else "write")
        }
    }

    /** 读文件并限制体积；返回 (正文, 失败原因)，原因为 null 表示成功。 */
    private fun readJsonText(uri: Uri): Pair<String?, String?> {
        val input = contentResolver.openInputStream(uri) ?: return null to "read"
        return try {
            input.use { ins ->
                val out = ByteArrayOutputStream()
                val buf = ByteArray(8192)
                var total = 0
                while (true) {
                    val n = ins.read(buf)
                    if (n < 0) break
                    total += n
                    if (total > MAX_JSON_BYTES) return null to "too_large"
                    out.write(buf, 0, n)
                }
                val text = String(out.toByteArray(), Charsets.UTF_8)
                if (text.isBlank()) "" to "empty" else text to null
            }
        } catch (t: Throwable) {
            Log.w(TAG, "SAF 读取失败", t)
            null to "read"
        }
    }

    /**
     * 深链：页面没有对外暴露全局跳转函数，只能点左侧导航 ——
     * `document.querySelector('.nav-link[data-page="<id>"]').click()`。
     *
     * 防注入靠两道：
     * ① [PAGE_ID] 白名单，只允许 `[a-z]{1,16}`，`:root` / `"]}...` 这类 payload 根本进不来；
     * ② 拼进 JS 时再用 [JSONObject.quote] 转义一次，即使将来放宽白名单也不会漏引号。
     */
    private fun applyPendingPage(attempt: Int) {
        val page = pendingPage ?: return
        if (!PAGE_ID.matches(page)) {
            Log.w(TAG, "非法 page extra，已忽略：$page")
            pendingPage = null
            return
        }

        val selector = ".nav-link[data-page=" + JSONObject.quote(page) + "]"
        val js = "(function(){try{var el=document.querySelector(" + JSONObject.quote(selector) +
            ");if(!el){return 0;}el.click();return 1;}catch(e){return 0;}})();"

        webView.evaluateJavascript(js) { result ->
            if (result == "1") {
                pendingPage = null
            } else if (attempt < MAX_PAGE_RETRY) {
                webView.postDelayed({ applyPendingPage(attempt + 1) }, RETRY_DELAY_MS)
            } else {
                Log.w(TAG, "深链失败：页面里找不到 $selector")
                pendingPage = null
            }
        }
    }

    /** 只认小写字母的 page id；其余一律当作没有深链，避免把脏字符串带进 JS */
    private fun sanitizePage(raw: String?): String? {
        val value = raw?.trim() ?: return null
        return if (PAGE_ID.matches(value)) value else null
    }

    /**
     * 返回键：先问页面（筛选抽屉 → 弹窗 → 详情 → 侧栏），页面说没处理才退出。
     * 页面侧监听 wb-back 并设置 __wbBackHandled；单页应用不使用 WebView 历史。
     */
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (!::webView.isInitialized) {
            super.onBackPressed()
            return
        }
        val js = "(function(){try{window.__wbBackHandled=false;window.dispatchEvent(new Event('wb-back'));" +
            "return window.__wbBackHandled?'1':'0';}catch(e){return '0';}})();"
        webView.evaluateJavascript(js) { result ->
            val handled = result == "1" || result == "\"1\""
            if (!handled) {
                runOnUiThread { finish() }
            }
        }
    }

    /**
     * v134 行动提醒桥：只做两件事 —— 请求通知权限、发一条本地通知。
     * v136：前台通知 + 后台闹钟调度桥；后台由 ReminderAlarm/ReminderReceiver 负责。
     */
    private inner class NotifyBridge {
        @JavascriptInterface
        fun request() {
            runOnUiThread {
                ensureNotifyChannel()
                if (Build.VERSION.SDK_INT >= 33 &&
                    checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIFY)
                }
            }
        }

        @JavascriptInterface
        fun notify(title: String, body: String): Boolean {
            if (Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                return false
            }
            ensureNotifyChannel()
            val intent = Intent(this@MainActivity, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
            val pi = PendingIntent.getActivity(
                this@MainActivity, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val n = Notification.Builder(this@MainActivity, NOTIFY_CHANNEL)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(Notification.BigTextStyle().bigText(body))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .build()
            getSystemService(NotificationManager::class.java).notify(NOTIFY_ID, n)
            return true
        }

        @JavascriptInterface
        fun setSchedule(payload: String, nextAt: Double) {
            ReminderAlarm.setSchedule(this@MainActivity, payload, nextAt.toLong())
        }

        @JavascriptInterface
        fun postNow(payload: String) {
            ReminderAlarm.postNow(this@MainActivity, payload)
        }

        @JavascriptInterface
        fun cancel() {
            ReminderAlarm.cancel(this@MainActivity)
        }

        @JavascriptInterface
        fun requestExact() {
            runOnUiThread { ReminderAlarm.requestExact(this@MainActivity) }
        }

        @JavascriptInterface
        fun status(): String {
            val notification = if (Build.VERSION.SDK_INT >= 33) {
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            } else true
            val exact = if (Build.VERSION.SDK_INT >= 31) {
                try {
                    (getSystemService(ALARM_SERVICE) as? android.app.AlarmManager)?.canScheduleExactAlarms() ?: false
                } catch (_: Throwable) {
                    false
                }
            } else true
            return JSONObject().put("notification", notification).put("exact", exact).toString()
        }

        private fun ensureNotifyChannel() {
            if (Build.VERSION.SDK_INT < 26) return
            val mgr = getSystemService(NotificationManager::class.java)
            if (mgr.getNotificationChannel(NOTIFY_CHANNEL) == null) {
                mgr.createNotificationChannel(
                    NotificationChannel(NOTIFY_CHANNEL, "行动提醒", NotificationManager.IMPORTANCE_DEFAULT)
                )
            }
        }
    }

    override fun onDestroy() {
        try {
            if (::webView.isInitialized) {
                webView.removeJavascriptInterface(BRIDGE_NAME)
                webView.removeJavascriptInterface("WBNotify")
                (webView.parent as? ViewGroup)?.removeView(webView)
                webView.loadUrl("about:blank")
                webView.destroy()
            }
        } catch (t: Throwable) {
            Log.w(TAG, "销毁 WebView 失败", t)
        }
        super.onDestroy()
    }
}
