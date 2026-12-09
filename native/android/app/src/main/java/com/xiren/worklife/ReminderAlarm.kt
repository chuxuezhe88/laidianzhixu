package com.xiren.worklife

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/**
 * v135 Android 后台提醒。
 *
 * 页面只负责在数据变化时把「待办行动快照 + 下一次 09:00」写进来；
 * 这里负责落盘、闹钟、通知、重启重排。业务过滤口径与页面 reminderCandidates 对齐：
 * 待办/推进中、有 dueDate、dueDate <= 今天、父任务未完成/放弃。
 */
object ReminderAlarm {
    private const val PREFS = "wb_action_reminder_native_v1"
    private const val KEY_JSON = "snapshot_json"
    private const val KEY_NEXT = "next_at"
    private const val CHANNEL = "action_reminders"
    private const val NOTIFY_ID = 7304
    private const val REQ = 7305

    fun setSchedule(ctx: Context, json: String, nextAt: Long) {
        val app = ctx.applicationContext
        if (json.isBlank() || nextAt <= 0L) {
            cancel(app)
            return
        }
        app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(KEY_JSON, json)
            .putLong(KEY_NEXT, nextAt)
            .apply()
        scheduleAt(app, if (nextAt <= System.currentTimeMillis()) next9().timeInMillis else nextAt)
    }

    fun cancel(ctx: Context) {
        val app = ctx.applicationContext
        app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
        val am = app.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.cancel(alarmIntent(app))
    }

    fun requestExact(ctx: Context) {
        if (Build.VERSION.SDK_INT < 31) return
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        if (am.canScheduleExactAlarms()) return
        try {
            ctx.startActivity(
                Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM)
                    .setData(Uri.parse("package:${ctx.packageName}"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        } catch (_: Throwable) {
            // 设置页不可用时不崩溃；页面仍可退回窗口提醒/前台补提醒
        }
    }

    fun onBoot(ctx: Context) {
        val app = ctx.applicationContext
        val p = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (p.getString(KEY_JSON, "").isNullOrBlank()) return
        scheduleAt(app, next9().timeInMillis)
    }

    fun onAlarm(ctx: Context) {
        val app = ctx.applicationContext
        val json = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_JSON, "")
        if (!json.isNullOrBlank()) postFromSnapshot(app, json)
        // 无论今天有没有候选，都排下一天；数据下次打开时会重写快照。
        scheduleAt(app, next9().timeInMillis)
    }

    private fun scheduleAt(ctx: Context, at: Long) {
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pi = alarmIntent(ctx)
        try {
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                am.setWindow(AlarmManager.RTC_WAKEUP, at, 15 * 60 * 1000L, pi)
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            }
        } catch (_: Throwable) {
            // 权限/厂商限制：不崩溃；下次打开由页面补提醒
        }
    }

    private fun alarmIntent(ctx: Context): PendingIntent {
        val intent = Intent(ctx, ReminderReceiver::class.java)
        return PendingIntent.getBroadcast(
            ctx, REQ, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun postFromSnapshot(ctx: Context, json: String) {
        if (Build.VERSION.SDK_INT >= 33 &&
            ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return

        val root = try {
            JSONObject(json)
        } catch (_: Throwable) {
            return
        }
        val actions = root.optJSONArray("actions") ?: return
        val tasks = root.optJSONArray("tasks")
        val taskStatus = HashMap<String, String>()
        if (tasks != null) {
            for (i in 0 until tasks.length()) {
                val t = tasks.optJSONObject(i) ?: continue
                taskStatus[t.optString("id")] = t.optString("status")
            }
        }
        val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Calendar.getInstance().time)
        var total = 0
        var overdue = 0
        for (i in 0 until actions.length()) {
            val a = actions.optJSONObject(i) ?: continue
            val st = a.optString("status")
            if (st != "待办" && st != "推进中") continue
            val due = a.optString("dueDate")
            if (due.isBlank() || due > today) continue
            val taskId = a.optString("taskId")
            if (taskId.isNotBlank()) {
                val ts = taskStatus[taskId] ?: ""
                if (ts == "已完成" || ts == "放弃") continue
            }
            total++
            if (due < today) overdue++
        }
        if (total <= 0) return

        val mgr = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26 && mgr.getNotificationChannel(CHANNEL) == null) {
            mgr.createNotificationChannel(
                NotificationChannel(CHANNEL, "行动提醒", NotificationManager.IMPORTANCE_DEFAULT)
            )
        }
        val intent = Intent(ctx, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        val pi = PendingIntent.getActivity(
            ctx, 0, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val body = "今天有 $total 个行动到期" + if (overdue > 0) "，其中 $overdue 个已逾期" else ""
        val n = Notification.Builder(ctx, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("行动提醒")
            .setContentText(body)
            .setStyle(Notification.BigTextStyle().bigText(body))
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build()
        try {
            mgr.notify(NOTIFY_ID, n)
        } catch (_: Throwable) {
            // 权限/厂商限制：不崩溃
        }
    }

    private fun next9(): Calendar {
        val c = Calendar.getInstance()
        c.set(Calendar.HOUR_OF_DAY, 9)
        c.set(Calendar.MINUTE, 0)
        c.set(Calendar.SECOND, 0)
        c.set(Calendar.MILLISECOND, 0)
        if (c.timeInMillis <= System.currentTimeMillis()) c.add(Calendar.DAY_OF_MONTH, 1)
        return c
    }
}
