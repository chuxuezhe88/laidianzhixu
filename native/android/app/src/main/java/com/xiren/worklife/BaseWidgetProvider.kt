package com.xiren.worklife

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.os.Bundle
import android.util.Log

/**
 * 小组件 Provider 的基类（v105 只剩「今日」一张卡）。子类只声明自己是哪张卡。
 *
 * `onUpdate` 与 `onAppWidgetOptionsChanged` 必须都重写：
 * - `onUpdate`：添加到桌面、重启手机、系统要求刷新时来；
 * - `onAppWidgetOptionsChanged`：用户拉伸卡片时来。少了它，改过尺寸的卡片会停在旧内容，
 *   直到下一次页面推送 —— 而页面可能几天都不开。
 *
 * `internal abstract val kind`：Provider 类本身必须是 public（系统反射实例化），
 * 但 [WidgetKind] 是模块内部类型，所以成员用 internal 收窄可见性。
 */
abstract class BaseWidgetProvider : AppWidgetProvider() {

    internal abstract val kind: WidgetKind

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        if (appWidgetIds.isEmpty()) return
        try {
            WidgetRefresh.projectNow(context.applicationContext, "provider:update")
            val views = WidgetViews.build(context.applicationContext, kind, DayMath.today())
            appWidgetManager.updateAppWidget(appWidgetIds, views)
        } catch (t: Throwable) {
            Log.w(TAG, "onUpdate ${kind.name} 失败", t)
        }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle?
    ) {
        try {
            WidgetRefresh.projectNow(context.applicationContext, "provider:options")
            val views = WidgetViews.build(context.applicationContext, kind, DayMath.today())
            appWidgetManager.updateAppWidget(appWidgetId, views)
        } catch (t: Throwable) {
            Log.w(TAG, "onAppWidgetOptionsChanged ${kind.name} 失败", t)
        }
    }

    private companion object {
        const val TAG = "WB.Provider"
    }
}
