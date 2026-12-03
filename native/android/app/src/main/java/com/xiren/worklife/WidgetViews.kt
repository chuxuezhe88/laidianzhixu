package com.xiren.worklife

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import java.time.LocalDate

/**
 * 卡片内容 → RemoteViews。
 *
 * 只用 RemoteViews 支持的控件（LinearLayout / TextView），事件只用一个
 * `setOnClickPendingIntent`（整卡点击）：协议第九节第 1 条 —— 卡片是**只读**的，
 * 不能记一笔、不能打卡，点击只能「打开 App 并跳到对应页」。
 */
internal object WidgetViews {

    fun build(context: Context, kind: WidgetKind, today: LocalDate): RemoteViews {
        val card = WidgetLogic.card(context, kind, today)
        val views = RemoteViews(context.packageName, kind.layoutRes)
        setText(views, R.id.tv_title, card.title)
        setText(views, R.id.tv_l1, card.line1)
        setText(views, R.id.tv_l2, card.line2)
        setText(views, R.id.tv_l3, card.line3)
        setText(views, R.id.tv_foot, card.foot)
        views.setOnClickPendingIntent(R.id.widget_root, openApp(context, kind))
        return views
    }

    /**
     * 空串一律 GONE 而不是留一个空 TextView：
     * 4×2 只有两格高，一个多出来的空行就会把 foot 挤掉（LinearLayout 不会滚动，只会被裁）。
     */
    private fun setText(views: RemoteViews, viewId: Int, text: String) {
        if (text.isBlank()) {
            views.setViewVisibility(viewId, View.GONE)
        } else {
            views.setViewVisibility(viewId, View.VISIBLE)
            views.setTextViewText(viewId, text)
        }
    }

    /** 整卡点击 → MainActivity，并带 page extra（今日→home） */
    private fun openApp(context: Context, kind: WidgetKind): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            putExtra(MainActivity.EXTRA_PAGE, kind.pageId)
            // CLEAR_TOP + SINGLE_TOP：App 已在栈里就复用同一个 Activity 并走 onNewIntent，不叠新实例
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_SINGLE_TOP or
                Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        // 每张卡用不同 requestCode：否则多个 PendingIntent 会被系统当成同一个。
        // v105 只剩一张卡，requestCode 仍保留在枚举里（见 WidgetKind.TODAY）。FLAG_IMMUTABLE 是 targetSdk 31+ 的硬要求。
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        return PendingIntent.getActivity(context, kind.requestCode, intent, flags)
    }
}
