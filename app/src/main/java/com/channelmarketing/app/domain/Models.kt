package com.channelmarketing.app.domain

enum class ContentLanguage {
    ZH,
    EN,
}

enum class CampaignStatus {
    ACTIVE,
    TEMPORARILY_EMPTY,
}

data class Campaign(
    val id: String,
    val name: String,
    val description: String,
    val language: ContentLanguage,
    val batchSize: Int,
    val pointsPerSuccess: Int,
    val claimTtlMinutes: Int,
    val availableNumbers: Int,
    val status: CampaignStatus,
) {
    val expectedPoints: Int
        get() = batchSize * pointsPerSuccess
}

enum class TaskStatus {
    CLAIMED,
    RUNNING,
    PAUSED,
    COMPLETED,
    ABANDONED,
    EXPIRED,
    STOPPED,
}

enum class TaskItemStatus {
    PENDING,
    RUNNING,
    SENT,
    FAILED,
    INVALID,
    RELEASED,
}

data class TaskBatch(
    val id: String,
    val campaignId: String,
    val campaignName: String,
    val totalCount: Int,
    val successCount: Int,
    val failedCount: Int,
    val pointsEarned: Int,
    val status: TaskStatus,
    val claimedAtMillis: Long,
)

data class TaskContent(
    val imageUrl: String,
    val caption: String,
    val linkUrl: String,
) {
    val sendText: String
        get() = listOf(caption, linkUrl)
            .filter(String::isNotBlank)
            .joinToString(separator = "\n")
}

data class TaskItem(
    val id: String,
    val taskBatchId: String,
    val phone: String,
    val sequenceNo: Int,
    val status: TaskItemStatus,
    val attemptCount: Int,
    val content: TaskContent,
)

data class PointsEntry(
    val id: String,
    val description: String,
    val amount: Int,
    val createdAtMillis: Long,
)

data class UserProfile(
    val id: String,
    val username: String,
    val status: String,
    val pointsBalance: Int,
)

data class ApkUpdateInfo(
    val latestVersionCode: Int,
    val latestVersionName: String,
    val downloadUrl: String,
    val releaseNotes: String,
    val forceUpdate: Boolean,
    val minSupportedVersionCode: Int,
)

data class SystemSettings(
    val globalStopSending: Boolean = false,
    val apkUpdate: ApkUpdateInfo? = null,
)

data class AppBusinessState(
    val user: UserProfile? = null,
    val campaigns: List<Campaign> = emptyList(),
    val tasks: List<TaskBatch> = emptyList(),
    val pointsEntries: List<PointsEntry> = emptyList(),
    val settings: SystemSettings = SystemSettings(),
    val message: String? = null,
) {
    val pointsBalance: Int
        get() = user?.pointsBalance ?: pointsEntries.sumOf(PointsEntry::amount)
}
