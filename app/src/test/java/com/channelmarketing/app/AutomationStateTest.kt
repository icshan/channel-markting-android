package com.channelmarketing.app

import com.channelmarketing.app.automation.AutomationState
import org.junit.Assert.assertEquals
import org.junit.Test

class AutomationStateTest {
    @Test
    fun initialStateIsIdle() {
        assertEquals("IDLE", AutomationState.IDLE.name)
    }
}

