package com.xiren.worklife

import android.util.Log
import org.json.JSONObject
import org.json.JSONTokener

/** 本机支持的协议版本。页面 `v` 大于它 → 整包忽略，保留上一次成功的快照。 */
internal const val SUPPORTED_PROTOCOL_VERSION = 1

/** 协议设定的体积阈值（第七节）：软上限只告警，硬上限可拒收 */
internal const val SNAPSHOT_SOFT_LIMIT_BYTES = 2 * 1024
internal const val SNAPSHOT_HARD_LIMIT_BYTES = 8 * 1024

/**
 * 信封。字段与 docs/ARCH-Widget-Bridge.md 第三节一一对应。
 *
 * 【v105】只剩 today 一张卡：billing / routine / countdown 三个字段随对应模块删除
 * （v94 记账、v97 作息、v100 倒数纪念日）。旧快照里多出来的键由 [SnapshotCodec] 忽略，
 * 不会让整包被拒 —— 协议第六节的「向前兼容」仍然成立。
 */
internal data class Envelope(
    val v: Int,
    val generatedAt: Long,
    val date: String,
    val time: String,
    val today: TodayStat?
)

/** 今日（4.2） */
internal data class TodayStat(
    val actions: Int,
    val habitsDone: Int,
    val habitsTotal: Int,
    val tasksDone: Int,
    val tasksTotal: Int,
    val due3: Int
)

/** 解析结果：要么整包接受，要么整包拒绝（协议第六节：拒绝时保留上一次快照） */
internal sealed class ParseResult {
    data class Accepted(val envelope: Envelope) : ParseResult()
    data class Rejected(val reason: String) : ParseResult()
}

/**
 * 快照解码 + 校验。用 Android 自带的 org.json，不引 Gson/Moshi（PRD 体积目标 ≤ 6 MB）。
 *
 * 策略（逐条对齐协议第六节）：
 * 1. `v` 缺失 / 不是整数 → 拒收；`v` > 本机支持 → 拒收；`v` < 1 → 按 1 处理。
 * 2. 信封必填（generatedAt / date / time）缺失或格式不对 → **整包拒收**。
 * 3. 单卡为 null / 缺字段 → 该卡为 null（页面侧单卡算炸时就是这么发的：`widgetCard()` 兜底成 null，
 *    其余卡照发）。若单卡存在但结构坏了（不是对象、必填字段缺失）→ 整包拒收，
 *    因为那说明页面侧契约本身被破坏了，宁可保留上一包好数据。
 * 4. 体积超过硬上限 8 KB → 拒收；超过软上限 2 KB → 只告警。
 */
internal object SnapshotCodec {

    private const val TAG = "WB.Snapshot"

    /** 单卡结构坏掉时用异常打断，由 accept() 统一转成 Rejected */
    private class Malformed(message: String) : Exception(message)

    fun decode(raw: String?): ParseResult {
        if (raw == null || raw.isBlank()) return ParseResult.Rejected("空快照")

        val bytes = try {
            raw.toByteArray(Charsets.UTF_8).size
        } catch (t: Throwable) {
            return ParseResult.Rejected("快照编码异常：${t.javaClass.simpleName}")
        }
        if (bytes > SNAPSHOT_HARD_LIMIT_BYTES) {
            return ParseResult.Rejected("体积 ${bytes}B 超过硬上限 ${SNAPSHOT_HARD_LIMIT_BYTES}B")
        }
        if (bytes > SNAPSHOT_SOFT_LIMIT_BYTES) {
            Log.w(TAG, "快照 ${bytes}B 已超软上限 ${SNAPSHOT_SOFT_LIMIT_BYTES}B（仍接收，但应查页面侧是否多发了字段）")
        }

        val parsed = try {
            JSONTokener(raw).nextValue()
        } catch (t: Throwable) {
            return ParseResult.Rejected("JSON 解析失败：${t.javaClass.simpleName}")
        }
        if (parsed !is JSONObject) return ParseResult.Rejected("根节点不是 JSON 对象")

        return try {
            accept(parsed)
        } catch (m: Malformed) {
            ParseResult.Rejected(m.message ?: "字段不合法")
        } catch (t: Throwable) {
            ParseResult.Rejected("解析异常：${t.javaClass.simpleName}: ${t.message}")
        }
    }

    private fun accept(o: JSONObject): ParseResult {
        val version = readVersion(o) ?: return ParseResult.Rejected("v 缺失或不是整数")
        if (version > SUPPORTED_PROTOCOL_VERSION) {
            return ParseResult.Rejected("v=$version 高于本机支持的 $SUPPORTED_PROTOCOL_VERSION，整包忽略")
        }

        val generatedAt = optNumber(o, "generatedAt")?.toLong()
            ?: return ParseResult.Rejected("generatedAt 缺失或不是数字")
        val date = optText(o, "date") ?: return ParseResult.Rejected("date 缺失")
        if (DayMath.parseYmd(date) == null) {
            return ParseResult.Rejected("date 不是合法 YYYY-MM-DD：$date")
        }
        val time = optText(o, "time") ?: return ParseResult.Rejected("time 缺失")

        val today = readCard(o, "today") { readToday(it) }

        return ParseResult.Accepted(
            Envelope(
                v = if (version < 1) 1 else version,
                generatedAt = generatedAt,
                date = date,
                time = time,
                today = today
            )
        )
    }

    // ---------------------------------------------------------------- 单卡

    private fun <T> readCard(o: JSONObject, key: String, reader: (JSONObject) -> T): T? {
        if (!o.has(key) || o.isNull(key)) return null
        val card = o.optJSONObject(key) ?: throw Malformed("$key 不是对象")
        return reader(card)
    }

    private fun readToday(o: JSONObject): TodayStat = TodayStat(
        actions = requiredNumber(o, "actions").toInt(),
        habitsDone = requiredNumber(o, "habitsDone").toInt(),
        habitsTotal = requiredNumber(o, "habitsTotal").toInt(),
        tasksDone = requiredNumber(o, "tasksDone").toInt(),
        tasksTotal = requiredNumber(o, "tasksTotal").toInt(),
        due3 = requiredNumber(o, "due3").toInt()
    )

    // ---------------------------------------------------------------- 取值原语

    /** v 必须是整数：1.5 / "1" / true 一律视为不合法 */
    private fun readVersion(o: JSONObject): Int? {
        if (!o.has("v") || o.isNull("v")) return null
        val number = o.opt("v") as? Number ?: return null
        val value = number.toDouble()
        if (!value.isFinite() || value != Math.floor(value)) return null
        if (value > Int.MAX_VALUE.toDouble()) return Int.MAX_VALUE
        if (value < Int.MIN_VALUE.toDouble()) return Int.MIN_VALUE
        return number.toInt()
    }

    private fun optNumber(o: JSONObject, key: String): Number? {
        if (!o.has(key) || o.isNull(key)) return null
        return o.opt(key) as? Number
    }

    /** 必填字符串：缺失 / null / 空串 / 非字符串都算缺失 */
    private fun optText(o: JSONObject, key: String): String? {
        if (!o.has(key) || o.isNull(key)) return null
        val value = o.optString(key, "")
        return value.ifBlank { null }
    }

    private fun requiredNumber(o: JSONObject, key: String): Number =
        optNumber(o, key) ?: throw Malformed("缺少数字字段 $key")
}
