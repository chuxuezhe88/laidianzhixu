package com.xiren.worklife

import android.content.Context
import android.util.Log
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * v136.3：从 app-private 完整数据影子重算“今日”并写回小组件快照。
 *
 * 这里不触碰 WebView、不启动 Activity、不发起网络请求。页面真实保存仍通过
 * WidgetBridge.publish 覆盖快照；本类只负责“没有打开 App 时，日期变了也能重算”。
 */
internal object WidgetRefresh {

    private const val TAG = "WB.Widget"
    private const val SHADOW_PREFS = "wb_data_shadow"
    private const val KEY_DATA = "data"
    private const val KEY_SAVED_AT = "savedAt"
    private const val KEY_SHADOW_OK = "shadow_ok"

    private val executor = Executors.newSingleThreadExecutor { r ->
        Thread(r, "wb-widget-refresh").apply { isDaemon = true }
    }

    /** 异步入口；调用方可传 done 在广播 goAsync() 结束后收尾。 */
    fun request(context: Context, reason: String, done: (() -> Unit)? = null) {
        val app = context.applicationContext
        executor.execute {
            try {
                projectNow(app, reason)
            } catch (t: Throwable) {
                Log.w(TAG, "project failed reason=$reason", t)
            } finally {
                done?.invoke()
            }
        }
    }

    /**
     * 同步投影。成功返回 true；无论失败原因是什么都不覆盖旧快照。
     * 与 WidgetBridge.publish 共用 WidgetSnapshotLock，避免两端同时改 wb_widget。
     */
    fun projectNow(context: Context, reason: String = "manual"): Boolean {
        val app = context.applicationContext
        synchronized(WidgetSnapshotLock.lock) {
            val shadowPrefs = app.getSharedPreferences(SHADOW_PREFS, Context.MODE_PRIVATE)
            val raw = shadowPrefs.getString(KEY_DATA, null)
            if (raw.isNullOrBlank()) {
                Log.w(TAG, "skip reason=$reason shadow missing")
                return false
            }
            // v136.3 之前没有 shadow_ok：有影子就按旧行为信任，升级后下一次保存写真实标记。
            if (!shadowPrefs.getBoolean(KEY_SHADOW_OK, true)) {
                Log.w(TAG, "skip reason=$reason shadow not ok")
                return false
            }
            val data = try {
                JSONObject(raw)
            } catch (t: Throwable) {
                Log.w(TAG, "skip reason=$reason shadow parse failed", t)
                return false
            }
            val today = DayMath.today()
            val now = System.currentTimeMillis()
            val projected = try {
                WidgetProjector.build(data, today, now)
            } catch (t: Throwable) {
                Log.w(TAG, "skip reason=$reason projector failed", t)
                return false
            }
            if (SnapshotCodec.decode(projected) !is ParseResult.Accepted) {
                Log.w(TAG, "skip reason=$reason codec rejected")
                return false
            }
            SnapshotStore(app).saveAccepted(projected)
            WidgetUpdater.refreshAll(app)
            Log.i(
                TAG,
                "project reason=$reason date=$today shadowAt=" + shadowPrefs.getLong(KEY_SAVED_AT, 0L)
            )
            return true
        }
    }
}
