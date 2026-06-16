package com.channelmarketing.app.automation

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.graphics.Rect
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.channelmarketing.app.whatsapp.WhatsAppLauncher

class WhatsAppAccessibilityService : AccessibilityService() {
    private val handler = Handler(Looper.getMainLooper())
    private var lastActionKey: String? = null
    private var lastActionAt: Long = 0L
    private var lastVerifiedChatShareKey: String? = null
    private val watchdog = object : Runnable {
        override fun run() {
            val activeTest = AutomationSession.activeTest()
            val root = rootInActiveWindow
            if (activeTest != null && root?.packageName?.toString() == WHATSAPP_PACKAGE) {
                Log.d(TAG, "watchdog package=${root.packageName} phoneSuffix=${activeTest.phoneSuffix}")
                handleScreen(activeTest, root)
            }
            handler.postDelayed(this, WATCHDOG_INTERVAL_MS)
        }
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        AutomationSession.initialize(applicationContext)
        Log.i(TAG, "Accessibility service connected")
        handler.removeCallbacks(watchdog)
        handler.postDelayed(watchdog, WATCHDOG_INTERVAL_MS)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val activeTest = AutomationSession.activeTest() ?: return
        val packageName = event?.packageName?.toString() ?: return
        if (packageName != WHATSAPP_PACKAGE) return
        val root = rootInActiveWindow ?: return

        Log.d(
            TAG,
            "event=${event.eventType} class=${event.className} phoneSuffix=${activeTest.phoneSuffix}",
        )

        if (!activeTest.autoSend) return
        handler.removeCallbacksAndMessages(null)
        handler.postDelayed(
            {
                val currentTest = AutomationSession.activeTest() ?: return@postDelayed
                if (currentTest.armedAtElapsedRealtime != activeTest.armedAtElapsedRealtime) {
                    return@postDelayed
                }
                handleScreen(currentTest, rootInActiveWindow ?: return@postDelayed)
            },
            ACTION_SETTLE_DELAY_MS,
        )
    }

    override fun onInterrupt() {
        Log.w(TAG, "Accessibility service interrupted")
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    private fun handleScreen(test: ArmedTest, root: AccessibilityNodeInfo) {
        Log.d(TAG, "handleScreen state=${AutomationSession.snapshot.value.state} phoneSuffix=${test.phoneSuffix}")
        if (handleConnectionError(root)) return
        if (handleAccountRestricted(root)) return
        if (handleInvalidNumber(root)) return
        if (handleContactInfo(root, test)) return
        if (handleUnknownContact(root, test)) return
        if (handleVerifiedConversation(root, test)) return
        if (handleMediaPreview(root, test)) return
        if (handleTargetPicker(root, test)) return
        handleSentMessage(root, test)
    }

    private fun handleConnectionError(root: AccessibilityNodeInfo): Boolean {
        val message = findById(root, "android:id/message") ?: return false
        val text = message.text?.toString().orEmpty()
        val isConnectionError = listOf(
            "无法连接",
            "稍后重试",
            "couldn't connect",
            "could not connect",
            "try again later",
        ).any { text.contains(it, ignoreCase = true) }
        if (!isConnectionError) return false

        findById(root, "android:id/button1")?.performAction(AccessibilityNodeInfo.ACTION_CLICK)
        AutomationSession.finish(
            state = AutomationState.FAILED,
            detail = "WhatsApp 无法连接，请稍后重试",
        )
        return true
    }

    private fun handleAccountRestricted(root: AccessibilityNodeInfo): Boolean {
        val restricted = findFirst(root) { node ->
            val text = node.text?.toString().orEmpty()
            text.contains("账户受到限制") ||
                text.contains("无法发起新聊天") ||
                text.contains("account is restricted", ignoreCase = true) ||
                text.contains("can't start new chats", ignoreCase = true) ||
                text.contains("cannot start new chats", ignoreCase = true)
        } ?: return false

        AutomationSession.finish(
            state = AutomationState.FAILED,
            detail = restricted.text?.toString()
                ?.takeIf { it.isNotBlank() }
                ?: "WhatsApp 账号受限，无法发起新聊天",
        )
        return true
    }

    private fun handleInvalidNumber(root: AccessibilityNodeInfo): Boolean {
        val message = findById(root, "android:id/message") ?: return false
        val text = message.text?.toString().orEmpty()
        if (!text.contains("WhatsApp", ignoreCase = true)) return false
        if (!text.contains("没有") && !text.contains("not", ignoreCase = true)) return false

        AutomationSession.finish(
            state = AutomationState.INVALID_NUMBER,
            detail = "该测试号码没有 WhatsApp 账号",
        )
        return true
    }

    private fun handleContactInfo(root: AccessibilityNodeInfo, test: ArmedTest): Boolean {
        if (findById(root, "$WHATSAPP_PACKAGE:id/contact_details_card") == null) return false
        val header = findById(root, "$WHATSAPP_PACKAGE:id/header_placeholder")
        if (!phoneMatches(header?.contentDescription?.toString(), test.phone)) return false

        AutomationSession.finish(
            state = AutomationState.FAILED,
            detail = "WhatsApp 进入了联系人详情页，已停止本次发送以避免误触",
        )
        return true
    }

    private fun handleUnknownContact(root: AccessibilityNodeInfo, test: ArmedTest): Boolean {
        val identifier = findById(
            root,
            "$WHATSAPP_PACKAGE:id/start_chat_context_identifier",
        ) ?: return false
        if (!phoneMatches(identifier.text?.toString(), test.phone)) {
            AutomationSession.finish(
                state = AutomationState.FAILED,
                detail = "WhatsApp 显示的号码与测试号码不一致，已停止",
            )
            return true
        }

        val continueButton = findById(root, "$WHATSAPP_PACKAGE:id/primary_button") ?: return true
        AutomationSession.update(
            state = AutomationState.CONFIRMING_UNKNOWN_CONTACT,
            detail = "已核对陌生联系人号码，正在继续",
        )
        performOnce("confirm-${test.phoneSuffix}") {
            continueButton.performAction(AccessibilityNodeInfo.ACTION_CLICK)
        }
        return true
    }

    private fun handleVerifiedConversation(root: AccessibilityNodeInfo, test: ArmedTest): Boolean {
        val contactName = findById(root, "$WHATSAPP_PACKAGE:id/conversation_contact_name")
            ?: return false
        if (!phoneMatches(contactName.text?.toString(), test.phone) &&
            !phoneMatches(contactName.contentDescription?.toString(), test.phone)
        ) {
            return false
        }

        val imageUri = test.imageUri ?: return false
        val shareKey = test.taskItemId ?: test.armedAtElapsedRealtime.toString()
        if (lastVerifiedChatShareKey == shareKey) return false

        AutomationSession.update(
            state = AutomationState.SELECTING_TARGET,
            detail = "已进入并核对陌生号码聊天，正在打开图片预览",
        )
        lastVerifiedChatShareKey = shareKey
        WhatsAppLauncher.openImageShare(
            context = applicationContext,
            phone = test.phone,
            message = test.expectedText,
            imageUri = imageUri,
        )
        return true
    }

    private fun handleTargetPicker(root: AccessibilityNodeInfo, test: ArmedTest): Boolean {
        val targetRadio = findFirst(root) { node ->
            val className = node.className?.toString().orEmpty()
            className.endsWith("RadioButton") &&
                phoneMatches(node.contentDescription?.toString(), test.phone)
        }
        if (targetRadio != null) {
            if (targetRadio.isChecked) {
                val pickerSendButton = findPickerSendButton(root) ?: return true
                AutomationSession.update(
                    state = AutomationState.SELECTING_TARGET,
                    detail = "已选择目标号码，正在进入发送预览",
                )
                performOnce("picker-send-${test.phoneSuffix}") {
                    pickerSendButton.performAction(AccessibilityNodeInfo.ACTION_CLICK) ||
                        tapNodeCenter(pickerSendButton)
                }
                return true
            }

            AutomationSession.update(
                state = AutomationState.SELECTING_TARGET,
                detail = "正在选择已核对的测试号码",
            )
            performOnce("target-radio-${test.phoneSuffix}") {
                targetRadio.performAction(AccessibilityNodeInfo.ACTION_CLICK) ||
                    (findClickableAncestor(targetRadio)?.performAction(AccessibilityNodeInfo.ACTION_CLICK) == true) ||
                    tapNodeCenter(targetRadio)
            }
            return true
        }

        if (!isTargetPickerScreen(root)) return false

        val targetLabel = findFirst(root) { node ->
            phoneMatches(node.text?.toString(), test.phone)
        } ?: return false
        val target = findClickableAncestor(targetLabel) ?: findClickableRow(root, targetLabel) ?: return false

        AutomationSession.update(
            state = AutomationState.SELECTING_TARGET,
            detail = "正在选择已核对的测试号码",
        )
        performOnce("target-${test.phoneSuffix}") {
            target.performAction(AccessibilityNodeInfo.ACTION_CLICK) || tapNodeCenter(target)
        }
        return true
    }

    private fun handleMediaPreview(root: AccessibilityNodeInfo, test: ArmedTest): Boolean {
        if (!isMediaPreviewScreen(root)) return false
        val sendButton = findMediaPreviewSendButton(root) ?: return false
        val caption = findById(root, "$WHATSAPP_PACKAGE:id/caption")

        AutomationSession.update(
            state = AutomationState.MEDIA_PREVIEW,
            detail = "测试图片已进入预览，正在核对配文",
        )
        if (caption != null && caption.text?.toString() != test.expectedText) {
            val arguments = Bundle().apply {
                putCharSequence(
                    AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                    test.expectedText,
                )
            }
            caption.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, arguments)
            return true
        }

        AutomationSession.update(
            state = AutomationState.SENDING,
            detail = "号码、图片和配文已核对，正在发送测试消息",
        )
        performOnce("send-${test.phoneSuffix}") {
            sendButton.performAction(AccessibilityNodeInfo.ACTION_CLICK)
        }
        return true
    }

    private fun findMediaPreviewSendButton(root: AccessibilityNodeInfo): AccessibilityNodeInfo? =
        findById(root, "$WHATSAPP_PACKAGE:id/send_media_btn")
            ?: findFirst(root) { node ->
                if (!node.isClickable) return@findFirst false
                val id = node.viewIdResourceName?.toString().orEmpty()
                val description = node.contentDescription?.toString().orEmpty()
                if (id != "$WHATSAPP_PACKAGE:id/send" &&
                    !description.contains("发送") &&
                    !description.contains("send", ignoreCase = true)
                ) {
                    return@findFirst false
                }
                val bounds = Rect()
                node.getBoundsInScreen(bounds)
                val rootBounds = rootBounds(root)
                bounds.centerX() > rootBounds.width() * 0.75 &&
                    bounds.centerY() > rootBounds.height() * 0.75
            }

    private fun isMediaPreviewScreen(root: AccessibilityNodeInfo): Boolean =
        findById(root, "$WHATSAPP_PACKAGE:id/media_composer_layout") != null ||
            findById(root, "$WHATSAPP_PACKAGE:id/media_preview_view") != null ||
            findById(root, "$WHATSAPP_PACKAGE:id/caption") != null

    private fun handleSentMessage(root: AccessibilityNodeInfo, test: ArmedTest): Boolean {
        val captionNodes = root.findAccessibilityNodeInfosByViewId(
            "$WHATSAPP_PACKAGE:id/caption",
        )
        val matchingCaption = captionNodes.lastOrNull {
            it.text?.toString() == test.expectedText
        } ?: return false

        val bubble = findAncestorContainingId(
            matchingCaption,
            "$WHATSAPP_PACKAGE:id/status",
        ) ?: return false
        val status = findById(bubble, "$WHATSAPP_PACKAGE:id/status") ?: return false
        val description = status.contentDescription?.toString().orEmpty()
        val sent = listOf("已发送", "已送达", "已读", "sent", "delivered", "read")
            .any { description.contains(it, ignoreCase = true) }
        if (!sent) {
            AutomationSession.update(
                state = AutomationState.VERIFYING,
                detail = "测试消息已出现，正在等待发送状态",
            )
            return true
        }

        AutomationSession.finish(
            state = AutomationState.SENT,
            detail = "自动测试发送成功，WhatsApp 状态：$description",
        )
        return true
    }

    private fun phoneMatches(value: String?, expected: String): Boolean {
        val actualDigits = value.orEmpty().filter(Char::isDigit)
        val expectedDigits = expected.filter(Char::isDigit)
        return actualDigits == expectedDigits ||
            (actualDigits.length >= 8 && actualDigits.takeLast(8) == expectedDigits.takeLast(8))
    }

    private fun performOnce(key: String, action: () -> Boolean) {
        val now = android.os.SystemClock.elapsedRealtime()
        if (key == lastActionKey && now - lastActionAt < ACTION_DEBOUNCE_MS) return
        if (action()) {
            lastActionKey = key
            lastActionAt = now
        }
    }

    private fun findById(root: AccessibilityNodeInfo, id: String): AccessibilityNodeInfo? =
        root.findAccessibilityNodeInfosByViewId(id).firstOrNull()

    private fun findFirst(
        node: AccessibilityNodeInfo,
        predicate: (AccessibilityNodeInfo) -> Boolean,
    ): AccessibilityNodeInfo? {
        if (predicate(node)) return node
        for (index in 0 until node.childCount) {
            val child = node.getChild(index) ?: continue
            val result = findFirst(child, predicate)
            if (result != null) return result
        }
        return null
    }

    private fun findAncestorContainingId(
        node: AccessibilityNodeInfo,
        id: String,
    ): AccessibilityNodeInfo? {
        var current: AccessibilityNodeInfo? = node
        repeat(6) {
            val candidate = current ?: return null
            if (candidate.findAccessibilityNodeInfosByViewId(id).isNotEmpty()) {
                return candidate
            }
            current = candidate.parent
        }
        return null
    }

    private fun findClickableAncestor(node: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        var current: AccessibilityNodeInfo? = node
        repeat(5) {
            val candidate = current ?: return null
            if (candidate.isClickable) return candidate
            current = candidate.parent
        }
        return null
    }

    private fun findClickableRow(
        root: AccessibilityNodeInfo,
        label: AccessibilityNodeInfo,
    ): AccessibilityNodeInfo? {
        val labelBounds = Rect()
        label.getBoundsInScreen(labelBounds)
        return findFirst(root) { node ->
            if (!node.isClickable) return@findFirst false
            val bounds = Rect()
            node.getBoundsInScreen(bounds)
            bounds.left <= labelBounds.left &&
                bounds.right >= labelBounds.right &&
                bounds.top <= labelBounds.top &&
                bounds.bottom >= labelBounds.bottom
        }
    }

    private fun findPickerSendButton(root: AccessibilityNodeInfo): AccessibilityNodeInfo? =
        findFirst(root) { node ->
            if (!node.isClickable) return@findFirst false
            val description = node.contentDescription?.toString().orEmpty()
            if (!description.contains("发送") && !description.contains("send", ignoreCase = true)) {
                return@findFirst false
            }
            val bounds = Rect()
            node.getBoundsInScreen(bounds)
            bounds.centerY() > rootBounds(root).height() * 0.75
        }

    private fun isTargetPickerScreen(root: AccessibilityNodeInfo): Boolean =
        findFirst(root) { node ->
            val className = node.className?.toString().orEmpty()
            className.endsWith("RadioButton")
        } != null

    private fun tapNodeCenter(node: AccessibilityNodeInfo): Boolean {
        val bounds = Rect()
        node.getBoundsInScreen(bounds)
        if (bounds.isEmpty) return false
        return tap(bounds.centerX().toFloat(), bounds.centerY().toFloat())
    }

    private fun tap(x: Float, y: Float): Boolean {
        val path = Path().apply { moveTo(x, y) }
        return dispatchGesture(
            GestureDescription.Builder()
                .addStroke(GestureDescription.StrokeDescription(path, 0, 80))
                .build(),
            null,
            null,
        )
    }

    private fun rootBounds(root: AccessibilityNodeInfo): Rect {
        val bounds = Rect()
        root.getBoundsInScreen(bounds)
        return bounds
    }

    companion object {
        private const val TAG = "WhatsAppAutomation"
        private const val WHATSAPP_PACKAGE = "com.whatsapp"
        private const val ACTION_SETTLE_DELAY_MS = 350L
        private const val ACTION_DEBOUNCE_MS = 2_000L
        private const val WATCHDOG_INTERVAL_MS = 1_000L
    }
}
