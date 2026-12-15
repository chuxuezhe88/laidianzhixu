package com.xiren.worklife

import android.content.Context
import android.util.Log
import android.webkit.JavascriptInterface

/**
 * 页面 → 原生的单向桥。契约见 docs/ARCH-Widget-Bridge.md 第二节：
 *
 * ```
 * 对象名：WBWidget
 * 方法：  publish(json: String) -> void
 * 语义：  收下整包快照，落盘并触发卡片刷新；不得向 JS 抛异常
 * ```
 *
 * 三条实现纪律：
 * 1. **吞掉所有异常**。`@JavascriptInterface` 里抛出的 Java 异常会变成 JS 异常，
 *    而页面侧的 `widgetPublish()` 是在 `doSave()` 之后同步调用的 —— 一旦抛出，
 *    保存链路会被一次「卡片刷新失败」拖红。所以最外层必须有 `catch (Throwable)`。
 * 2. **同步返回**。不 await、不回调 JS、不进任何 Promise 链：
 *    宿主一卡，页面顶栏就会永远停在「保存中」。
 * 3. **进不来坏包就整包丢**。校验在 [SnapshotCodec] 里做，这里只决定「存」还是「不存」。
 *    不存 = 保留上一次成功的快照（协议第六节）。
 */
class WidgetBridge(private val activity: MainActivity, context: Context) {

    private val appContext: Context = context.applicationContext
    private val dataPrefs = appContext.getSharedPreferences(DATA_PREFS, Context.MODE_PRIVATE)

    /** 页面主动选择 JSON：原生 SAF，结果通过 window[callback](ok,text) 回传。 */
    @JavascriptInterface
    fun pickJson(callback: String?) {
        try {
            activity.pickJsonFile(callback)
        } catch (t: Throwable) {
            Log.w(TAG, "pickJson 失败", t)
            activity.notifyFileCallback(callback, false, null, "picker")
        }
    }

    /** 页面主动保存 JSON：原生 SAF，结果通过 window[callback](ok,null) 回传。 */
    @JavascriptInterface
    fun saveJson(name: String?, content: String?, callback: String?) {
        try {
            activity.saveJsonFile(name, content, callback)
        } catch (t: Throwable) {
            Log.w(TAG, "saveJson 失败", t)
            activity.notifyFileCallback(callback, false, null, "picker")
        }
    }

    /** 私有影子：整份 data JSON，app-private，不写公共存储。 */
    @JavascriptInterface
    fun saveData(json: String?): Boolean {
        if (json.isNullOrBlank()) {
            dataPrefs.edit().putBoolean(KEY_SHADOW_OK, false).commit()
            return false
        }
        return try {
            org.json.JSONObject(json) // 只接受合法 JSON，防止半截写入覆盖上一份
            val ok = dataPrefs.edit()
                .putString(KEY_DATA, json)
                .putLong(KEY_DATA_AT, System.currentTimeMillis())
                .putBoolean(KEY_SHADOW_OK, true)
                .commit()
            if (!ok) dataPrefs.edit().putBoolean(KEY_SHADOW_OK, false).commit()
            ok
        } catch (t: Throwable) {
            dataPrefs.edit().putBoolean(KEY_SHADOW_OK, false).commit()
            Log.w(TAG, "saveData 拒绝写入", t)
            false
        }
    }

    @JavascriptInterface
    fun readData(): String? = try {
        dataPrefs.getString(KEY_DATA, null)
    } catch (t: Throwable) {
        Log.w(TAG, "readData 失败", t)
        null
    }


    @JavascriptInterface
    fun publish(json: String?) {
        try {
            synchronized(WidgetSnapshotLock.lock) {
                when (val result = SnapshotCodec.decode(json)) {
                    is ParseResult.Accepted -> {
                        val raw = json
                        if (raw == null) {
                            // decode 已经拒掉了 null，走不到这里；留着是为了让「存什么」这件事显式
                            Log.w(TAG, "Accepted 但 json 为空，不落盘")
                        } else {
                            SnapshotStore(appContext).saveAccepted(raw)
                            WidgetUpdater.refreshAll(appContext)
                        }
                    }
                    is ParseResult.Rejected -> {
                        // 只记日志、不抛出：页面无从处理这个错误，报错只会变成噪音
                        Log.w(TAG, "丢弃快照：${result.reason}")
                    }
                }
            }
        } catch (t: Throwable) {
            Log.w(TAG, "publish 内部异常（已吞掉，绝不回抛给 JS）", t)
        }
    }

    private companion object {
        const val TAG = "WB.Bridge"
        const val DATA_PREFS = "wb_data_shadow"
        const val KEY_DATA = "data"
        const val KEY_DATA_AT = "savedAt"
        const val KEY_SHADOW_OK = "shadow_ok"
    }
}
