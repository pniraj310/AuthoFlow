package com.authflow.ai.service;

import com.authflow.ai.model.AuditLog;
import com.authflow.ai.repository.AuditLogRepository;
import org.springframework.stereotype.Service;
import java.util.UUID;

@Service
public class AuditService {
    private final AuditLogRepository auditLogRepository;

    public AuditService(AuditLogRepository auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    public void log(UUID actorId, UUID targetUserId, String action, String entityType, UUID entityId, String details, String reason, String ipAddress) {
        AuditLog entry = new AuditLog();
        entry.setUserId(actorId);
        entry.setTargetUserId(targetUserId);
        entry.setAction(action);
        entry.setEntityType(entityType);
        entry.setEntityId(entityId);
        entry.setDetails(details);
        entry.setReason(reason);
        entry.setIpAddress(ipAddress);
        auditLogRepository.save(entry);
    }
}
