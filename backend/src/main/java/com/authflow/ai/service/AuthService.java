package com.authflow.ai.service;

import com.authflow.ai.dto.AuthDtos.*;
import com.authflow.ai.model.*;
import com.authflow.ai.repository.*;
import com.authflow.ai.security.JwtService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.OffsetDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class AuthService {
    private static final int EMAIL_VERIFY_TTL_MINUTES = 30;
    private static final int OTP_TTL_MINUTES = 5;
    private static final int OTP_MAX_ATTEMPTS = 5;
    private static final long RESEND_COOLDOWN_MS = 60_000L;

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final EmailVerificationTokenRepository emailVerificationTokenRepository;
    private final OtpChallengeRepository otpChallengeRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final PasswordResetService passwordResetService;
    private final MessagingService messagingService;
    private final AuditService auditService;
    private final long refreshExpirationMs;
    private final String frontendUrl;
    private final Map<String, Long> cooldownMap = new ConcurrentHashMap<>();

    public AuthService(
        UserRepository userRepository,
        RoleRepository roleRepository,
        RefreshTokenRepository refreshTokenRepository,
        EmailVerificationTokenRepository emailVerificationTokenRepository,
        OtpChallengeRepository otpChallengeRepository,
        PasswordEncoder passwordEncoder,
        JwtService jwtService,
        PasswordResetService passwordResetService,
        MessagingService messagingService,
        AuditService auditService,
        @Value("${authflow.jwt.refresh-expiration-ms:604800000}") long refreshExpirationMs,
        @Value("${authflow.cors.allowed-origins:http://localhost:3000}") String allowedOrigins
    ) {
        this.userRepository = userRepository;
        this.roleRepository = roleRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.emailVerificationTokenRepository = emailVerificationTokenRepository;
        this.otpChallengeRepository = otpChallengeRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.passwordResetService = passwordResetService;
        this.messagingService = messagingService;
        this.auditService = auditService;
        this.refreshExpirationMs = refreshExpirationMs;
        this.frontendUrl = allowedOrigins.split(",")[0].trim();
    }

    public Map<String, Object> getAuthConfig() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("googleClientId", messagingService.getGoogleClientId());
        map.put("smtpConfigured", messagingService.isSmtpConfigured());
        return map;
    }

    public boolean needsAdminBootstrap() {
        return userRepository.countByPrimaryRoleAndStatus("ADMIN", AccountStatus.ACTIVE) == 0;
    }

    @Transactional
    public void bootstrapAdmin(AdminBootstrapRequest req, String ipAddress) {
        if (!needsAdminBootstrap()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Administrator account is already configured");
        }
        PasswordResetService.validatePasswordStrength(req.password());
        String email = req.email().trim().toLowerCase(Locale.ROOT);
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Email is already registered");
        }
        Role adminRole = roleRepository.findByRoleNameIgnoreCase("ADMIN")
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "ADMIN role missing"));

        User admin = new User();
        admin.setUsername(generateUniqueUsername(email));
        admin.setEmail(email);
        admin.setFirstName(req.firstName().trim());
        admin.setLastName(req.lastName().trim());
        admin.setPasswordHash(passwordEncoder.encode(req.password()));
        admin.setPrimaryRole("ADMIN");
        admin.setStatus(AccountStatus.ACTIVE);
        admin.setActive(true);
        admin.setEmailVerified(true);
        admin.setEmailVerifiedAt(OffsetDateTime.now());
        admin.setOrganization("AuthFlow Governance");
        admin.setTermsAcceptedAt(OffsetDateTime.now());
        admin.getRoles().add(adminRole);
        userRepository.save(admin);

        auditService.log(admin.getId(), admin.getId(), "ADMIN_BOOTSTRAPPED", "USER", admin.getId(), "Initial administrator created", null, ipAddress);
    }

    @Transactional
    public boolean registerPatient(PatientRegisterRequest req, String ipAddress) {
        if (!req.password().equals(req.confirmPassword())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Passwords do not match");
        }
        PasswordResetService.validatePasswordStrength(req.password());

        String normalizedEmail = req.email().trim().toLowerCase(Locale.ROOT);
        if (userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists");
        }
        String normalizedPhone = messagingService.normalizePhoneE164(req.phoneNumber(), req.countryCode() != null ? req.countryCode() : "+91");
        if (normalizedPhone == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Please provide a valid mobile number with country code");
        }
        if (userRepository.existsByPhoneNumberAndDeletedAtIsNull(normalizedPhone)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this mobile number already exists");
        }

        Role patientRole = roleRepository.findByRoleNameIgnoreCase("PATIENT")
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "PATIENT role not configured"));

        User user = new User();
        user.setUsername(generateUniqueUsername(normalizedEmail));
        user.setEmail(normalizedEmail);
        user.setFirstName(req.firstName().trim());
        user.setLastName(req.lastName().trim());
        user.setPhoneNumber(normalizedPhone);
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        user.setPrimaryRole("PATIENT");
        user.setStatus(AccountStatus.ACTIVE);
        user.setActive(true);
        user.setEmailVerified(false);
        user.setPhoneVerified(false);
        user.setTermsAcceptedAt(OffsetDateTime.now());
        user.getRoles().add(patientRole);
        userRepository.save(user);

        boolean dispatched = issueEmailVerificationToken(user);
        auditService.log(user.getId(), user.getId(), "PATIENT_REGISTERED", "USER", user.getId(), "Self-registered patient account; email verification required", null, ipAddress);
        return dispatched;
    }

    @Transactional
    public void verifyEmail(String rawToken, String ipAddress) {
        String tokenHash = passwordResetService.sha256Hex(rawToken.trim());
        EmailVerificationToken token = emailVerificationTokenRepository.findByTokenHash(tokenHash)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid or expired email verification link"));
        if (token.getUsedAt() != null || token.getExpiresAt().isBefore(OffsetDateTime.now())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid or expired email verification link");
        }
        User user = token.getUser();
        if (user.getDeletedAt() != null || user.getStatus() == AccountStatus.SUSPENDED || user.getStatus() == AccountStatus.INACTIVE) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Account is not eligible for email verification");
        }
        OffsetDateTime now = OffsetDateTime.now();
        token.setUsedAt(now);
        emailVerificationTokenRepository.save(token);

        user.setEmailVerified(true);
        if (user.getEmailVerifiedAt() == null) {
            user.setEmailVerifiedAt(now);
        }
        user.setUpdatedAt(now);
        userRepository.save(user);

        auditService.log(user.getId(), user.getId(), "EMAIL_VERIFIED", "USER", user.getId(), "Verified email via verification link", null, ipAddress);
    }

    @Transactional
    public boolean resendEmailVerification(String emailRaw, String ipAddress) {
        String email = emailRaw == null ? "" : emailRaw.trim().toLowerCase(Locale.ROOT);
        enforceCooldown("email-resend:" + email);

        Optional<User> opt = userRepository.findByEmailIgnoreCase(email);
        if (opt.isEmpty()) return false;
        User user = opt.get();
        if (user.getDeletedAt() != null || user.getStatus() != AccountStatus.ACTIVE || !user.isActive() || user.isEmailVerified()) {
            return false;
        }
        boolean dispatched = issueEmailVerificationToken(user);
        auditService.log(user.getId(), user.getId(), "EMAIL_VERIFICATION_RESENT", "USER", user.getId(), "Reissued email verification link", null, ipAddress);
        return dispatched;
    }

    public record LoginOutcome(AuthResponse response, String rawRefreshToken) {}

    @Transactional
    public LoginOutcome authenticateWithGoogle(GoogleAuthRequest req, String ipAddress, String userAgent) {
        MessagingService.VerifiedGoogleIdentity identity = messagingService.verifyGoogleIdToken(req.credential());
        Optional<User> existingOpt = userRepository.findByGoogleSubjectIdAndDeletedAtIsNull(identity.sub());
        if (existingOpt.isEmpty()) {
            existingOpt = userRepository.findByEmailIgnoreCase(identity.email())
                .filter(u -> u.getDeletedAt() == null);
        }

        if (existingOpt.isPresent()) {
            User user = existingOpt.get();
            if (user.getGoogleSubjectId() != null && !user.getGoogleSubjectId().equals(identity.sub())) {
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Google account identity mismatch");
            }
            if ("register".equalsIgnoreCase(req.mode())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists. Please sign in.");
            }
            validateActiveAccountForLogin(user);

            OffsetDateTime now = OffsetDateTime.now();
            if (user.getGoogleSubjectId() == null) {
                user.setGoogleSubjectId(identity.sub());
            }
            user.setEmailVerified(true);
            if (user.getEmailVerifiedAt() == null) user.setEmailVerifiedAt(now);
            user.setLastLoginAt(now);
            user.setUpdatedAt(now);
            userRepository.save(user);

            String accessToken = jwtService.generateAccessToken(user);
            String rawRefresh = issueRefreshToken(user, ipAddress, userAgent);
            auditService.log(user.getId(), user.getId(), "LOGIN_SUCCESS", "USER", user.getId(), "Authenticated via Google OAuth 2.0", null, ipAddress);
            return new LoginOutcome(buildAuthResponse(user, accessToken, "Signed in with Google"), rawRefresh);
        }

        if ("register".equalsIgnoreCase(req.mode()) && !Boolean.TRUE.equals(req.termsAccepted())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Terms and conditions must be accepted");
        }

        String normalizedPhone = null;
        if (req.phoneNumber() != null && !req.phoneNumber().isBlank()) {
            normalizedPhone = messagingService.normalizePhoneE164(req.phoneNumber(), req.countryCode() != null ? req.countryCode() : "+91");
            if (normalizedPhone == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid mobile number");
            }
            if (userRepository.existsByPhoneNumberAndDeletedAtIsNull(normalizedPhone)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Mobile number is already registered");
            }
        }

        Role patientRole = roleRepository.findByRoleNameIgnoreCase("PATIENT")
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "PATIENT role missing"));

        OffsetDateTime now = OffsetDateTime.now();
        User user = new User();
        user.setUsername(generateUniqueUsername(identity.email()));
        user.setEmail(identity.email());
        user.setFirstName(identity.givenName());
        user.setLastName(identity.familyName());
        user.setPhoneNumber(normalizedPhone);
        user.setPrimaryRole("PATIENT");
        user.setStatus(AccountStatus.ACTIVE);
        user.setActive(true);
        user.setEmailVerified(true);
        user.setEmailVerifiedAt(now);
        user.setPhoneVerified(false);
        user.setGoogleSubjectId(identity.sub());
        user.setTermsAcceptedAt(now);
        user.setLastLoginAt(now);
        user.getRoles().add(patientRole);
        userRepository.save(user);

        String accessToken = jwtService.generateAccessToken(user);
        String rawRefresh = issueRefreshToken(user, ipAddress, userAgent);
        auditService.log(user.getId(), user.getId(), "PATIENT_GOOGLE_REGISTERED", "USER", user.getId(), "Patient registered via Google OAuth", null, ipAddress);
        return new LoginOutcome(buildAuthResponse(user, accessToken, "Patient account created with Google"), rawRefresh);
    }

    @Transactional
    public LoginOutcome login(LoginRequest req, String ipAddress, String userAgent) {
        String email = req.email().trim().toLowerCase(Locale.ROOT);
        User user = userRepository.findByEmailIgnoreCase(email)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password"));

        if (user.getDeletedAt() != null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
        }
        validateActiveAccountForLogin(user);
        if (user.getPasswordHash() == null) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Account setup is incomplete");
        }
        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            auditService.log(null, user.getId(), "LOGIN_FAILED", "USER", user.getId(), "Invalid credential attempt", null, ipAddress);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
        }
        if (!user.isEmailVerified()) {
            auditService.log(null, user.getId(), "LOGIN_BLOCKED_UNVERIFIED_EMAIL", "USER", user.getId(), "Blocked unverified email login", null, ipAddress);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Please verify your email address before signing in");
        }

        user.setLastLoginAt(OffsetDateTime.now());
        user.setUpdatedAt(OffsetDateTime.now());
        userRepository.save(user);

        String accessToken = jwtService.generateAccessToken(user);
        String rawRefreshToken = issueRefreshToken(user, ipAddress, userAgent);

        auditService.log(user.getId(), user.getId(), "LOGIN_SUCCESS", "USER", user.getId(), "Authenticated session issued", null, ipAddress);
        return new LoginOutcome(buildAuthResponse(user, accessToken, "Login successful"), rawRefreshToken);
    }

    @Transactional
    public void sendLoginOtp(OtpSendRequest req, String ipAddress) {
        String channel = req.channel() == null || req.channel().isBlank()
            ? "EMAIL"
            : req.channel().trim().toUpperCase(Locale.ROOT);
        if (!"EMAIL".equals(channel)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only Email OTP authentication is supported");
        }
        if (!messagingService.isSmtpConfigured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "SMTP is not configured");
        }

        String target = req.identifier().trim().toLowerCase(Locale.ROOT);
        if (target.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid email address");
        }

        enforceCooldown("otp-send:EMAIL:" + target);

        Optional<User> opt = userRepository.findByEmailIgnoreCase(target).filter(u -> u.getDeletedAt() == null);
        if (opt.isEmpty()) return;
        User user = opt.get();
        boolean eligible = user.getStatus() == AccountStatus.ACTIVE && user.isActive() && user.isEmailVerified();
        if (!eligible) {
            auditService.log(null, user.getId(), "OTP_LOGIN_BLOCKED", "USER", user.getId(), "Blocked OTP send for unverified or inactive account", null, ipAddress);
            return;
        }

        OffsetDateTime now = OffsetDateTime.now();
        otpChallengeRepository.invalidateActiveByUserAndChannelAndPurpose(user, "EMAIL", "LOGIN", now);

        UUID challengeId = UUID.randomUUID();
        String code = messagingService.generateSixDigitOtp();
        OtpChallenge challenge = new OtpChallenge();
        challenge.setId(challengeId);
        challenge.setUser(user);
        challenge.setChannel("EMAIL");
        challenge.setPurpose("LOGIN");
        challenge.setTarget(target);
        challenge.setCodeHash(messagingService.hashOtp(challengeId, "EMAIL", target, code));
        challenge.setExpiresAt(now.plusMinutes(OTP_TTL_MINUTES));
        challenge.setMaxAttempts(OTP_MAX_ATTEMPTS);
        challenge.setResendAvailableAt(now.plusSeconds(60));
        challenge.setIpAddress(ipAddress);
        otpChallengeRepository.save(challenge);

        messagingService.sendEmail(target, "Your AuthFlow AI sign-in code",
            "Your AuthFlow AI 6-digit verification code is: " + code + "\nExpires in 5 minutes.");
        auditService.log(user.getId(), user.getId(), "OTP_LOGIN_SENT", "USER", user.getId(), "Issued EMAIL OTP challenge", null, ipAddress);
    }

    @Transactional(noRollbackFor = ResponseStatusException.class)
    public LoginOutcome verifyLoginOtp(OtpVerifyRequest req, String ipAddress, String userAgent) {
        String channel = req.channel() == null || req.channel().isBlank()
            ? "EMAIL"
            : req.channel().trim().toUpperCase(Locale.ROOT);
        if (!"EMAIL".equals(channel)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only Email OTP authentication is supported");
        }
        String target = req.identifier().trim().toLowerCase(Locale.ROOT);
        if (target.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid email address");
        }

        OtpChallenge challenge = otpChallengeRepository
            .findFirstByChannelAndPurposeAndTargetAndUsedAtIsNullAndInvalidatedAtIsNullOrderByCreatedAtDesc("EMAIL", "LOGIN", target)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid or expired verification code"));

        if (challenge.getExpiresAt().isBefore(OffsetDateTime.now())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Verification code has expired");
        }
        if (challenge.getAttempts() >= challenge.getMaxAttempts()) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Maximum verification attempts exceeded");
        }

        String candidateHash = messagingService.hashOtp(challenge.getId(), "EMAIL", target, req.code());
        if (!messagingService.verifyOtpHash(challenge.getCodeHash(), candidateHash)) {
            int nextAttempts = challenge.getAttempts() + 1;
            challenge.setAttempts(nextAttempts);
            if (nextAttempts >= challenge.getMaxAttempts()) {
                challenge.setInvalidatedAt(OffsetDateTime.now());
            }
            otpChallengeRepository.save(challenge);
            throw new ResponseStatusException(
                nextAttempts >= challenge.getMaxAttempts() ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.UNAUTHORIZED,
                nextAttempts >= challenge.getMaxAttempts() ? "Maximum verification attempts exceeded" : "Invalid verification code"
            );
        }

        User user = challenge.getUser();
        if (user.getDeletedAt() != null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Account no longer active");
        }
        validateActiveAccountForLogin(user);
        if (!user.isEmailVerified()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Email verification incomplete");
        }

        OffsetDateTime now = OffsetDateTime.now();
        challenge.setUsedAt(now);
        otpChallengeRepository.save(challenge);

        user.setLastLoginAt(now);
        user.setUpdatedAt(now);
        userRepository.save(user);

        String accessToken = jwtService.generateAccessToken(user);
        String rawRefresh = issueRefreshToken(user, ipAddress, userAgent);
        auditService.log(user.getId(), user.getId(), "LOGIN_SUCCESS", "USER", user.getId(), "Authenticated via EMAIL OTP", null, ipAddress);
        return new LoginOutcome(buildAuthResponse(user, accessToken, "OTP verified"), rawRefresh);
    }

    @Transactional
    public LoginOutcome refreshSession(String rawRefreshToken, String ipAddress, String userAgent) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Refresh token required");
        }
        String tokenHash = passwordResetService.sha256Hex(rawRefreshToken);
        RefreshToken existing = refreshTokenRepository.findByTokenHash(tokenHash)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid refresh token"));

        if (existing.getRevokedAt() != null || existing.getExpiresAt().isBefore(OffsetDateTime.now())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Refresh token expired or revoked");
        }

        User user = existing.getUser();
        if (user.getDeletedAt() != null || user.getStatus() != AccountStatus.ACTIVE || !user.isActive()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Account is not active");
        }

        String nextRaw = issueRefreshToken(user, ipAddress, userAgent);
        existing.setRevokedAt(OffsetDateTime.now());
        existing.setReplacedByTokenHash(passwordResetService.sha256Hex(nextRaw));
        refreshTokenRepository.save(existing);

        String accessToken = jwtService.generateAccessToken(user);
        return new LoginOutcome(buildAuthResponse(user, accessToken, "Session refreshed"), nextRaw);
    }

    @Transactional
    public void logout(User user, String rawRefreshToken, String ipAddress) {
        if (rawRefreshToken != null && !rawRefreshToken.isBlank()) {
            String hash = passwordResetService.sha256Hex(rawRefreshToken);
            refreshTokenRepository.findByTokenHash(hash).ifPresent(rt -> {
                rt.setRevokedAt(OffsetDateTime.now());
                refreshTokenRepository.save(rt);
            });
        }
        if (user != null) {
            user.setTokenVersion(user.getTokenVersion() + 1);
            userRepository.save(user);
            refreshTokenRepository.revokeAllActiveByUser(user, OffsetDateTime.now());
            auditService.log(user.getId(), user.getId(), "LOGOUT", "USER", user.getId(), "User logged out and sessions revoked", null, ipAddress);
        }
    }

    @Transactional
    public LoginOutcome changePassword(User user, ChangePasswordRequest req, String ipAddress, String userAgent) {
        PasswordResetService.validatePasswordStrength(req.newPassword());
        if (!user.isMustChangePassword()) {
            if (req.currentPassword() == null || !passwordEncoder.matches(req.currentPassword(), user.getPasswordHash())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Current password is incorrect");
            }
        }
        user.setPasswordHash(passwordEncoder.encode(req.newPassword()));
        user.setMustChangePassword(false);
        user.setTokenVersion(user.getTokenVersion() + 1);
        user.setUpdatedAt(OffsetDateTime.now());
        userRepository.save(user);

        refreshTokenRepository.revokeAllActiveByUser(user, OffsetDateTime.now());
        String accessToken = jwtService.generateAccessToken(user);
        String rawRefreshToken = issueRefreshToken(user, ipAddress, userAgent);

        auditService.log(user.getId(), user.getId(), "PASSWORD_CHANGED", "USER", user.getId(), "User updated password", null, ipAddress);
        return new LoginOutcome(buildAuthResponse(user, accessToken, "Password updated successfully"), rawRefreshToken);
    }

    private boolean issueEmailVerificationToken(User user) {
        OffsetDateTime now = OffsetDateTime.now();
        emailVerificationTokenRepository.invalidateUnusedByUser(user, now);

        String rawToken = passwordResetService.generateSecureToken();
        EmailVerificationToken entity = new EmailVerificationToken();
        entity.setUser(user);
        entity.setTokenHash(passwordResetService.sha256Hex(rawToken));
        entity.setExpiresAt(now.plusMinutes(EMAIL_VERIFY_TTL_MINUTES));
        emailVerificationTokenRepository.save(entity);

        if (!messagingService.isSmtpConfigured()) {
            return false;
        }
        String verifyUrl = frontendUrl + "/verify-email?token=" + rawToken;
        messagingService.sendEmail(
            user.getEmail(),
            "Verify your AuthFlow AI email address",
            "Hello " + user.getFirstName() + ",\n\nPlease verify your email address for AuthFlow AI:\n" + verifyUrl + "\n\nThis link expires in 30 minutes."
        );
        return true;
    }

    private void validateActiveAccountForLogin(User user) {
        if (user.getStatus() == AccountStatus.SUSPENDED) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Your account is suspended. Please contact an administrator.");
        }
        if (user.getStatus() == AccountStatus.INACTIVE || !user.isActive()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Your account is deactivated. Please contact an administrator.");
        }
        if (user.getStatus() == AccountStatus.PENDING) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Account setup is incomplete. Please use your password setup link.");
        }
    }

    private void enforceCooldown(String key) {
        long now = System.currentTimeMillis();
        Long until = cooldownMap.get(key);
        if (until != null && until > now) {
            long sec = (long) Math.ceil((until - now) / 1000.0);
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Please wait " + sec + " seconds before trying again");
        }
        cooldownMap.put(key, now + RESEND_COOLDOWN_MS);
    }

    private AuthResponse buildAuthResponse(User user, String accessToken, String message) {
        return new AuthResponse(
            true,
            accessToken,
            toUserDto(user),
            user.getPrimaryRole(),
            user.isMustChangePassword() ? "/change-password" : dashboardForRole(user.getPrimaryRole()),
            user.isMustChangePassword(),
            message
        );
    }

    private String issueRefreshToken(User user, String ipAddress, String userAgent) {
        String rawToken = passwordResetService.generateSecureToken();
        RefreshToken rt = new RefreshToken();
        rt.setUser(user);
        rt.setTokenHash(passwordResetService.sha256Hex(rawToken));
        rt.setExpiresAt(OffsetDateTime.now().plusNanos(refreshExpirationMs * 1_000_000L));
        rt.setIpAddress(ipAddress);
        rt.setUserAgent(userAgent);
        refreshTokenRepository.save(rt);
        return rawToken;
    }

    public static UserDto toUserDto(User user) {
        List<String> perms = user.getRoles().stream()
            .flatMap(r -> r.getPermissions().stream())
            .map(Permission::getPermissionName)
            .distinct()
            .sorted()
            .toList();
        return new UserDto(
            user.getId(),
            user.getUsername(),
            user.getEmail(),
            user.getFirstName(),
            user.getLastName(),
            user.getPrimaryRole(),
            user.getStatus(),
            user.getPhoneNumber(),
            user.getOrganization(),
            user.isEmailVerified(),
            user.getGoogleSubjectId() != null,
            user.isMustChangePassword(),
            perms,
            user.getCreatedAt(),
            user.getLastLoginAt()
        );
    }

    public static String dashboardForRole(String role) {
        return switch (role) {
            case "PATIENT" -> "/patient/dashboard";
            case "DOCTOR" -> "/doctor/dashboard";
            case "HOSPITAL_STAFF" -> "/hospital/dashboard";
            case "INSURANCE_REVIEWER" -> "/reviewer/dashboard";
            case "ADMIN" -> "/admin/dashboard";
            default -> "/access-denied";
        };
    }

    private String generateUniqueUsername(String email) {
        String base = email.split("@")[0].replaceAll("[^a-zA-Z0-9._-]", "_");
        return base + "_" + UUID.randomUUID().toString().substring(0, 6);
    }
}
