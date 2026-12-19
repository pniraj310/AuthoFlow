package com.authflow.ai.controller;

import com.authflow.ai.dto.AuthDtos.*;
import com.authflow.ai.repository.AuditLogRepository;
import com.authflow.ai.security.UserPrincipal;
import com.authflow.ai.service.RolePermissionService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminRoleController {
    private final RolePermissionService rolePermissionService;
    private final AuditLogRepository auditLogRepository;

    public AdminRoleController(RolePermissionService rolePermissionService, AuditLogRepository auditLogRepository) {
        this.rolePermissionService = rolePermissionService;
        this.auditLogRepository = auditLogRepository;
    }

    @GetMapping("/roles")
    public ResponseEntity<List<RoleDto>> listRoles() {
        return ResponseEntity.ok(rolePermissionService.listRoles());
    }

    @PostMapping("/roles")
    public ResponseEntity<RoleDto> createRole(
        @Valid @RequestBody CreateRoleRequest request,
        @AuthenticationPrincipal UserPrincipal principal,
        HttpServletRequest httpReq
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(rolePermissionService.createRole(request, principal.getId(), httpReq.getRemoteAddr()));
    }

    @PutMapping("/roles/{id}/permissions")
    public ResponseEntity<RoleDto> updateRolePermissions(
        @PathVariable UUID id,
        @Valid @RequestBody UpdateRolePermissionsRequest request,
        @AuthenticationPrincipal UserPrincipal principal,
        HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(
            rolePermissionService.updateRolePermissions(id, request, principal.getId(), httpReq.getRemoteAddr())
        );
    }

    @GetMapping("/permissions")
    public ResponseEntity<List<PermissionDto>> listPermissions() {
        return ResponseEntity.ok(rolePermissionService.listPermissions());
    }

    @GetMapping("/audit-logs")
    public ResponseEntity<?> listAuditLogs(
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "50") int size
    ) {
        return ResponseEntity.ok(
            auditLogRepository.findAll(PageRequest.of(Math.max(page, 0), Math.min(size, 100), Sort.by(Sort.Direction.DESC, "timestamp")))
        );
    }
}
