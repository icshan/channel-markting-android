package com.channelmarketing.app

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.channelmarketing.app.automation.AutomationSession
import com.channelmarketing.app.automation.AutomationState
import com.channelmarketing.app.data.ApiClient
import com.channelmarketing.app.data.AuthRepository
import com.channelmarketing.app.data.RemoteBusinessRepository
import com.channelmarketing.app.data.SessionStore
import com.channelmarketing.app.device.DeviceReadiness
import com.channelmarketing.app.ui.AppSection
import com.channelmarketing.app.ui.AppCard
import com.channelmarketing.app.ui.AuthScreen
import com.channelmarketing.app.ui.CampaignsScreen
import com.channelmarketing.app.ui.ChannelMarketingTheme
import com.channelmarketing.app.ui.PageHeader
import com.channelmarketing.app.ui.PointsScreen
import com.channelmarketing.app.ui.PrimaryActionButton
import com.channelmarketing.app.ui.SecondaryActionButton
import com.channelmarketing.app.ui.SectionIcon
import com.channelmarketing.app.ui.StatusPill
import com.channelmarketing.app.ui.TasksScreen
import com.channelmarketing.app.ui.UiColors
import com.channelmarketing.app.whatsapp.TestImageFactory
import com.channelmarketing.app.whatsapp.WhatsAppLauncher
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            ChannelMarketingTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    ChannelMarketingApp()
                }
            }
        }
    }
}

@Composable
private fun ChannelMarketingApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val sessionStore = remember { SessionStore(context.applicationContext) }
    val apiClient = remember { ApiClient(sessionStore) }
    val authRepository = remember { AuthRepository(apiClient, sessionStore) }
    val businessRepository = remember { RemoteBusinessRepository(apiClient) }
    var isAuthenticated by remember { mutableStateOf(authRepository.hasToken()) }
    var authLoading by remember { mutableStateOf(false) }
    var authError by remember { mutableStateOf<String?>(null) }
    var section by remember { mutableStateOf(AppSection.CAMPAIGNS) }
    val businessState by businessRepository.state.collectAsState()
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(Unit) {
        AutomationSession.initialize(context.applicationContext)
    }

    LaunchedEffect(isAuthenticated) {
        if (isAuthenticated) {
            businessRepository.refresh()
        }
    }

    if (!isAuthenticated) {
        AuthScreen(
            isLoading = authLoading,
            error = authError,
            onLogin = { username, password ->
                scope.launch {
                    authLoading = true
                    authError = null
                    runCatching {
                        authRepository.login(username, password)
                    }.onSuccess {
                        isAuthenticated = true
                    }.onFailure {
                        authError = it.message ?: "登录失败"
                    }
                    authLoading = false
                }
            },
            onRegister = { username, password ->
                scope.launch {
                    authLoading = true
                    authError = null
                    runCatching {
                        authRepository.register(username, password)
                    }.onSuccess {
                        isAuthenticated = true
                    }.onFailure {
                        authError = it.message ?: "注册失败"
                    }
                    authLoading = false
                }
            },
        )
        return
    }

    LaunchedEffect(businessState.message) {
        val message = businessState.message ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(message)
        businessRepository.clearMessage()
    }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        bottomBar = {
            NavigationBar(
                containerColor = MaterialTheme.colorScheme.surface,
                contentColor = MaterialTheme.colorScheme.onSurface,
            ) {
                AppSection.entries.forEach { item ->
                    NavigationBarItem(
                        selected = section == item,
                        onClick = { section = item },
                        icon = { SectionIcon(section = item, selected = section == item) },
                        label = { Text(item.label) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = MaterialTheme.colorScheme.primary,
                            selectedTextColor = MaterialTheme.colorScheme.primary,
                            indicatorColor = MaterialTheme.colorScheme.surfaceVariant,
                            unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                            unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
                        ),
                    )
                }
            }
        },
    ) { contentPadding ->
        Surface(
            modifier = Modifier
                .fillMaxSize()
                .padding(contentPadding),
            color = MaterialTheme.colorScheme.background,
        ) {
            when (section) {
                AppSection.CAMPAIGNS -> CampaignsScreen(
                    state = businessState,
                    onClaim = businessRepository::claimCampaign,
                    onRefresh = businessRepository::refresh,
                )
                AppSection.TASKS -> TasksScreen(
                    state = businessState,
                    onExecute = { taskId -> businessRepository.executeTask(context, taskId) },
                    onPause = businessRepository::pauseTask,
                    onResume = businessRepository::resumeTask,
                )
                AppSection.POINTS -> PointsScreen(
                    state = businessState,
                    onRefresh = businessRepository::refresh,
                    onLogout = {
                        scope.launch {
                            authRepository.logoutRemote()
                            isAuthenticated = false
                            section = AppSection.CAMPAIGNS
                        }
                    },
                )
                AppSection.TOOLS -> PhaseZeroScreen()
            }
        }
    }
}

@Composable
private fun PhaseZeroScreen() {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var readiness by remember { mutableStateOf(DeviceReadiness.inspect(context)) }
    var phone by remember { mutableStateOf("") }
    val automationSnapshot by AutomationSession.snapshot.collectAsState()
    var message by remember {
        mutableStateOf("Channel Marketing compatibility test. No points are awarded.")
    }

    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) {
        readiness = DeviceReadiness.inspect(context)
    }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                readiness = DeviceReadiness.inspect(context)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        PageHeader(
            title = "工具",
            subtitle = "验证设备权限、WhatsApp 跳转和自动化发送链路",
        )
        AppCard {
            Text(
                text = "Phase 0 · WhatsApp 技术验证",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = "App 不要求 WhatsApp 账号或密码，只使用手机中已经登录的普通 WhatsApp。",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        ReadinessCard(
            title = "普通 WhatsApp",
            ready = readiness.whatsAppInstalled,
            actionLabel = null,
            onAction = null,
        )
        ReadinessCard(
            title = "无障碍服务",
            ready = readiness.accessibilityEnabled,
            actionLabel = "打开设置",
            onAction = {
                context.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            },
        )
        ReadinessCard(
            title = "悬浮窗权限",
            ready = readiness.overlayAllowed,
            actionLabel = "打开设置",
            onAction = {
                context.startActivity(
                    Intent(
                        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:${context.packageName}"),
                    ),
                )
            },
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ReadinessCard(
                title = "通知权限",
                ready = readiness.notificationsAllowed,
                actionLabel = "授权",
                onAction = {
                    notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                },
            )
        }

        StatusPill(
            text = if (readiness.canRunTest) "环境检查通过" else "请先完成关键环境检查",
            color = if (readiness.canRunTest) UiColors.Success else UiColors.Danger,
        )

        OutlinedTextField(
            value = phone,
            onValueChange = { phone = it.filter(Char::isDigit).take(18) },
            modifier = Modifier.fillMaxWidth(),
            label = { Text("测试号码，含国家区号") },
            supportingText = { Text("示例：8613800000000。仅用于你控制的测试号码。") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
            singleLine = true,
        )
        OutlinedTextField(
            value = message,
            onValueChange = { message = it.take(500) },
            modifier = Modifier.fillMaxWidth(),
            label = { Text("测试文案") },
            minLines = 3,
        )

        PrimaryActionButton(
            text = "打开 WhatsApp 测试会话",
            onClick = {
                AutomationSession.armTest(
                    phone = phone,
                    expectedText = message,
                )
                WhatsAppLauncher.openPrefilledChat(
                    context = context,
                    phone = phone,
                    message = message,
                )
            },
            enabled = readiness.canRunTest && phone.length >= 8 && message.isNotBlank(),
        )

        PrimaryActionButton(
            text = "全自动发送 1 条测试图片",
            onClick = {
                runCatching {
                    val imageUri = TestImageFactory.create(context)
                    AutomationSession.armTest(
                        phone = phone,
                        expectedText = message,
                        imageUri = imageUri,
                        autoSend = true,
                    )
                    WhatsAppLauncher.openImageShare(
                        context = context,
                        phone = phone,
                        message = message,
                        imageUri = imageUri,
                    )
                }.onFailure { error ->
                    AutomationSession.finish(
                        state = AutomationState.FAILED,
                        detail = error.message ?: "无法启动自动发送测试",
                    )
                }
            },
            enabled = readiness.canRunTest &&
                phone.length >= 8 &&
                message.isNotBlank() &&
                !automationSnapshot.state.isRunning(),
        )

        if (automationSnapshot.state.isRunning()) {
            SecondaryActionButton(
                text = "停止自动测试",
                onClick = AutomationSession::cancel,
            )
        }

        AppCard {
            Text("自动化状态", fontWeight = FontWeight.SemiBold)
            StatusPill(
                text = automationSnapshot.state.displayName(),
                color = when (automationSnapshot.state) {
                    AutomationState.SENT -> UiColors.Success
                    AutomationState.FAILED, AutomationState.INVALID_NUMBER -> UiColors.Danger
                    AutomationState.CANCELLED -> UiColors.Warning
                    else -> UiColors.Info
                },
            )
            Text(
                text = automationSnapshot.detail,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        Text(
            text = "“全自动发送”会向上方号码真实发送 1 张明确标注为测试用途的图片。仅可填写你控制的测试号码。",
            style = MaterialTheme.typography.bodySmall,
        )
        Spacer(modifier = Modifier.height(12.dp))
    }
}

private fun AutomationState.isRunning(): Boolean =
    this in setOf(
        AutomationState.PREPARING,
        AutomationState.OPENING_WHATSAPP,
        AutomationState.SELECTING_TARGET,
        AutomationState.CONFIRMING_UNKNOWN_CONTACT,
        AutomationState.MEDIA_PREVIEW,
        AutomationState.SENDING,
        AutomationState.VERIFYING,
    )

private fun AutomationState.displayName(): String =
    when (this) {
        AutomationState.IDLE -> "未开始"
        AutomationState.PREPARING -> "准备中"
        AutomationState.OPENING_WHATSAPP -> "正在打开 WhatsApp"
        AutomationState.SELECTING_TARGET -> "正在选择测试号码"
        AutomationState.CONFIRMING_UNKNOWN_CONTACT -> "正在确认陌生联系人"
        AutomationState.MEDIA_PREVIEW -> "正在核对图片和配文"
        AutomationState.SENDING -> "正在发送"
        AutomationState.VERIFYING -> "正在核验"
        AutomationState.SENT -> "发送成功"
        AutomationState.INVALID_NUMBER -> "号码无效"
        AutomationState.CANCELLED -> "已停止"
        AutomationState.FAILED -> "执行失败"
    }

@Composable
private fun ReadinessCard(
    title: String,
    ready: Boolean,
    actionLabel: String?,
    onAction: (() -> Unit)?,
) {
    AppCard {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(0.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column {
                Text(title, fontWeight = FontWeight.SemiBold)
                StatusPill(
                    text = if (ready) "已就绪" else "未就绪",
                    color = if (ready) UiColors.Success else UiColors.Warning,
                )
            }
            if (!ready && actionLabel != null && onAction != null) {
                SecondaryActionButton(
                    text = actionLabel,
                    onClick = onAction,
                    modifier = Modifier.fillMaxWidth(0.45f),
                )
            }
        }
    }
}
