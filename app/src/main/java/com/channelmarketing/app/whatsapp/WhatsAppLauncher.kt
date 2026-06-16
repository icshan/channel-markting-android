package com.channelmarketing.app.whatsapp

import android.content.Context
import android.content.Intent
import android.net.Uri

object WhatsAppLauncher {
    private const val WHATSAPP_PACKAGE = "com.whatsapp"

    fun openPrefilledChat(
        context: Context,
        phone: String,
        message: String,
    ) {
        val phoneDigits = phone.toWhatsAppPhoneDigits()
        val uri = Uri.parse(
            "https://wa.me/$phoneDigits?text=${Uri.encode(message)}",
        )
        val intent = Intent(Intent.ACTION_VIEW, uri).apply {
            setPackage(WHATSAPP_PACKAGE)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }

    fun openImageShare(
        context: Context,
        phone: String,
        message: String,
        imageUri: Uri,
    ) {
        val phoneDigits = phone.toWhatsAppPhoneDigits()
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "image/*"
            setPackage(WHATSAPP_PACKAGE)
            putExtra(Intent.EXTRA_STREAM, imageUri)
            putExtra(Intent.EXTRA_TEXT, message)
            putExtra("jid", "$phoneDigits@s.whatsapp.net")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            clipData = android.content.ClipData.newRawUri("automation-test-image", imageUri)
        }
        context.startActivity(intent)
    }

    private fun String.toWhatsAppPhoneDigits(): String = filter(Char::isDigit)
}
