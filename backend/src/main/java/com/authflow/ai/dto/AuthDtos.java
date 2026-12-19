package com.authflow.ai.dto;

import com.authflow.ai.model.AccountStatus;
import jakarta.validation.constraints.*;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public class AuthDtos {

    public record GoogleAuthRequest(
        @NotBlank String credential
    ) {}

    public record AdminCreateUserRequest(
        @NotBlank String firstName,
        @NotBlank String lastName,
        @NotBlank @Email String email,
        @NotBlank String phoneNumber,
        @NotBlank String role,
        String organization
    ) {}

    public record UpdateUserRequest(
        @NotBlank String firstName,
        @NotBlank String lastName,
        @NotBlank String phoneNumber,
        String organization
    ) {}

    public record UpdateUserRoleRequest(
        @NotBlank String role
    ) {}

    public record UpdateUserStatusRequest(
        @NotNull AccountStatus status,
        String reason
    ) {}

    public record CreateRoleRequest(
        @NotBlank String roleName,
        String description,
        List<String> permissions
    ) {}

    public record UpdateRolePermissionsRequest(
        @NotNull List<String> permissions
    ) {}

    public record UserDto(
        UUID id,
        String username,
        String email,
        String firstName,
        String lastName,
        String role,
        AccountStatus status,
        String phoneNumber,
        String organization,
        boolean emailVerified,
        boolean googleLinked,
        boolean mustChangePassword,
        List<String> permissions,
        String avatarUrl,
        OffsetDateTime createdAt,
        OffsetDateTime lastLoginAt
    ) {}

    public record AuthResponse(
        boolean success,
        String token,
        UserDto user,
        String role,
        String redirectUrl,
        boolean mustChangePassword,
        String message
    ) {}

    public record RoleDto(
        UUID id,
        String roleName,
        String description,
        boolean isSystem,
        List<String> permissions,
        long userCount
    ) {}

    public record PermissionDto(
        UUID id,
        String permissionName,
        String module,
        String description
    ) {}
}
