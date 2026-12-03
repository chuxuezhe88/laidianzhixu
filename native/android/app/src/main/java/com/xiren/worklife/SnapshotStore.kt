package com.xiren.worklife

import android.content.Context
import android.util.Log

/**
 * 快照落盘：`SharedPreferences("wb_widget")`，两个键 `snapshot`(String) / `savedAt`(Long)。
 *
 * 为什么不用 WebView 的 localStorage：原生读不到 WebView 的存储，硬要读就会造出
 * 「第二真相源」（协议第八节明确禁止）。所以原生只认自己这份落盘结果。
 *
 * 存的是**原始 JSON 字符串**，不是解析后的对象，也不是算好文案：
 * 卡片每次渲染都要按「本机今天」重新算过期与倒计时（协议第五节），
 * 存死文案会让跨零点的倒计时永远不动。
 */
internal class SnapshotStore(context: Context) {

    private val prefs = context.applicationContext
        .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    /**
     * 保存一包**已通过校验**的快照。
     *
     * 用 apply() 而不是 commit()：apply 立刻更新进程内内存、异步刷盘，
     * 桥方法因此能在毫秒级同步返回（协议要求「同步返回，不阻塞」）。
     * 紧随其后的卡片刷新读的是同一个进程的内存值，一定能读到刚写的这份；
     * 系统也保证在进程正常回收前把 apply 的在途写入刷完。
     */
    fun saveAccepted(raw: String) {
        prefs.edit()
            .putString(KEY_SNAPSHOT, raw)
            .putLong(KEY_SAVED_AT, System.currentTimeMillis())
            .apply()
    }

    fun rawSnapshot(): String? = prefs.getString(KEY_SNAPSHOT, null)

    /** 原生落盘时刻（本机时钟），仅用于排查，不参与展示 */
    fun savedAt(): Long = prefs.getLong(KEY_SAVED_AT, 0L)

    /**
     * 读回并解析。落盘时已校验过，这里再解析一次是因为：
     * ① 过期判定依赖「本机今天」，必须每次渲染现算；
     * ② 万一磁盘上的内容被外部改坏，也只会退化成「暂无数据」，不会崩。
     */
    fun loadEnvelope(): Envelope? {
        val raw = rawSnapshot() ?: return null
        return when (val result = SnapshotCodec.decode(raw)) {
            is ParseResult.Accepted -> result.envelope
            is ParseResult.Rejected -> {
                Log.w(TAG, "落盘快照不可用：${result.reason}")
                null
            }
        }
    }

    companion object {
        const val PREFS_NAME = "wb_widget"
        const val KEY_SNAPSHOT = "snapshot"
        const val KEY_SAVED_AT = "savedAt"
        private const val TAG = "WB.Store"
    }
}
