package com.authflow.ai.service;

import com.authflow.ai.dto.AuthDtos.*;
import com.authflow.ai.model.*;
import com.authflow.ai.repository.*;
import org.springframework.data.domain.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.OffsetDateTime;
import java.util.*;

@Service
public class UserManagementService {
    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final AuditService auditService;

    public UserManagementService(
        UserRepository userRepository,
        RoleRepository roleRepository,
        RefreshTokenRepository refreshTokenRepository,
        AuditService auditService
    ) {
        this.userRepository = userRepository;
        this.roleRepository = roleRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.auditService = auditService;
    }

    public Page<UserDto> listUsers(String search, String role, AccountStatus status, int page, int size, String sortBy, String sortDir) {
        Sort sort = Sort.by("desc".equalsIgnoreCase(sortDir) ? Sort.Direction.DESC : Sort.Direction.ASC, sortBy);
        Pageable pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100), sort);
        String cleanSearch = (search == null || search.isBlank()) ? null : search.trim();
        String cleanRole = (role == null || role.isBlank() || "ALL".equalsIgnoreCase(role)) ? null : role.trim().toUpperCase(Locale.ROOT);
        return userRepository.searchUsers(cleanSearch, cleanRole, status, pageable).map(AuthService::toUserDto);
    }

    public UserDto getUser(UUID id) {
        User user = userRepository.findById(id)
            .filter(u -> u.getDeletedAt() == null)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        return AuthService.toUserDto(user);
    }

    @Transactional
    public Map<String, Object> createInvitedUser(AdminCreateUserRequest req, UUID actorId, String ipAddress) {
        String email = req.email().trim().toLowerCase(Locale.ROOT);
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Email is already registered");
        }
        String normalizedRole = req.role().trim().toUpperCase(Locale.ROOT);
        Role roleEntity = roleRepository.findByRoleNameIgnoreCase(normalizedRole)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown role: " + normalizedRole));

        User user = new User();
        user.setUsername(email.split("@")[0] + "_" + UUID.randomUUID().toString().substring(0, 6));
        user.setEmail(email);
        user.setFirstName(req.firstName().trim());
        user.setLastName(req.lastName().trim());
        user.setPhoneNumber(req.phoneNumber().trim());
        user.setOrganization(req.organization());
        user.setPrimaryRole(roleEntity.getRoleName());
        user.setStatus(AccountStatus.ACTIVE);
        user.setActive(true);
        user.setMustChangePassword(false);
        user.getRoles().add(roleEntity);
        userRepository.save(user);

        auditService.log(actorId, user.getId(), "ADMIN_USER_CREATED", "USER", user.getId(),
            "Provisioned active " + roleEntity.getRoleName() + " account for Google Sign-In", null, ipAddress);

        return Map.of(
            "user", AuthService.toUserDto(user),
            "message", "User account provisioned and ready for Google Sign-In."
        );
    }

    @Transactional
    public UserDto updateUser(UUID id, UpdateUserRequest req, UUID actorId, String ipAddress) {
        User user = findActiveRecord(id);
        user.setFirstName(req.firstName().trim());
        user.setLastName(req.lastName().trim());
        user.setPhoneNumber(req.phoneNumber().trim());
        user.setOrganization(req.organization());
        user.setUpdatedAt(OffsetDateTime.now());
        userRepository.save(user);

        auditService.log(actorId, user.getId(), "ADMIN_USER_UPDATED", "USER", user.getId(), "Updated profile fields", null, ipAddress);
        return AuthService.toUserDto(user);
    }

    @Transactional
    public UserDto assignRole(UUID id, UpdateUserRoleRequest req, UUID actorId, String ipAddress) {
        if (id.equals(actorId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Administrators cannot modify their own role");
        }
        User user = findActiveRecord(id);
        String nextRole = req.role().trim().toUpperCase(Locale.ROOT);
        Role roleEntity = roleRepository.findByRoleNameIgnoreCase(nextRole)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Role does not exist"));

        if ("ADMIN".equals(user.getPrimaryRole()) && !"ADMIN".equals(nextRole) && user.getStatus() == AccountStatus.ACTIVE) {
            long activeAdmins = userRepository.countByPrimaryRoleAndStatus("ADMIN", AccountStatus.ACTIVE);
            if (activeAdmins <= 1) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Cannot demote the last active administrator");
            }
        }

        String previousRole = user.getPrimaryRole();
        user.setPrimaryRole(roleEntity.getRoleName());
        user.getRoles().clear();
        user.getRoles().add(roleEntity);
        user.setTokenVersion(user.getTokenVersion() + 1);
        user.setUpdatedAt(OffsetDateTime.now());
        userRepository.save(user);
        refreshTokenRepository.revokeAllActiveByUser(user, OffsetDateTime.now());

        auditService.log(actorId, user.getId(), "USER_ROLE_CHANGED", "USER", user.getId(),
            "Role changed from " + previousRole + " to " + roleEntity.getRoleName(), null, ipAddress);
        return AuthService.toUserDto(user);
    }

    @Transactional
    public UserDto updateStatus(UUID id, UpdateUserStatusRequest req, UUID actorId, String ipAddress) {
        if (id.equals(actorId) && req.status() != AccountStatus.ACTIVE) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Administrators cannot suspend or deactivate their own account");
        }
        User user = findActiveRecord(id);
        if ("ADMIN".equals(user.getPrimaryRole()) && user.getStatus() == AccountStatus.ACTIVE && req.status() != AccountStatus.ACTIVE) {
            long activeAdmins = userRepository.countByPrimaryRoleAndStatus("ADMIN", AccountStatus.ACTIVE);
            if (activeAdmins <= 1) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Cannot disable the last active administrator");
            }
        }

        AccountStatus prev = user.getStatus();
        user.setStatus(req.status());
        user.setActive(req.status() == AccountStatus.ACTIVE);
        user.setUpdatedAt(OffsetDateTime.now());
        if (req.status() == AccountStatus.SUSPENDED || req.status() == AccountStatus.INACTIVE) {
            user.setTokenVersion(user.getTokenVersion() + 1);
            refreshTokenRepository.revokeAllActiveByUser(user, OffsetDateTime.now());
        }
        userRepository.save(user);

        auditService.log(actorId, user.getId(), "USER_STATUS_CHANGED", "USER", user.getId(),
            "Status changed from " + prev + " to " + req.status(), req.reason(), ipAddress);
        return AuthService.toUserDto(user);
    }

    @Transactional
    public void softDeleteUser(UUID id, UUID actorId, String ipAddress) {
        if (id.equals(actorId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Administrators cannot deactivate their own account");
        }
        User user = findActiveRecord(id);
        if ("ADMIN".equals(user.getPrimaryRole()) && user.getStatus() == AccountStatus.ACTIVE) {
            long activeAdmins = userRepository.countByPrimaryRoleAndStatus("ADMIN", AccountStatus.ACTIVE);
            if (activeAdmins <= 1) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Cannot delete the last active administrator");
            }
        }
        user.setStatus(AccountStatus.INACTIVE);
        user.setActive(false);
        user.setDeletedAt(OffsetDateTime.now());
        user.setTokenVersion(user.getTokenVersion() + 1);
        userRepository.save(user);
        refreshTokenRepository.revokeAllActiveByUser(user, OffsetDateTime.now());

        auditService.log(actorId, user.getId(), "USER_SOFT_DELETED", "USER", user.getId(),
            "User soft-deleted and all sessions revoked", null, ipAddress);
    }

    private User findActiveRecord(UUID id) {
        return userRepository.findById(id)
            .filter(u -> u.getDeletedAt() == null)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
    }
}
