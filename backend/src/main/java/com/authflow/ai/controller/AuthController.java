package com.authflow.ai.controller;

import com.authflow.ai.dto.AuthDtos.AuthResponse;
import com.authflow.ai.dto.AuthDtos.GoogleAuthRequest;
import com.authflow.ai.dto.AuthDtos.UserDto;
import com.authflow.ai.security.UserPrincipal;
import com.authflow.ai.service.AuthService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.util.Arrays;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private static final String REFRESH_COOKIE = "authflow_refresh";

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @GetMapping("/config")
    public ResponseEntity<Map<String, Object>> authConfig() {
        return ResponseEntity.ok(authService.getAuthConfig());
    }

    @PostMapping("/google")
    public ResponseEntity<AuthResponse> googleAuth(
        @Valid @RequestBody GoogleAuthRequest request,
        HttpServletRequest httpReq,
        HttpServletResponse httpRes
    ) {
        AuthService.LoginOutcome outcome = authService.authenticateWithGoogle(
            request,
            httpReq.getRemoteAddr(),
            httpReq.getHeader("User-Agent")
        );
        attachRefreshCookie(httpRes, outcome.rawRefreshToken(), httpReq.isSecure());
        return ResponseEntity.status(outcome.created() ? 201 : 200).body(outcome.response());
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthResponse> refresh(
        HttpServletRequest httpReq,
        HttpServletResponse httpRes
    ) {
        String rawRefresh = extractCookie(httpReq, REFRESH_COOKIE);
        AuthService.LoginOutcome outcome = authService.refreshSession(
            rawRefresh,
            httpReq.getRemoteAddr(),
            httpReq.getHeader("User-Agent")
        );
        attachRefreshCookie(httpRes, outcome.rawRefreshToken(), httpReq.isSecure());
        return ResponseEntity.ok(outcome.response());
    }

    @PostMapping("/logout")
    public ResponseEntity<Map<String, Object>> logout(
        @AuthenticationPrincipal UserPrincipal principal,
        HttpServletRequest httpReq,
        HttpServletResponse httpRes
    ) {
        String rawRefresh = extractCookie(httpReq, REFRESH_COOKIE);
        authService.logout(principal != null ? principal.getUser() : null, rawRefresh, httpReq.getRemoteAddr());
        clearRefreshCookie(httpRes, httpReq.isSecure());
        return ResponseEntity.ok(Map.of("success", true, "message", "Logged out successfully"));
    }

    @GetMapping("/me")
    public ResponseEntity<UserDto> me(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(AuthService.toUserDto(principal.getUser()));
    }

    private void attachRefreshCookie(HttpServletResponse res, String rawToken, boolean secure) {
        ResponseCookie cookie = ResponseCookie.from(REFRESH_COOKIE, rawToken)
            .httpOnly(true)
            .secure(secure)
            .sameSite(secure ? "None" : "Lax")
            .path("/api/auth")
            .maxAge(Duration.ofDays(7))
            .build();
        res.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private void clearRefreshCookie(HttpServletResponse res, boolean secure) {
        ResponseCookie cookie = ResponseCookie.from(REFRESH_COOKIE, "")
            .httpOnly(true)
            .secure(secure)
            .sameSite(secure ? "None" : "Lax")
            .path("/api/auth")
            .maxAge(0)
            .build();
        res.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private String extractCookie(HttpServletRequest req, String name) {
        if (req.getCookies() == null) return null;
        return Arrays.stream(req.getCookies())
            .filter(c -> name.equals(c.getName()))
            .map(Cookie::getValue)
            .findFirst()
            .orElse(null);
    }
}
