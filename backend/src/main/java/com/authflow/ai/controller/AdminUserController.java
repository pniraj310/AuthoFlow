package com.authflow.ai.controller;

import com.authflow.ai.dto.AuthDtos.*;
import com.authflow.ai.model.AccountStatus;
import com.authflow.ai.security.UserPrincipal;
import com.authflow.ai.service.UserManagementService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/admin/users")
@PreAuthorize("hasRole('ADMIN')")
public class AdminUserController {
    private final UserManagementService userManagementService;

    public AdminUserController(UserManagementService userManagementService) {
        this.userManagementService = userManagementService;
    }

    @GetMapping
    public ResponseEntity<Page<UserDto>> listUsers(
        @RequestParam(required = false) String search,
        @RequestParam(required = false) String role,
        @RequestParam(required = false) AccountStatus status,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size,
        @RequestParam(defaultValue = "createdAt") String sortBy,
        @RequestParam(defaultValue = "desc") String sortDir
    ) {
        return ResponseEntity.ok(userManagementService.listUsers(search, role, status, page, size, sortBy, sortDir));
    }

    @GetMapping("/{id}")
    public ResponseEntity<UserDto> getUser(@PathVariable UUID id) {
        return ResponseEntity.ok(userManagementService.getUser(id));
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createUser(
        @Valid @RequestBody AdminCreateUserRequest request,
        @AuthenticationPrincipal UserPrincipal principal,
        HttpServletRequest httpReq
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(userManagementService.createInvitedUser(request, principal.getId(), httpReq.getRemoteAddr()));
    }

    @PutMapping("/{id}")
    public ResponseEntity<UserDto> updateUser(
        @PathVariable UUID id,
        @Valid @RequestBody UpdateUserRequest request,
        @AuthenticationPrincipal UserPrincipal principal,
        HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(userManagementService.updateUser(id, request, principal.getId(), httpReq.getRemoteAddr()));
    }

    @PatchMapping("/{id}/role")
    public ResponseEntity<UserDto> assignRole(
        @PathVariable UUID id,
        @Valid @RequestBody UpdateUserRoleRequest request,
        @AuthenticationPrincipal UserPrincipal principal,
        HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(userManagementService.assignRole(id, request, principal.getId(), httpReq.getRemoteAddr()));
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<UserDto> updateStatus(
        @PathVariable UUID id,
        @Valid @RequestBody UpdateUserStatusRequest request,
        @AuthenticationPrincipal UserPrincipal principal,
        HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(userManagementService.updateStatus(id, request, principal.getId(), httpReq.getRemoteAddr()));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, Object>> softDeleteUser(
        @PathVariable UUID id,
        @AuthenticationPrincipal UserPrincipal principal,
        HttpServletRequest httpReq
    ) {
        userManagementService.softDeleteUser(id, principal.getId(), httpReq.getRemoteAddr());
        return ResponseEntity.ok(Map.of("success", true, "message", "User deactivated"));
    }
}
