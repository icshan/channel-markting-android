package com.channelmarketing.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

class AuthRepository(
    private val apiClient: ApiClient,
    private val sessionStore: SessionStore,
) {
    fun hasToken(): Boolean = sessionStore.token() != null

    suspend fun login(username: String, password: String) {
        auth("/auth/login", username, password)
    }

    suspend fun register(username: String, password: String) {
        auth("/auth/register", username, password)
    }

    fun logout() {
        sessionStore.clear()
    }

    suspend fun logoutRemote() {
        runCatching { apiClient.post("/auth/logout", JSONObject()) }
        sessionStore.clear()
    }

    private suspend fun auth(path: String, username: String, password: String) {
        withContext(Dispatchers.IO) {
            val response = apiClient.post(
                path,
                JSONObject()
                    .put("username", username)
                    .put("password", password),
            )
            sessionStore.saveToken(response.getJSONObject("data").getString("token"))
        }
    }
}
