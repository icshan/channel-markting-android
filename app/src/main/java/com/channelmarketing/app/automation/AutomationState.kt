package com.channelmarketing.app.automation

enum class AutomationState {
    IDLE,
    PREPARING,
    OPENING_WHATSAPP,
    SELECTING_TARGET,
    CONFIRMING_UNKNOWN_CONTACT,
    MEDIA_PREVIEW,
    SENDING,
    VERIFYING,
    SENT,
    INVALID_NUMBER,
    CANCELLED,
    FAILED,
}
