package com.xiren.worklife

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import java.time.LocalDate

class WidgetProjectorTest {

    private fun fixture(): JSONObject {
        val candidates = listOf(
            File("../../../test/fixtures/widget-today/comprehensive.json"),
            File("test/fixtures/widget-today/comprehensive.json"),
            File("../../test/fixtures/widget-today/comprehensive.json")
        )
        val file = candidates.firstOrNull { it.isFile }
            ?: error("fixture not found: " + candidates.joinToString { it.absolutePath })
        return JSONObject(file.readText())
    }

    @Test
    fun matchesSharedGoldenFixture() {
        val root = fixture()
        val data = root.getJSONObject("data")
        val today = LocalDate.parse(root.getString("today"))
        val want = root.getJSONObject("expected")
        val got = WidgetProjector.todayStat(data, today)

        assertEquals(want.getInt("actions"), got.actions)
        assertEquals(want.getInt("habitsDone"), got.habitsDone)
        assertEquals(want.getInt("habitsTotal"), got.habitsTotal)
        assertEquals(want.getInt("tasksDone"), got.tasksDone)
        assertEquals(want.getInt("tasksTotal"), got.tasksTotal)
        assertEquals(want.getInt("due3"), got.due3)
    }

    @Test
    fun buildProducesV1Envelope() {
        val root = fixture()
        val data = root.getJSONObject("data")
        val today = LocalDate.parse(root.getString("today"))
        val raw = WidgetProjector.build(data, today, 1797296400000L)
        val snap = JSONObject(raw)
        assertEquals(1, snap.getInt("v"))
        assertEquals("2026-12-15", snap.getString("date"))
        assertEquals(3, snap.getJSONObject("today").getInt("actions"))
    }
}
