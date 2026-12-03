package com.xiren.worklife

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.util.Log

/**
 * 刷新入口。桥收到新快照后调 [refreshAll]，Provider 自己也走同一条渲染路径（v105 只剩「今日」一张卡）。
 *
 * 为什么直接 `updateAppWidget` 而不用 `sendBroadcast(ACTION_APPWIDGET_UPDATE)`：
 * ① 少一次进程内广播投递，改动 → 桌面可见的延迟更短（真机验收要盯这一项）；
 * ② 广播带 `APPWIDGET_UPDATE` 在部分 ROM 上会被限流/延迟，表现为「数据改了但卡片过一会儿才变」。
 * 两条路的最终渲染代码是同一份（[WidgetViews.build]），不会出现行为漂移。
 */
internal object WidgetUpdater {

    private const val TAG = "WB.Updater"

    /**
     * 卡片的 Provider 类（v105 只剩「今日」）。放在这里而不是枚举里，避免 `WidgetKind` ↔ Provider 的类初始化回环。
     */
    private val targets: List<Pair<WidgetKind, Class<out AppWidgetProvider>>> = listOf(
        WidgetKind.TODAY to TodayWidgetProvider::class.java
    )

    fun refreshAll(context: Context) {
        val app = context.applicationContext
        val manager = try {
            AppWidgetManager.getInstance(app)
        } catch (t: Throwable) {
            Log.w(TAG, "取不到 AppWidgetManager", t)
            return
        } ?: return

        // 「本机今天」只取一次：一轮刷新里若跨过零点，不该出现两个日期
        val today = DayMath.today()
        for ((kind, providerClass) in targets) {
            try {
                val ids = manager.getAppWidgetIds(ComponentName(app, providerClass))
                if (ids == null || ids.isEmpty()) continue
                manager.updateAppWidget(ids, WidgetViews.build(app, kind, today))
            } catch (t: Throwable) {
                // 单卡失败不影响其余三张
                Log.w(TAG, "刷新 ${kind.name} 失败", t)
            }
        }
    }
}
