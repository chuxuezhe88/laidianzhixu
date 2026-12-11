package com.xiren.worklife

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        Log.i("WB.Reminder", "BootReceiver ${intent?.action}")
        if (intent?.action == Intent.ACTION_BOOT_COMPLETED) ReminderAlarm.onBoot(context)
    }
}
