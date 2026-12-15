package com.xiren.worklife

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** v136.2：系统时间/时区变更后重排 09:00；v136.3：日期变更也触发小组件投影。 */
class ReminderTimeChangeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action
        if (action == Intent.ACTION_TIME_CHANGED || action == Intent.ACTION_TIMEZONE_CHANGED) {
            ReminderAlarm.onTimeChanged(context)
        }
        if (action == Intent.ACTION_TIME_CHANGED ||
            action == Intent.ACTION_TIMEZONE_CHANGED ||
            action == Intent.ACTION_DATE_CHANGED
        ) {
            WidgetRefreshScheduler.scheduleNext(context)
            val pending = goAsync()
            WidgetRefresh.request(context, "system:$action") { pending.finish() }
        }
    }
}
