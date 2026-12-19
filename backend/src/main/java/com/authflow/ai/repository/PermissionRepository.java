package com.authflow.ai.repository;

import com.authflow.ai.model.Permission;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;
import java.util.UUID;

public interface PermissionRepository extends JpaRepository<Permission, UUID> {
    Optional<Permission> findByPermissionNameIgnoreCase(String permissionName);
}
