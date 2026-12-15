package com.xiren.worklife

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * v136.3：原生侧“当前日期”投影。
 *
 * 口径必须与页面 `widgetTodayStat()` 完全一致；黄金夹具 test/fixtures/widget-today/
 * 同时被 JS 和 Kotlin 测试使用，避免两端逐渐漂移。
 *
 * 不读 localStorage、不发网络请求、不改 data；只接收已经落盘的完整 data JSON。
 */
internal object WidgetProjector {

    private val TIME_FMT = DateTimeFormatter.ofPattern("HH:mm", Locale.US)

    fun build(data: JSONObject, today: LocalDate, nowMillis: Long): String {
        val snap = JSONObject()
        snap.put("v", 1)
        snap.put("generatedAt", nowMillis)
        snap.put("date", today.toString())
        snap.put("time", Instant.ofEpochMilli(nowMillis)
            .atZone(ZoneId.systemDefault())
            .toLocalTime()
            .format(TIME_FMT))
        val todayObj = JSONObject()
        val stat = todayStat(data, today)
        todayObj.put("actions", stat.actions)
        todayObj.put("habitsDone", stat.habitsDone)
        todayObj.put("habitsTotal", stat.habitsTotal)
        todayObj.put("tasksDone", stat.tasksDone)
        todayObj.put("tasksTotal", stat.tasksTotal)
        todayObj.put("due3", stat.due3)
        snap.put("today", todayObj)
        return snap.toString()
    }

    /** 与 JS widgetTodayStat(data, today) 同口径；只在原生内部和测试使用。 */
    fun todayStat(data: JSONObject, today: LocalDate): TodayStat {
        val todayText = today.toString()
        val dev = data.optJSONObject("dev")
        val actions = dev?.optJSONArray("actions")

        // 页面当前实现：actTodayFilter 只看 closed/paused，不额外套 liveRows。
        var actionsCount = 0
        if (actions != null) {
            for (i in 0 until actions.length()) {
                val a = actions.optJSONObject(i) ?: continue
                if (!isClosed(a) && !isPaused(a)) actionsCount++
            }
        }

        val habit = data.optJSONObject("habit")
        val defs = liveRows(habit?.optJSONArray("defs"))
        val logs = habit?.optJSONArray("logs")
        var habitsDone = 0
        for (def in defs) {
            val id = def.optString("id")
            var done = false
            if (logs != null) {
                for (j in 0 until logs.length()) {
                    val log = logs.optJSONObject(j) ?: continue
                    if (!isGone(log) && log.optString("habitId") == id && log.optString("date") == todayText) {
                        done = true
                        break
                    }
                }
            }
            if (done) habitsDone++
        }

        val taskList = dev?.optJSONArray("tasks")
        val dueTasks = liveRows(taskList).filter { t ->
            val due = t.optString("due")
            due.isNotEmpty() && due <= todayText
        }
        val tasksDone = dueTasks.count { it.optString("status") == "已完成" }

        val limit = today.plusDays(3).toString()
        var due3 = 0
        if (taskList != null) {
            for (i in 0 until taskList.length()) {
                val x = taskList.optJSONObject(i) ?: continue
                val due = x.optString("due")
                if (!isGone(x) && x.optString("status") != "已完成" && due.isNotEmpty() && due <= limit) due3++
            }
        }
        val releases = dev?.optJSONArray("releases")
        if (releases != null) {
            for (i in 0 until releases.length()) {
                val x = releases.optJSONObject(i) ?: continue
                val plan = x.optString("planDate")
                if (!isGone(x) && x.optString("status") != "已发布" && plan.isNotEmpty() && plan <= limit) due3++
            }
        }
        val schedule = data.optJSONObject("media")?.optJSONArray("schedule")
        if (schedule != null) {
            for (i in 0 until schedule.length()) {
                val x = schedule.optJSONObject(i) ?: continue
                val plan = x.optString("planAt")
                if (!isGone(x) && x.optString("status") == "待发布" && plan.isNotEmpty() && plan <= limit) due3++
            }
        }

        return TodayStat(
            actions = actionsCount,
            habitsDone = habitsDone,
            habitsTotal = defs.size,
            tasksDone = tasksDone,
            tasksTotal = dueTasks.size,
            due3 = due3
        )
    }

    private fun liveRows(array: JSONArray?): List<JSONObject> {
        if (array == null) return emptyList()
        val out = ArrayList<JSONObject>()
        for (i in 0 until array.length()) {
            val o = array.optJSONObject(i) ?: continue
            if (!isGone(o) && o.optString("status") != "放弃") out.add(o)
        }
        return out
    }

    private fun isGone(o: JSONObject): Boolean {
        if (!o.has("deletedAt") || o.isNull("deletedAt")) return false
        return when (val v = o.opt("deletedAt")) {
            is Boolean -> v
            is Number -> v.toDouble() != 0.0
            is String -> v.isNotEmpty()
            null -> false
            else -> true
        }
    }

    private fun isClosed(o: JSONObject): Boolean {
        val st = o.optString("status")
        return st == "已完成" || st == "放弃"
    }

    private fun isPaused(o: JSONObject): Boolean = o.optString("status") == "暂停"
}
