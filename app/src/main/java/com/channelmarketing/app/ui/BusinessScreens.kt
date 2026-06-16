package com.channelmarketing.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.FilterChip
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.channelmarketing.app.domain.AppBusinessState
import com.channelmarketing.app.domain.Campaign
import com.channelmarketing.app.domain.CampaignStatus
import com.channelmarketing.app.domain.ContentLanguage
import com.channelmarketing.app.domain.TaskBatch
import com.channelmarketing.app.domain.TaskStatus
import java.text.DateFormat
import java.util.Date

@Composable
fun CampaignsScreen(
    state: AppBusinessState,
    onClaim: (String) -> Unit,
    onRefresh: () -> Unit,
) {
    var language by remember { mutableStateOf<ContentLanguage?>(null) }
    val campaigns = state.campaigns.filter { language == null || it.language == language }
    val uriHandler = LocalUriHandler.current

    LazyColumn(
        modifier = Modifier.padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            PageHeader(
                title = "活动",
                subtitle = "领取号码批次并开始 WhatsApp 发送任务",
                action = {
                    SecondaryActionButton(
                        text = "刷新",
                        onClick = onRefresh,
                        modifier = Modifier.fillMaxWidth(0.28f),
                    )
                },
            )
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LanguageChip("全部", language == null) { language = null }
                LanguageChip("中文", language == ContentLanguage.ZH) { language = ContentLanguage.ZH }
                LanguageChip("English", language == ContentLanguage.EN) { language = ContentLanguage.EN }
            }
        }
        if (state.settings.globalStopSending) {
            item {
                AppCard {
                    StatusPill("系统停发中", UiColors.Danger)
                    Text("当前不能领取或继续执行发送任务，请等待后台恢复。")
                }
            }
        }
        state.settings.apkUpdate?.takeIf { it.downloadUrl.isNotBlank() }?.let { update ->
            item {
                AppCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("发现新版本", fontWeight = FontWeight.Bold)
                        StatusPill(update.latestVersionName, UiColors.Info)
                    }
                    if (update.releaseNotes.isNotBlank()) {
                        Text(
                            update.releaseNotes,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (update.forceUpdate) {
                        StatusPill("强制更新", UiColors.Warning)
                    }
                    PrimaryActionButton(
                        text = "下载更新",
                        onClick = { uriHandler.openUri(update.downloadUrl) },
                    )
                }
            }
        }
        if (campaigns.isEmpty()) {
            item { EmptyState("暂无可领取活动。") }
        }
        items(campaigns, key = Campaign::id) { campaign ->
            CampaignCard(
                campaign = campaign,
                globalStopSending = state.settings.globalStopSending,
                onClaim = { onClaim(campaign.id) },
            )
        }
    }
}

@Composable
private fun LanguageChip(label: String, selected: Boolean, onClick: () -> Unit) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        label = { Text(label) },
    )
}

@Composable
private fun CampaignCard(
    campaign: Campaign,
    globalStopSending: Boolean,
    onClaim: () -> Unit,
) {
    val active = campaign.status == CampaignStatus.ACTIVE && !globalStopSending
    AppCard {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(campaign.name, fontWeight = FontWeight.Bold)
                Text(
                    campaign.description,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            StatusPill(
                text = if (campaign.status == CampaignStatus.ACTIVE) "可领取" else "已领完",
                color = if (campaign.status == CampaignStatus.ACTIVE) UiColors.Success else UiColors.Warning,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            MetricTile("每批", "${campaign.batchSize}", modifier = Modifier.weight(1f))
            MetricTile("有效期", "${campaign.claimTtlMinutes}分", modifier = Modifier.weight(1f), accent = UiColors.Info)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            MetricTile("单条积分", "${campaign.pointsPerSuccess}", modifier = Modifier.weight(1f), accent = UiColors.Warning)
            MetricTile("可领号码", "${campaign.availableNumbers}", modifier = Modifier.weight(1f), accent = UiColors.Success)
        }
        PrimaryActionButton(
            text = when {
                globalStopSending -> "系统停发中"
                campaign.status == CampaignStatus.ACTIVE -> "领取活动"
                else -> "暂时领完"
            },
            onClick = onClaim,
            enabled = active,
        )
    }
}

@Composable
fun TasksScreen(
    state: AppBusinessState,
    onExecute: (String) -> Unit,
    onPause: (String) -> Unit,
    onResume: (String) -> Unit,
) {
    LazyColumn(
        modifier = Modifier.padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            PageHeader(
                title = "任务",
                subtitle = "执行已领取批次，跟踪成功、失败和暂停状态",
            )
        }
        if (state.tasks.isEmpty()) {
            item { EmptyState("暂无任务，请先从活动页领取。") }
        }
        items(state.tasks, key = { it.id }) { task ->
            TaskCard(
                task = task,
                globalStopSending = state.settings.globalStopSending,
                onExecute = { onExecute(task.id) },
                onPause = { onPause(task.id) },
                onResume = { onResume(task.id) },
            )
        }
    }
}

@Composable
private fun TaskCard(
    task: TaskBatch,
    globalStopSending: Boolean,
    onExecute: () -> Unit,
    onPause: () -> Unit,
    onResume: () -> Unit,
) {
    val completed = task.successCount + task.failedCount
    val progress = if (task.totalCount == 0) 0f else completed.toFloat() / task.totalCount.toFloat()
    AppCard {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(task.campaignName, fontWeight = FontWeight.Bold)
                Text(
                    "领取时间：${formatTime(task.claimedAtMillis)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            StatusPill(task.status.displayName(), task.status.statusColor())
        }
        LinearProgressIndicator(
            progress = { progress },
            modifier = Modifier.fillMaxWidth(),
            color = task.status.statusColor(),
            trackColor = MaterialTheme.colorScheme.surfaceVariant,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            MetricTile("进度", "$completed/${task.totalCount}", modifier = Modifier.weight(1f), accent = task.status.statusColor())
            MetricTile("成功", "${task.successCount}", modifier = Modifier.weight(1f), accent = UiColors.Success)
            MetricTile("积分", "${task.pointsEarned}", modifier = Modifier.weight(1f), accent = UiColors.Warning)
        }
        when (task.status) {
            TaskStatus.CLAIMED -> {
                PrimaryActionButton(
                    text = if (globalStopSending) "系统停发中" else "批量执行",
                    onClick = onExecute,
                    enabled = !globalStopSending,
                )
            }
            TaskStatus.RUNNING -> {
                PrimaryActionButton(
                    text = if (globalStopSending) "系统停发中" else "继续批量执行",
                    onClick = onExecute,
                    enabled = !globalStopSending,
                )
                SecondaryActionButton(text = "暂停任务", onClick = onPause)
            }
            TaskStatus.PAUSED -> {
                PrimaryActionButton(
                    text = if (globalStopSending) "系统停发中" else "恢复任务",
                    onClick = onResume,
                    enabled = !globalStopSending,
                )
            }
            else -> Unit
        }
    }
}

@Composable
fun PointsScreen(
    state: AppBusinessState,
    onRefresh: () -> Unit,
    onLogout: () -> Unit,
) {
    LazyColumn(
        modifier = Modifier.padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            PageHeader(
                title = "积分",
                subtitle = "查看账户积分和任务奖励明细",
                action = {
                    SecondaryActionButton(
                        text = "刷新",
                        onClick = onRefresh,
                        modifier = Modifier.fillMaxWidth(0.28f),
                    )
                },
            )
        }
        item {
            AppCard {
                state.user?.let { user ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column {
                            Text(user.username, fontWeight = FontWeight.Bold)
                            Text(
                                "账号状态：${user.status}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        StatusPill("在线", UiColors.Success)
                    }
                }
                Text("当前积分", color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(
                    state.pointsBalance.toString(),
                    style = MaterialTheme.typography.displayMedium,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.primary,
                )
                Text(
                    "首期仅展示积分，不支持兑换或提现。",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                SecondaryActionButton(text = "退出登录", onClick = onLogout)
            }
        }
        if (state.pointsEntries.isEmpty()) {
            item { EmptyState("暂无积分明细。完成成功发送后会在这里生成记录。") }
        }
        items(state.pointsEntries, key = { it.id }) { entry ->
            AppCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(entry.description, fontWeight = FontWeight.SemiBold)
                        Text(
                            formatTime(entry.createdAtMillis),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Text(
                        text = if (entry.amount >= 0) "+${entry.amount}" else entry.amount.toString(),
                        fontWeight = FontWeight.Bold,
                        color = if (entry.amount >= 0) UiColors.Success else UiColors.Danger,
                    )
                }
            }
        }
    }
}

private fun TaskStatus.displayName(): String =
    when (this) {
        TaskStatus.CLAIMED -> "待执行"
        TaskStatus.RUNNING -> "执行中"
        TaskStatus.PAUSED -> "已暂停"
        TaskStatus.COMPLETED -> "已完成"
        TaskStatus.ABANDONED -> "已放弃"
        TaskStatus.EXPIRED -> "已过期"
        TaskStatus.STOPPED -> "已停止"
    }

private fun TaskStatus.statusColor(): Color =
    when (this) {
        TaskStatus.CLAIMED -> UiColors.Info
        TaskStatus.RUNNING -> UiColors.Success
        TaskStatus.PAUSED -> UiColors.Warning
        TaskStatus.COMPLETED -> UiColors.Success
        TaskStatus.ABANDONED -> UiColors.Danger
        TaskStatus.EXPIRED -> UiColors.Warning
        TaskStatus.STOPPED -> UiColors.Danger
    }

private fun formatTime(millis: Long): String =
    DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(millis))
