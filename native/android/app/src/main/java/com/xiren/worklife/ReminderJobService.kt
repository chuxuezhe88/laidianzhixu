package com.xiren.worklife

import android.app.job.JobParameters
import android.app.job.JobService
import android.util.Log

/**
 * v135 persisted 保底：即使 BOOT_COMPLETED 被厂商拦截，
 * JobScheduler 仍有机会在系统重启后恢复这个 job。
 */
class ReminderJobService : JobService() {
    override fun onStartJob(params: JobParameters?): Boolean {
        Log.i("WB.Reminder", "job start")
        try {
            ReminderAlarm.onJob(this)
        } catch (e: Throwable) {
            Log.w("WB.Reminder", "job failed", e)
        }
        return false
    }

    override fun onStopJob(params: JobParameters?): Boolean = false
}
