package com.authflow.ai.model.enums;

public enum AuthorizationStatus {
    DRAFT,
    SUBMITTED,
    AI_VALIDATION,
    DOCUMENT_VERIFICATION,
    READY_FOR_REVIEW,
    UNDER_REVIEW,
    ADDITIONAL_INFORMATION_REQUIRED,
    RESUBMITTED,
    APPROVED,
    DENIED,
    SCHEDULED,
    COMPLETED,
    APPEALED
}
