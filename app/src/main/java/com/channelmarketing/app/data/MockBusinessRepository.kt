package com.channelmarketing.app.data

import com.channelmarketing.app.domain.AppBusinessState
import com.channelmarketing.app.domain.Campaign
import com.channelmarketing.app.domain.CampaignStatus
import com.channelmarketing.app.domain.ContentLanguage
import com.channelmarketing.app.domain.TaskBatch
import com.channelmarketing.app.domain.TaskStatus
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

object MockBusinessRepository {
    private const val MAX_OPEN_TASKS = 3

    private val mutableState = MutableStateFlow(
        AppBusinessState(
            campaigns = listOf(
                Campaign(
                    id = "campaign-zh-001",
                    name = "夏季新品体验活动",
                    description = "向已授权用户发送新品图片、介绍文案和活动链接。",
                    language = ContentLanguage.ZH,
                    batchSize = 10,
                    pointsPerSuccess = 10,
                    claimTtlMinutes = 30,
                    availableNumbers = 120,
                    status = CampaignStatus.ACTIVE,
                ),
                Campaign(
                    id = "campaign-en-001",
                    name = "June Product Trial",
                    description = "Send one approved image and caption to opted-in recipients.",
                    language = ContentLanguage.EN,
                    batchSize = 8,
                    pointsPerSuccess = 12,
                    claimTtlMinutes = 45,
                    availableNumbers = 64,
                    status = CampaignStatus.ACTIVE,
                ),
            ),
        ),
    )

    val state: StateFlow<AppBusinessState> = mutableState.asStateFlow()

    @Synchronized
    fun claimCampaign(campaignId: String) {
        mutableState.update { current ->
            val campaign = current.campaigns.firstOrNull { it.id == campaignId }
                ?: return@update current.copy(message = "活动不存在")
            val openTasks = current.tasks.count { it.status.isOpen() }
            if (openTasks >= MAX_OPEN_TASKS) {
                return@update current.copy(message = "最多只能保留 3 个未完成任务")
            }
            if (current.tasks.any { it.campaignId == campaignId && it.status.isOpen() }) {
                return@update current.copy(message = "该活动已有未完成任务")
            }
            if (campaign.status != CampaignStatus.ACTIVE ||
                campaign.availableNumbers < campaign.batchSize
            ) {
                return@update current.copy(message = "该活动号码暂时领完")
            }

            val task = TaskBatch(
                id = UUID.randomUUID().toString(),
                campaignId = campaign.id,
                campaignName = campaign.name,
                totalCount = campaign.batchSize,
                successCount = 0,
                failedCount = 0,
                pointsEarned = 0,
                status = TaskStatus.CLAIMED,
                claimedAtMillis = System.currentTimeMillis(),
            )
            current.copy(
                campaigns = current.campaigns.map {
                    if (it.id == campaignId) {
                        it.copy(
                            availableNumbers = it.availableNumbers - it.batchSize,
                            status = if (it.availableNumbers - it.batchSize < it.batchSize) {
                                CampaignStatus.TEMPORARILY_EMPTY
                            } else {
                                it.status
                            },
                        )
                    } else {
                        it
                    }
                },
                tasks = listOf(task) + current.tasks,
                message = "已领取 ${campaign.batchSize} 个号码",
            )
        }
    }

    fun clearMessage() {
        mutableState.update { it.copy(message = null) }
    }

    private fun TaskStatus.isOpen(): Boolean =
        this in setOf(TaskStatus.CLAIMED, TaskStatus.RUNNING, TaskStatus.PAUSED)
}

