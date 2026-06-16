package com.channelmarketing.app.device

import android.Manifest
import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.view.accessibility.AccessibilityManager
import androidx.core.content.ContextCompat
import com.channelmarketing.app.automation.WhatsAppAccessibilityService

data class ReadinessSnapshot(
    val whatsAppInstalled: Boolean,
    val accessibilityEnabled: Boolean,
    val overlayAllowed: Boolean,
    val notificationsAllowed: Boolean,
) {
    val canRunTest: Boolean
        get() = whatsAppInstalled && accessibilityEnabled
}

object DeviceReadiness {
    private const val WHATSAPP_PACKAGE = "com.whatsapp"

    fun inspect(context: Context): ReadinessSnapshot =
        ReadinessSnapshot(
            whatsAppInstalled = isPackageInstalled(context, WHATSAPP_PACKAGE),
            accessibilityEnabled = isAccessibilityServiceEnabled(context),
            overlayAllowed = Settings.canDrawOverlays(context),
            notificationsAllowed = notificationsAllowed(context),
        )

    private fun isPackageInstalled(context: Context, packageName: String): Boolean =
        runCatching {
            context.packageManager.getPackageInfo(packageName, 0)
        }.isSuccess

    private fun isAccessibilityServiceEnabled(context: Context): Boolean {
        val manager = context.getSystemService(AccessibilityManager::class.java)
        return manager
            .getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
            .any { service ->
                service.resolveInfo.serviceInfo.packageName == context.packageName &&
                    service.resolveInfo.serviceInfo.name == WhatsAppAccessibilityService::class.java.name
            }
    }

    private fun notificationsAllowed(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS,
        ) == PackageManager.PERMISSION_GRANTED
    }
}

