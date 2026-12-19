package com.authflow.ai.service;

import com.authflow.ai.dto.AuthDtos.*;
import com.authflow.ai.model.Permission;
import com.authflow.ai.model.Role;
import com.authflow.ai.repository.PermissionRepository;
import com.authflow.ai.repository.RoleRepository;
import com.authflow.ai.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.OffsetDateTime;
import java.util.*;

@Service
public class RolePermissionService {
    private static final Set<String> PROTECTED_ADMIN_PERMISSIONS = Set.of(
        "USER_READ", "USER_CREATE", "USER_UPDATE", "USER_ROLE_ASSIGN",
        "USER_STATUS_MANAGE", "USER_PASSWORD_RESET", "ROLE_MANAGE", "PERMISSION_MANAGE"
    );

    private final RoleRepository roleRepository;
    private final PermissionRepository permissionRepository;
    private final UserRepository userRepository;
    private final AuditService auditService;

    public RolePermissionService(
        RoleRepository roleRepository,
        PermissionRepository permissionRepository,
        UserRepository userRepository,
        AuditService auditService
    ) {
        this.roleRepository = roleRepository;
        this.permissionRepository = permissionRepository;
        this.userRepository = userRepository;
        this.auditService = auditService;
    }

    public List<RoleDto> listRoles() {
        return roleRepository.findAll().stream()
            .map(r -> toRoleDto(r))
            .toList();
    }

    public List<PermissionDto> listPermissions() {
        return permissionRepository.findAll().stream()
            .map(p -> new PermissionDto(p.getId(), p.getPermissionName(), p.getModule(), p.getDescription()))
            .toList();
    }

    @Transactional
    public RoleDto createRole(CreateRoleRequest req, UUID actorId, String ipAddress) {
        String normalized = req.roleName().trim().toUpperCase(Locale.ROOT).replace(' ', '_');
        if (roleRepository.existsByRoleNameIgnoreCase(normalized)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Role already exists");
        }
        Role role = new Role();
        role.setRoleName(normalized);
        role.setDescription(req.description());
        role.setSystemRole(false);
        if (req.permissions() != null) {
            for (String pName : req.permissions()) {
                permissionRepository.findByPermissionNameIgnoreCase(pName).ifPresent(role.getPermissions()::add);
            }
        }
        roleRepository.save(role);
        auditService.log(actorId, null, "ROLE_CREATED", "ROLE", role.getId(), "Created role " + normalized, null, ipAddress);
        return toRoleDto(role);
    }

    @Transactional
    public RoleDto updateRolePermissions(UUID roleId, UpdateRolePermissionsRequest req, UUID actorId, String ipAddress) {
        Role role = roleRepository.findById(roleId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Role not found"));

        Set<String> requested = new HashSet<>(req.permissions());
        if ("ADMIN".equals(role.getRoleName())) {
            for (String corePerm : PROTECTED_ADMIN_PERMISSIONS) {
                if (!requested.contains(corePerm)) {
                    throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "Core administrative permission '" + corePerm + "' cannot be removed from ADMIN"
                    );
                }
            }
        }

        role.getPermissions().clear();
        for (String permName : requested) {
            Permission perm = permissionRepository.findByPermissionNameIgnoreCase(permName)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown permission: " + permName));
            role.getPermissions().add(perm);
        }
        role.setUpdatedAt(OffsetDateTime.now());
        roleRepository.save(role);

        auditService.log(actorId, null, "ROLE_PERMISSIONS_UPDATED", "ROLE", role.getId(),
            "Updated permissions for role " + role.getRoleName(), null, ipAddress);
        return toRoleDto(role);
    }

    private RoleDto toRoleDto(Role role) {
        long count = userRepository.findAll().stream()
            .filter(u -> u.getDeletedAt() == null && role.getRoleName().equalsIgnoreCase(u.getPrimaryRole()))
            .count();
        List<String> perms = role.getPermissions().stream()
            .map(Permission::getPermissionName)
            .sorted()
            .toList();
        return new RoleDto(role.getId(), role.getRoleName(), role.getDescription(), role.isSystemRole(), perms, count);
    }
}
