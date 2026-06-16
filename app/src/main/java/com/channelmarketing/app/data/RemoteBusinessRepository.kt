package com.channelmarketing.app.data

import android.content.Context
import com.channelmarketing.app.BuildConfig
import com.channelmarketing.app.automation.AutomationSession
import com.channelmarketing.app.automation.AutomationState
import com.channelmarketing.app.automation.EvidenceSigner
import com.channelmarketing.app.domain.AppBusinessState
import com.channelmarketing.app.domain.ApkUpdateInfo
import com.channelmarketing.app.domain.Campaign
import com.channelmarketing.app.domain.CampaignStatus
import com.channelmarketing.app.domain.ContentLanguage
import com.channelmarketing.app.domain.PointsEntry
import com.channelmarketing.app.domain.SystemSettings
import com.channelmarketing.app.domain.TaskBatch
import com.channelmarketing.app.domain.TaskContent
import com.channelmarketing.app.domain.TaskItem
import com.channelmarketing.app.domain.TaskItemStatus
import com.channelmarketing.app.domain.TaskStatus
import com.channelmarketing.app.domain.UserProfile
import com.channelmarketing.app.whatsapp.RemoteImageCache
import com.channelmarketing.app.whatsapp.TestImageFactory
import com.channelmarketing.app.whatsapp.WhatsAppLauncher
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONObject

class RemoteBusinessRepository(
    private val apiClient: ApiClient,
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val mutableState = MutableStateFlow(AppBusinessState())
    val state: StateFlow<AppBusinessState> = mutableState.asStateFlow()

    fun refresh() {
        scope.launch {
            runCatching {
                val user = apiClient.get("/auth/me")
                    .getJSONObject("data")
                    .getJSONObject("user")
                    .toUserProfile()
                val campaigns = apiClient.get("/campaigns")
                    .getJSONArray("data")
                    .let { array -> List(array.length()) { array.getJSONObject(it).toCampaign() } }
                val settings = apiClient.get("/settings")
                    .getJSONObject("data")
                    .toSystemSettings()
                val tasks = apiClient.get("/tasks")
                    .getJSONArray("data")
                    .let { array -> List(array.length()) { array.getJSONObject(it).toTask() } }
                val points = apiClient.get("/points/ledger")
                    .getJSONArray("data")
                    .let { array -> List(array.length()) { array.getJSONObject(it).toPointsEntry() } }
                mutableState.update {
                    it.copy(
                        user = user,
                        campaigns = campaigns,
                        tasks = tasks,
                        pointsEntries = points,
                        settings = settings,
                    )
                }
            }.onFailure { error ->
                mutableState.update { it.copy(message = error.message ?: "刷新失败") }
            }
        }
    }

    fun claimCampaign(campaignId: String) {
        scope.launch {
            runCatching {
                apiClient.post(
                    "/tasks/claim",
                    JSONObject()
                        .put("campaignId", campaignId)
                        .put("clientIdempotencyKey", UUID.randomUUID().toString()),
                )
                mutableState.update { it.copy(message = "领取成功") }
                refresh()
            }.onFailure { error ->
                mutableState.update { it.copy(message = error.message ?: "领取失败") }
            }
        }
    }

    fun heartbeatTask(taskId: String) {
        scope.launch {
            runCatching {
                apiClient.post(
                    "/tasks/$taskId/heartbeat",
                    JSONObject().put("automationState", "manual-start"),
                )
                mutableState.update { it.copy(message = "任务已开始") }
                refresh()
            }.onFailure { error ->
                mutableState.update { it.copy(message = error.message ?: "任务开始失败") }
            }
        }
    }

    fun executeTask(context: Context, taskId: String) {
        val appContext = context.applicationContext
        scope.launch {
            runCatching {
                apiClient.post(
                    "/tasks/$taskId/heartbeat",
                    JSONObject().put("automationState", "batch-start"),
                )
                val items = apiClient.get("/tasks/$taskId/items")
                    .getJSONArray("data")
                    .let { array -> List(array.length()) { array.getJSONObject(it).toTaskItem() } }
                    .filter {
                        it.status == TaskItemStatus.PENDING || it.status == TaskItemStatus.FAILED
                    }
                if (items.isEmpty()) {
                    mutableState.update { it.copy(message = "没有可执行的号码") }
                    refresh()
                    return@launch
                }
                mutableState.update { it.copy(message = "开始批量执行，共 ${items.size} 个号码") }
                executeTaskItem(appContext, taskId, items, 0)
            }.onFailure { error ->
                mutableState.update { it.copy(message = error.message ?: "批量执行启动失败") }
            }
        }
    }

    fun pauseTask(taskId: String) {
        scope.launch {
            runCatching {
                apiClient.post(
                    "/tasks/$taskId/pause",
                    JSONObject().put("reason", "USER_PAUSED"),
                )
                mutableState.update { it.copy(message = "任务已暂停") }
                refresh()
            }.onFailure { error ->
                mutableState.update { it.copy(message = error.message ?: "任务暂停失败") }
            }
        }
    }

    fun resumeTask(taskId: String) {
        scope.launch {
            runCatching {
                apiClient.post("/tasks/$taskId/resume", JSONObject())
                mutableState.update { it.copy(message = "任务已恢复") }
                refresh()
            }.onFailure { error ->
                mutableState.update { it.copy(message = error.message ?: "任务恢复失败") }
            }
        }
    }

    fun clearMessage() {
        mutableState.update { it.copy(message = null) }
    }

    private fun executeTaskItem(
        context: Context,
        taskId: String,
        items: List<TaskItem>,
        index: Int,
    ) {
        if (index >= items.size) {
            mutableState.update { it.copy(message = "批量执行已完成") }
            refresh()
            return
        }

        val item = items[index]
        scope.launch {
            runCatching {
                apiClient.post(
                    "/tasks/$taskId/heartbeat",
                    JSONObject().put("automationState", "sending-${index + 1}-of-${items.size}"),
                )
                if (item.content.imageUrl.isBlank()) error("任务 ${item.sequenceNo} 缺少图片")
                val imageUri = withContext(Dispatchers.IO) {
                    runCatching {
                        RemoteImageCache.download(context, item.content.imageUrl, item.id)
                    }.getOrElse {
                        TestImageFactory.create(context)
                    }
                }
                AutomationSession.armTaskItem(
                    context = context,
                    taskItemId = item.id,
                    phone = item.phone,
                    expectedText = item.content.sendText,
                    imageUri = imageUri,
                ) { _, state, detail ->
                    scope.launch {
                        handleAutomationResult(
                            taskId = taskId,
                            items = items,
                            nextIndex = index + 1,
                            item = item,
                            state = state,
                            detail = detail,
                            context = context,
                        )
                    }
                }
                WhatsAppLauncher.openPrefilledChat(
                    context = context,
                    phone = item.phone,
                    message = item.content.sendText,
                )
                mutableState.update {
                    it.copy(message = "正在发送 ${index + 1}/${items.size}：${item.phone.takeLast(4)}")
                }
            }.onFailure { error ->
                reportTaskItemFailure(item, error.message ?: "启动发送失败")
                executeTaskItem(context, taskId, items, index + 1)
            }
        }
    }

    private suspend fun handleAutomationResult(
        taskId: String,
        items: List<TaskItem>,
        nextIndex: Int,
        item: TaskItem,
        state: AutomationState,
        detail: String,
        context: Context,
    ) {
        when (state) {
            AutomationState.SENT -> reportTaskItemSent(item, detail)
            AutomationState.INVALID_NUMBER -> reportTaskItemInvalid(item, detail)
            AutomationState.CANCELLED -> {
                mutableState.update { it.copy(message = "批量执行已停止") }
                refresh()
                return
            }
            else -> reportTaskItemFailure(item, detail)
        }
        executeTaskItem(context, taskId, items, nextIndex)
    }

    private suspend fun reportTaskItemSent(item: TaskItem, detail: String) {
        val requestId = UUID.randomUUID().toString()
        val evidencePayload = mapOf(
            "automationDetail" to detail,
            "appVersionCode" to BuildConfig.VERSION_CODE,
            "phoneSuffix" to item.phone.takeLast(4),
            "reportedAtMillis" to System.currentTimeMillis(),
        )
        val signatureInput = mapOf(
            "taskItemId" to item.id,
            "requestId" to requestId,
            "attemptNo" to (item.attemptCount + 1),
            "status" to "SENT",
            "evidencePayload" to evidencePayload,
        )
        apiClient.post(
            "/send-results",
            JSONObject()
                .put("taskItemId", item.id)
                .put("requestId", requestId)
                .put("attemptNo", item.attemptCount + 1)
                .put("status", "SENT")
                .put("evidencePayload", evidencePayload.toJsonObject())
                .put(
                    "evidenceSignature",
                    EvidenceSigner.sign(signatureInput, BuildConfig.EVIDENCE_SIGNING_SECRET),
                ),
        )
    }

    private suspend fun reportTaskItemInvalid(item: TaskItem, detail: String) {
        apiClient.post(
            "/send-results",
            JSONObject()
                .put("taskItemId", item.id)
                .put("requestId", UUID.randomUUID().toString())
                .put("attemptNo", item.attemptCount + 1)
                .put("status", "INVALID")
                .put("failureCode", "NO_WHATSAPP")
                .put("evidencePayload", mapOf("automationDetail" to detail).toJsonObject()),
        )
    }

    private fun reportTaskItemFailure(item: TaskItem, detail: String) {
        scope.launch {
            runCatching {
                apiClient.post(
                    "/send-results",
                    JSONObject()
                        .put("taskItemId", item.id)
                        .put("requestId", UUID.randomUUID().toString())
                        .put("attemptNo", item.attemptCount + 1)
                        .put("status", "FAILED")
                        .put("failureCode", "AUTOMATION_FAILED")
                        .put("evidencePayload", mapOf("automationDetail" to detail).toJsonObject()),
                )
            }
        }
    }

    private fun JSONObject.toCampaign(): Campaign =
        Campaign(
            id = getString("id"),
            name = getString("name"),
            description = optString("description"),
            language = ContentLanguage.valueOf(getString("language")),
            batchSize = getInt("batch_size"),
            pointsPerSuccess = getInt("points_per_success"),
            claimTtlMinutes = getInt("claim_ttl_seconds") / 60,
            availableNumbers = getInt("available_numbers"),
            status = if (getString("status") == "ACTIVE") {
                CampaignStatus.ACTIVE
            } else {
                CampaignStatus.TEMPORARILY_EMPTY
            },
        )

    private fun JSONObject.toTask(): TaskBatch =
        TaskBatch(
            id = getString("id"),
            campaignId = getString("campaign_id"),
            campaignName = getString("campaign_name"),
            totalCount = getInt("total_count"),
            successCount = getInt("success_count"),
            failedCount = getInt("failed_count") + getInt("invalid_count"),
            pointsEarned = optInt("points_earned", 0),
            status = TaskStatus.valueOf(getString("status")),
            claimedAtMillis = 0L,
        )

    private fun JSONObject.toTaskItem(): TaskItem =
        TaskItem(
            id = getString("id"),
            taskBatchId = getString("task_batch_id"),
            phone = getString("phone_e164"),
            sequenceNo = getInt("sequence_no"),
            status = TaskItemStatus.valueOf(getString("status")),
            attemptCount = getInt("attempt_count"),
            content = TaskContent(
                imageUrl = optString("image_url"),
                caption = optString("caption"),
                linkUrl = optString("link_url"),
            ),
        )

    private fun JSONObject.toUserProfile(): UserProfile =
        UserProfile(
            id = getString("id"),
            username = getString("username"),
            status = getString("status"),
            pointsBalance = getInt("points_balance"),
        )

    private fun JSONObject.toSystemSettings(): SystemSettings {
        val apk = optJSONObject("apkUpdate")
        return SystemSettings(
            globalStopSending = optBoolean("globalStopSending", false),
            apkUpdate = apk?.let {
                ApkUpdateInfo(
                    latestVersionCode = it.optInt("latestVersionCode", 1),
                    latestVersionName = it.optString("latestVersionName"),
                    downloadUrl = it.optString("downloadUrl"),
                    releaseNotes = it.optString("releaseNotes"),
                    forceUpdate = it.optBoolean("forceUpdate", false),
                    minSupportedVersionCode = it.optInt("minSupportedVersionCode", 1),
                )
            },
        )
    }

    private fun JSONObject.toPointsEntry(): PointsEntry =
        PointsEntry(
            id = getString("id"),
            description = optString("description"),
            amount = getInt("amount"),
            createdAtMillis = 0L,
        )

    private fun Map<String, Any?>.toJsonObject(): JSONObject {
        val json = JSONObject()
        forEach { (key, value) -> json.put(key, value) }
        return json
    }
}
