package com.authflow.ai.repository;

import com.authflow.ai.model.AccountStatus;
import com.authflow.ai.model.User;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.Optional;
import java.util.UUID;

public interface UserRepository extends JpaRepository<User, UUID> {
    Optional<User> findByEmailIgnoreCase(String email);
    Optional<User> findByGoogleSubjectIdAndDeletedAtIsNull(String googleSubjectId);
    Optional<User> findByPhoneNumberAndDeletedAtIsNull(String phoneNumber);
    boolean existsByEmailIgnoreCase(String email);
    boolean existsByPhoneNumberAndDeletedAtIsNull(String phoneNumber);
    boolean existsByPhoneNumberAndIdNotAndDeletedAtIsNull(String phoneNumber, UUID id);
    long countByPrimaryRoleAndStatus(String primaryRole, AccountStatus status);

    @Query("""
        SELECT u FROM User u
        WHERE u.deletedAt IS NULL
          AND (:role IS NULL OR u.primaryRole = :role)
          AND (:status IS NULL OR u.status = :status)
          AND (:search IS NULL OR LOWER(u.email) LIKE LOWER(CONCAT('%', :search, '%'))
               OR LOWER(u.firstName) LIKE LOWER(CONCAT('%', :search, '%'))
               OR LOWER(u.lastName) LIKE LOWER(CONCAT('%', :search, '%')))
        """)
    Page<User> searchUsers(
        @Param("search") String search,
        @Param("role") String role,
        @Param("status") AccountStatus status,
        Pageable pageable
    );
}
