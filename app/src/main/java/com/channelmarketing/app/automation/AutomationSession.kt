package com.channelmarketing.app.automation

import android.content.Context
import android.net.Uri
import android.os.SystemClock
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class ArmedTest(
    val taskItemId: String?,
    val phone: String,
    val phoneSuffix: String,
    val expectedText: String,
    val imageUri: Uri?,
    val autoSend: Boolean,
    val armedAtElapsedRealtime: Long,
)

data class AutomationSnapshot(
    val state: AutomationState = AutomationState.IDLE,
    val detail: String = "尚未开始测试",
)

typealias AutomationFinishCallback = (ArmedTest, AutomationState, String) -> Unit

object AutomationSession {
    private const val SESSION_TIMEOUT_MS = 5 * 60 * 1000L
    private const val PREFS_NAME = "automation_session"
    private const val KEY_TASK_ITEM_ID = "task_item_id"
    private const val KEY_PHONE = "phone"
    private const val KEY_EXPECTED_TEXT = "expected_text"
    private const val KEY_IMAGE_URI = "image_uri"
    private const val KEY_AUTO_SEND = "auto_send"
    private const val KEY_ARMED_AT = "armed_at"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    @Volatile
    private var armedTest: ArmedTest? = null
    private var appContext: Context? = null
    private var timeoutJob: Job? = null
    private var finishCallback: AutomationFinishCallback? = null

    private val mutableSnapshot = MutableStateFlow(AutomationSnapshot())
    val snapshot: StateFlow<AutomationSnapshot> = mutableSnapshot.asStateFlow()

    fun initialize(context: Context) {
        appContext = context.applicationContext
    }

    fun armTest(
        phone: String,
        expectedText: String,
        imageUri: Uri? = null,
        autoSend: Boolean = false,
    ) {
        armedTest = ArmedTest(
            taskItemId = null,
            phone = phone,
            phoneSuffix = phone.takeLast(4),
            expectedText = expectedText,
            imageUri = imageUri,
            autoSend = autoSend,
            armedAtElapsedRealtime = SystemClock.elapsedRealtime(),
        )
        persist(armedTest)
        timeoutJob?.cancel()
        timeoutJob = scope.launch {
            delay(SESSION_TIMEOUT_MS)
            if (armedTest != null) {
                finish(
                    state = AutomationState.FAILED,
                    detail = "测试会话已超过 5 分钟，请重新开始",
                )
            }
        }
        update(
            state = AutomationState.OPENING_WHATSAPP,
            detail = if (autoSend) "正在打开 WhatsApp 并准备测试图片" else "正在打开测试会话",
        )
    }

    fun armTaskItem(
        context: Context,
        taskItemId: String,
        phone: String,
        expectedText: String,
        imageUri: Uri,
        onFinish: AutomationFinishCallback,
    ) {
        initialize(context)
        finishCallback = onFinish
        armedTest = ArmedTest(
            taskItemId = taskItemId,
            phone = phone,
            phoneSuffix = phone.takeLast(4),
            expectedText = expectedText,
            imageUri = imageUri,
            autoSend = true,
            armedAtElapsedRealtime = SystemClock.elapsedRealtime(),
        )
        persist(armedTest)
        timeoutJob?.cancel()
        timeoutJob = scope.launch {
            delay(SESSION_TIMEOUT_MS)
            if (armedTest?.taskItemId == taskItemId) {
                finish(
                    state = AutomationState.FAILED,
                    detail = "任务单条发送已超过 5 分钟",
                )
            }
        }
        update(
            state = AutomationState.OPENING_WHATSAPP,
            detail = "正在打开 WhatsApp 发送任务号码 ${phone.takeLast(4)}",
        )
    }

    fun activeTest(): ArmedTest? {
        val current = armedTest ?: restore() ?: return null
        val age = SystemClock.elapsedRealtime() - current.armedAtElapsedRealtime
        if (age > SESSION_TIMEOUT_MS) {
            finish(
                state = AutomationState.FAILED,
                detail = "测试会话已超过 5 分钟，请重新开始",
            )
            return null
        }
        return current
    }

    fun update(state: AutomationState, detail: String) {
        mutableSnapshot.value = AutomationSnapshot(state = state, detail = detail)
    }

    fun finish(state: AutomationState, detail: String) {
        val completedTest = armedTest
        val callback = finishCallback
        timeoutJob?.cancel()
        timeoutJob = null
        armedTest = null
        clearPersisted()
        finishCallback = null
        mutableSnapshot.value = AutomationSnapshot(state = state, detail = detail)
        if (completedTest != null && callback != null) {
            callback(completedTest, state, detail)
        }
    }

    fun cancel() {
        finish(
            state = AutomationState.CANCELLED,
            detail = "测试已停止，不会继续执行",
        )
    }

    fun reset() {
        timeoutJob?.cancel()
        timeoutJob = null
        armedTest = null
        clearPersisted()
        mutableSnapshot.value = AutomationSnapshot()
    }

    private fun persist(test: ArmedTest?) {
        val context = appContext ?: return
        if (test == null) return
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_TASK_ITEM_ID, test.taskItemId)
            .putString(KEY_PHONE, test.phone)
            .putString(KEY_EXPECTED_TEXT, test.expectedText)
            .putString(KEY_IMAGE_URI, test.imageUri?.toString())
            .putBoolean(KEY_AUTO_SEND, test.autoSend)
            .putLong(KEY_ARMED_AT, test.armedAtElapsedRealtime)
            .apply()
    }

    private fun restore(): ArmedTest? {
        val context = appContext ?: return null
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val phone = prefs.getString(KEY_PHONE, null) ?: return null
        val expectedText = prefs.getString(KEY_EXPECTED_TEXT, null) ?: return null
        val armedAt = prefs.getLong(KEY_ARMED_AT, 0L).takeIf { it > 0L } ?: return null
        val restored = ArmedTest(
            taskItemId = prefs.getString(KEY_TASK_ITEM_ID, null),
            phone = phone,
            phoneSuffix = phone.takeLast(4),
            expectedText = expectedText,
            imageUri = prefs.getString(KEY_IMAGE_URI, null)?.let(Uri::parse),
            autoSend = prefs.getBoolean(KEY_AUTO_SEND, false),
            armedAtElapsedRealtime = armedAt,
        )
        armedTest = restored
        return restored
    }

    private fun clearPersisted() {
        appContext
            ?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            ?.edit()
            ?.clear()
            ?.apply()
    }
}
