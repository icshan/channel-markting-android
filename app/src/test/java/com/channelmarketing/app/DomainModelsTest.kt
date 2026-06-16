package com.channelmarketing.app

import com.channelmarketing.app.domain.Campaign
import com.channelmarketing.app.domain.CampaignStatus
import com.channelmarketing.app.domain.ContentLanguage
import org.junit.Assert.assertEquals
import org.junit.Test

class DomainModelsTest {
    @Test
    fun expectedPointsUsesBatchSizeAndPerSuccessReward() {
        val campaign = Campaign(
            id = "campaign",
            name = "Test",
            description = "Test",
            language = ContentLanguage.EN,
            batchSize = 10,
            pointsPerSuccess = 12,
            claimTtlMinutes = 30,
            availableNumbers = 100,
            status = CampaignStatus.ACTIVE,
        )

        assertEquals(120, campaign.expectedPoints)
    }
}
