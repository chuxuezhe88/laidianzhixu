package com.xiren.worklife

/** 今日（4×2）。点击打开 App 的「仪表盘」页（pageId = home）。 */
class TodayWidgetProvider : BaseWidgetProvider() {
    override val kind: WidgetKind get() = WidgetKind.TODAY
}
