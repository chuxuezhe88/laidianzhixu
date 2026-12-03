package com.xiren.worklife

import android.content.Context
import java.time.LocalDate

/**
 * 【v105】小组件只剩「今日」一张卡。
 *
 * 记账 / 作息 / 倒数纪念日 三个模块分别于 v94 / v97 / v100 删除，它们的 Provider、布局、
 * 卡片渲染与快照字段在这版一并下线 —— 在此之前它们仍注册在系统里，用户能从桌面添加，
 * 但页面侧早就不发对应快照，加出来永远是一张空卡。
 *
 * layoutRes / pageId / requestCode 仍集中在这个枚举里，保证「布局、点击跳转页、PendingIntent 请求码」三者不写串。
 */
internal enum class WidgetKind(
    val layoutRes: Int,
    val pageId: String,
    val requestCode: Int,
    val fallbackTitle: String
) {
    TODAY(R.layout.widget_today, "home", 1002, "今日")
}

/** 一张卡渲染所需的五行文本，直接对应 tv_title / tv_l1 / tv_l2 / tv_l3 / tv_foot */
internal data class WidgetCard(
    val title: String,
    val line1: String,
    val line2: String = "",
    val line3: String = "",
    val foot: String = ""
)

/**
 * 快照 → 卡片内容的全部规则都在这里（不碰 RemoteViews，便于单测与代码走查）。
 *
 * 降级表（协议第六节）：
 *
 * | 情况 | 处置 |
 * |---|---|
 * | 没有快照 / 落盘解析失败 | 「暂无数据 · 打开 App 同步一次」 |
 * | 距 date > 7 天 | 「数据已过期 · 打开 App 刷新」 |
 * | date ≠ 本机今天 | 正常渲染，foot 带「截至 M-D」 |
 * | generatedAt 超前本机时钟 | 不阻断，「多久以前」钳到 0（见 [WidgetText.elapsed]） |
 */
internal object WidgetLogic {

    /** 距快照日期超过这个天数，卡片统一显示过期提示（协议第六节） */
    const val MAX_STALE_DAYS = 7L

    const val TEXT_EXPIRED = "数据已过期 · 打开 App 刷新"
    const val TEXT_EMPTY = "暂无数据 · 打开 App 同步一次"

    /**
     * 主入口。每次渲染都重新读快照、重新按 [today] 判定过期 —— 这正是
     * 「页面几天不开、卡片也不跟着变」这条协议精神能成立的原因。
     */
    fun card(context: Context, kind: WidgetKind, today: LocalDate): WidgetCard {
        val envelope = SnapshotStore(context).loadEnvelope() ?: return emptyCard(kind)

        // 落盘时已校验过 date，这里只是防御：真坏了就当过期处理，不要 cosplay 正常数据
        val pageDate = DayMath.parseYmd(envelope.date)
            ?: return WidgetCard(kind.fallbackTitle, TEXT_EXPIRED)

        val staleDays = DayMath.daysBetween(pageDate, today)
        if (staleDays > MAX_STALE_DAYS) {
            return WidgetCard(kind.fallbackTitle, TEXT_EXPIRED)
        }

        val asOf = if (staleDays != 0L) "截至 " + DayMath.mmdd(pageDate) else ""
        val relative = WidgetText.elapsed(envelope.generatedAt, System.currentTimeMillis())
        return todayCard(envelope, asOf, relative)
    }

    private fun emptyCard(kind: WidgetKind): WidgetCard =
        WidgetCard(title = kind.fallbackTitle, line1 = TEXT_EMPTY)

    // ------------------------------------------------------------------ 今日

    /** 4×2：只有两行信息位，四个数字压成两行 */
    private fun todayCard(envelope: Envelope, asOf: String, relative: String): WidgetCard {
        val today = envelope.today
            ?: return WidgetCard(WidgetKind.TODAY.fallbackTitle, TEXT_EMPTY)
        return WidgetCard(
            title = "今日",
            line1 = "行动 ${today.actions} 项 · 任务 ${today.tasksDone}/${today.tasksTotal}",
            line2 = "习惯 ${today.habitsDone}/${today.habitsTotal} · 3 天内 ${today.due3} 条",
            foot = WidgetText.join(asOf, relative)
        )
    }
}
