package com.xiren.worklife

import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.Locale

/**
 * 纯日期运算。协议（docs/ARCH-Widget-Bridge.md 第五节）要求「禁用本地时区与夏令时」。
 *
 * 实现选择：[LocalDate] 本身不带时区，[ChronoUnit.DAYS.between] 只做日历天相减，
 * 与协议建议的 `(Date.UTC(y,m-1,d) - Date.UTC(y,m-1,d)) / 86400000` 数学等价：
 * 二者都是「把 Y/M/D 投影到一条连续日序号轴上再相减」，跨夏令时切换日也不会出现 0.958 天。
 * 之所以不用 Date/Calendar：那需要显式构造 UTC 时区对象，多一步就可能被误写成默认时区。
 * minSdk 26 已包含 java.time，无需 desugaring。
 *
 * 注意：**本类不提供任何「加一年」之类的推算**。协议三条禁令之一就是原生不得做日期推算
 * （2/29 在平年会溢出成 3/1），折算规则只存在于页面侧 cdTargetOf。
 */
internal object DayMath {

    /** YYYY-MM-DD，逐字匹配，避免 "2026-9-1" 这类不以 0 补齐的输入混进来 */
    private val YMD = Regex("^\\d{4}-\\d{2}-\\d{2}$")

    /** 本机今天（设备本地时区的日历日期）—— 协议里的「本机今天」就是它 */
    fun today(): LocalDate = LocalDate.now()

    /** 严格解析 YYYY-MM-DD；格式不对或日期不存在（如 2026-02-30）返回 null */
    fun parseYmd(text: String?): LocalDate? {
        if (text == null || !YMD.matches(text)) return null
        return try {
            LocalDate.parse(text)
        } catch (t: Throwable) {
            null
        }
    }

    /** to - from 的天数（to 在 from 之后为正）。纯日历天，不受时区/夏令时影响 */
    fun daysBetween(from: LocalDate, to: LocalDate): Long = ChronoUnit.DAYS.between(from, to)

    /** MM-DD，用于「截至 X」角标；用 Locale.US 避免某些地区把数字换成非 ASCII 数字 */
    fun mmdd(date: LocalDate): String =
        String.format(Locale.US, "%02d-%02d", date.monthValue, date.dayOfMonth)
}
