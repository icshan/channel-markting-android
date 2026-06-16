package com.channelmarketing.app.automation

import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import org.json.JSONObject

object EvidenceSigner {
    fun sign(input: Map<String, Any?>, secret: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        val digest = mac.doFinal(stableStringify(input).toByteArray(Charsets.UTF_8))
        return "hmac-sha256=" + digest.joinToString("") { "%02x".format(it) }
    }

    fun stableStringify(value: Any?): String =
        when (value) {
            null -> "null"
            is String -> JSONObject.quote(value)
            is Number, is Boolean -> value.toString()
            is Map<*, *> -> value.entries
                .map { it.key.toString() to it.value }
                .sortedBy { it.first }
                .joinToString(prefix = "{", postfix = "}") { (key, nested) ->
                    "${JSONObject.quote(key)}:${stableStringify(nested)}"
                }
            is Iterable<*> -> value.joinToString(prefix = "[", postfix = "]") { stableStringify(it) }
            else -> JSONObject.quote(value.toString())
        }
}
