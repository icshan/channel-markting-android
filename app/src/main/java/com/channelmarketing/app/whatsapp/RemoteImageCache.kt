package com.channelmarketing.app.whatsapp

import android.content.Context
import android.net.Uri
import androidx.core.content.FileProvider
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

object RemoteImageCache {
    fun download(context: Context, imageUrl: String, itemId: String): Uri {
        val directory = File(context.cacheDir, "automation-test").apply { mkdirs() }
        val file = File(directory, "task-$itemId.jpg")
        val connection = (URL(imageUrl).openConnection() as HttpURLConnection).apply {
            connectTimeout = 10_000
            readTimeout = 20_000
            requestMethod = "GET"
        }
        connection.inputStream.use { input ->
            file.outputStream().use { output -> input.copyTo(output) }
        }
        return FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            file,
        )
    }
}
