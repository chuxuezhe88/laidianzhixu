package com.xiren.worklife

/**
 * 卡片上的文本格式化。
 *
 * 【v105】卡片只剩「今日」一张，金额/月份/时段格式化随记账、作息两张卡一起下线；
 * 这里只留两张卡共用的两件事：相对时间、片段拼接。
 */
internal object WidgetText {

    /**
     * 「多久以前」。协议第六节：`generatedAt` 超前于本机时钟时**不阻断**，
     * 只把间隔钳到 0（否则会显示「-3 分钟前」，或按无符号算出天文数字）。
     */
    fun elapsed(generatedAt: Long, now: Long): String {
        val delta = now - generatedAt
        val safe = if (delta > 0L) delta else 0L
        return when {
            safe < 60_000L -> "刚刚"
            safe < 3_600_000L -> "${safe / 60_000L} 分钟前"
            safe < 86_400_000L -> "${safe / 3_600_000L} 小时前"
            else -> "${safe / 86_400_000L} 天前"
        }
    }

    /** 把若干片段用 " · " 拼起来，自动跳过空片段 */
    fun join(vararg parts: String): String =
        parts.filter { it.isNotEmpty() }.joinToString(" · ")
}
