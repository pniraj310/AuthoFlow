package com.authflow.ai.workflow;

import com.authflow.ai.model.enums.AuthorizationStatus;
import com.authflow.ai.model.enums.UserRole;
import org.springframework.stereotype.Component;

import java.util.*;

/**
 * AuthFlow AI - Prior Authorization State Machine
 * Enforces strict enterprise medical workflow transitions and role authorizations.
 */
@Component
public class WorkflowStateMachine {

    private static final Map<AuthorizationStatus, Set<AuthorizationStatus>> VALID_TRANSITIONS = new EnumMap<>(AuthorizationStatus.class);
    private static final Map<AuthorizationStatus, Set<UserRole>> PERMITTED_ROLE_ACTIONS = new EnumMap<>(AuthorizationStatus.class);

    static {
        // DRAFT -> SUBMITTED
        VALID_TRANSITIONS.put(AuthorizationStatus.DRAFT, Set.of(AuthorizationStatus.SUBMITTED));
        PERMITTED_ROLE_ACTIONS.put(AuthorizationStatus.DRAFT, Set.of(UserRole.DOCTOR, UserRole.HOSPITAL_STAFF, UserRole.ADMIN));

        // SUBMITTED -> AI_VALIDATION
        VALID_TRANSITIONS.put(AuthorizationStatus.SUBMITTED, Set.of(AuthorizationStatus.AI_VALIDATION, AuthorizationStatus.DOCUMENT_VERIFICATION));

        // AI_VALIDATION -> DOCUMENT_VERIFICATION, READY_FOR_REVIEW
        VALID_TRANSITIONS.put(AuthorizationStatus.AI_VALIDATION, Set.of(
            AuthorizationStatus.DOCUMENT_VERIFICATION, 
            AuthorizationStatus.READY_FOR_REVIEW,
            AuthorizationStatus.ADDITIONAL_INFORMATION_REQUIRED
        ));

        // DOCUMENT_VERIFICATION -> READY_FOR_REVIEW, ADDITIONAL_INFORMATION_REQUIRED
        VALID_TRANSITIONS.put(AuthorizationStatus.DOCUMENT_VERIFICATION, Set.of(
            AuthorizationStatus.READY_FOR_REVIEW, 
            AuthorizationStatus.ADDITIONAL_INFORMATION_REQUIRED
        ));

        // READY_FOR_REVIEW -> UNDER_REVIEW
        VALID_TRANSITIONS.put(AuthorizationStatus.READY_FOR_REVIEW, Set.of(AuthorizationStatus.UNDER_REVIEW));

        // UNDER_REVIEW -> APPROVED, DENIED, ADDITIONAL_INFORMATION_REQUIRED
        VALID_TRANSITIONS.put(AuthorizationStatus.UNDER_REVIEW, Set.of(
            AuthorizationStatus.APPROVED, 
            AuthorizationStatus.DENIED, 
            AuthorizationStatus.ADDITIONAL_INFORMATION_REQUIRED
        ));

        // ADDITIONAL_INFORMATION_REQUIRED -> RESUBMITTED
        VALID_TRANSITIONS.put(AuthorizationStatus.ADDITIONAL_INFORMATION_REQUIRED, Set.of(AuthorizationStatus.RESUBMITTED));

        // RESUBMITTED -> AI_VALIDATION, UNDER_REVIEW
        VALID_TRANSITIONS.put(AuthorizationStatus.RESUBMITTED, Set.of(
            AuthorizationStatus.AI_VALIDATION, 
            AuthorizationStatus.UNDER_REVIEW
        ));

        // APPROVED -> SCHEDULED, COMPLETED
        VALID_TRANSITIONS.put(AuthorizationStatus.APPROVED, Set.of(AuthorizationStatus.SCHEDULED, AuthorizationStatus.COMPLETED));

        // SCHEDULED -> COMPLETED
        VALID_TRANSITIONS.put(AuthorizationStatus.SCHEDULED, Set.of(AuthorizationStatus.COMPLETED));

        // DENIED -> APPEALED
        VALID_TRANSITIONS.put(AuthorizationStatus.DENIED, Set.of(AuthorizationStatus.APPEALED));

        // APPEALED -> UNDER_REVIEW
        VALID_TRANSITIONS.put(AuthorizationStatus.APPEALED, Set.of(AuthorizationStatus.UNDER_REVIEW));

        // Terminal states
        VALID_TRANSITIONS.put(AuthorizationStatus.COMPLETED, Collections.emptySet());
    }

    public boolean isValidTransition(AuthorizationStatus from, AuthorizationStatus to) {
        if (from == null || to == null) return false;
        Set<AuthorizationStatus> validTargets = VALID_TRANSITIONS.get(from);
        return validTargets != null && validTargets.contains(to);
    }

    public boolean canRoleTriggerTransition(UserRole role, AuthorizationStatus targetStatus) {
        if (role == UserRole.ADMIN) return true;

        switch (targetStatus) {
            case SUBMITTED:
            case RESUBMITTED:
                return role == UserRole.DOCTOR || role == UserRole.HOSPITAL_STAFF;
            case UNDER_REVIEW:
            case APPROVED:
            case DENIED:
            case ADDITIONAL_INFORMATION_REQUIRED:
                return role == UserRole.INSURANCE_REVIEWER;
            case SCHEDULED:
            case COMPLETED:
                return role == UserRole.HOSPITAL_STAFF || role == UserRole.DOCTOR;
            case APPEALED:
                return role == UserRole.DOCTOR || role == UserRole.PATIENT;
            default:
                return true;
        }
    }
}
