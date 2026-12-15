package com.xiren.worklife

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** v136.3：零点后重新投影当天小组件，并安排下一天。 */
class WidgetNightReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        WidgetRefreshScheduler.scheduleNext(context)
        val pending = goAsync()
        WidgetRefresh.request(context, "midnight") { pending.finish() }
    }
}
