package com.channelmarketing.app.whatsapp

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.net.Uri
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream

object TestImageFactory {
    private const val IMAGE_SIZE = 1080

    fun create(context: Context): Uri {
        val directory = File(context.cacheDir, "automation-test").apply { mkdirs() }
        val file = File(directory, "channel-marketing-test.png")
        val bitmap = Bitmap.createBitmap(IMAGE_SIZE, IMAGE_SIZE, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)

        canvas.drawColor(Color.rgb(18, 107, 91))
        val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = 82f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
        }
        val bodyPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = 44f
            textAlign = Paint.Align.CENTER
        }

        canvas.drawText("CHANNEL MARKETING", IMAGE_SIZE / 2f, 440f, titlePaint)
        canvas.drawText("AUTOMATION TEST", IMAGE_SIZE / 2f, 550f, titlePaint)
        canvas.drawText("No points are awarded", IMAGE_SIZE / 2f, 650f, bodyPaint)

        FileOutputStream(file).use { output ->
            check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, output)) {
                "Unable to create the test image."
            }
        }
        bitmap.recycle()

        return FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            file,
        )
    }
}
