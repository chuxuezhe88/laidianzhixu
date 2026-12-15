package com.xiren.worklife

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import java.util.Calendar

/** v136.3：每天本地 00:00:05 的一次零点补底，只在日期切换后投影一次。 */
internal object WidgetRefreshScheduler {

    private const val TAG = "WB.Widget"
    private const val REQUEST_CODE = 7310

    fun scheduleNext(context: Context) {
        val app = context.applicationContext
        val at = nextMidnightMillis()
        val am = app.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pi = PendingIntent.getBroadcast(
            app,
            REQUEST_CODE,
            Intent(app, WidgetNightReceiver::class.java).setAction(ACTION_NIGHT),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        try {
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                am.setWindow(AlarmManager.RTC_WAKEUP, at, 15 * 60 * 1000L, pi)
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            }
            Log.i(TAG, "midnight scheduled at=$at")
        } catch (t: Throwable) {
            Log.w(TAG, "midnight exact failed, fallback", t)
            try {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            } catch (_: Throwable) {
            }
        }
    }

    fun nextMidnightMillis(nowMillis: Long = System.currentTimeMillis()): Long {
        val c = Calendar.getInstance()
        c.timeInMillis = nowMillis
        c.set(Calendar.HOUR_OF_DAY, 0)
        c.set(Calendar.MINUTE, 0)
        c.set(Calendar.SECOND, 5)
        c.set(Calendar.MILLISECOND, 0)
        if (c.timeInMillis <= nowMillis) c.add(Calendar.DAY_OF_MONTH, 1)
        return c.timeInMillis
    }

    const val ACTION_NIGHT = "com.xiren.worklife.WIDGET_NIGHT"
}
