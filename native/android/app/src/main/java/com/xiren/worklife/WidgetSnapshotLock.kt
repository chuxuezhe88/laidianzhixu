package com.xiren.worklife

/** 页面 publish 和原生投影共用一把锁，避免“页面刚写快照、原生正在覆盖”的竞态。 */
internal object WidgetSnapshotLock {
    val lock = Any()
}
