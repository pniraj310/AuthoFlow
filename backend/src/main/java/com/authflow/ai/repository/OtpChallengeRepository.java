package com.authflow.ai.repository;

import com.authflow.ai.model.OtpChallenge;
import com.authflow.ai.model.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;

public interface OtpChallengeRepository extends JpaRepository<OtpChallenge, UUID> {
    Optional<OtpChallenge> findFirstByChannelAndPurposeAndTargetAndUsedAtIsNullAndInvalidatedAtIsNullOrderByCreatedAtDesc(
        String channel,
        String purpose,
        String target
    );

    Optional<OtpChallenge> findFirstByUserAndChannelAndPurposeAndTargetAndUsedAtIsNullAndInvalidatedAtIsNullOrderByCreatedAtDesc(
        User user,
        String channel,
        String purpose,
        String target
    );

    @Modifying
    @Query("UPDATE OtpChallenge o SET o.invalidatedAt = :now WHERE o.user = :user AND o.channel = :channel AND o.purpose = :purpose AND o.usedAt IS NULL AND o.invalidatedAt IS NULL")
    void invalidateActiveByUserAndChannelAndPurpose(
        @Param("user") User user,
        @Param("channel") String channel,
        @Param("purpose") String purpose,
        @Param("now") OffsetDateTime now
    );
}
