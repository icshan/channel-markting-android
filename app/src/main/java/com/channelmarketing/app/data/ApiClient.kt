package com.channelmarketing.app.data

import com.channelmarketing.app.BuildConfig
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

class ApiClient(
    private val sessionStore: SessionStore,
    private val baseUrl: String = BuildConfig.API_BASE_URL,
) {
    suspend fun get(path: String): JSONObject = request(method = "GET", path = path)

    suspend fun post(path: String, body: JSONObject): JSONObject =
        request(method = "POST", path = path, body = body)

    private suspend fun request(
        method: String,
        path: String,
        body: JSONObject? = null,
    ): JSONObject = withContext(Dispatchers.IO) {
        val connection = (URL(baseUrl.trimEnd('/') + path).openConnection() as HttpURLConnection)
            .apply {
                requestMethod = method
                connectTimeout = 10_000
                readTimeout = 15_000
                setRequestProperty("accept", "application/json")
                sessionStore.token()?.let { setRequestProperty("authorization", "Bearer $it") }
                if (body != null) {
                    doOutput = true
                    setRequestProperty("content-type", "application/json")
                }
            }
        if (body != null) {
            connection.outputStream.use { it.write(body.toString().toByteArray()) }
        }

        val status = connection.responseCode
        val raw = (if (status in 200..299) connection.inputStream else connection.errorStream)
            ?.bufferedReader()
            ?.use { it.readText() }
            .orEmpty()
        if (status !in 200..299) {
            val message = runCatching { JSONObject(raw).optString("error") }.getOrNull()
            error(message?.takeIf { it.isNotBlank() } ?: "HTTP $status")
        }
        if (raw.isBlank()) JSONObject() else JSONObject(raw)
    }
}

