package com.authflow.ai.service;

import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.http.javanet.NetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.Arrays;
import java.util.Collections;
import java.util.Locale;

@Service
public class MessagingService {
    public record VerifiedGoogleIdentity(String sub, String email, String givenName, String familyName, String picture) {}

    @Value("${authflow.google.client-id:}")
    private String googleClientId;

    @Value("${authflow.google.client-secret:}")
    private String googleClientSecret;

    @Value("${authflow.google.redirect-uri:}")
    private String googleRedirectUri;

    public String getGoogleClientId() {
        return (googleClientId == null || googleClientId.isBlank()) ? null : googleClientId.trim();
    }

    public boolean isGoogleCodeFlowEnabled() {
        return getGoogleClientId() != null
            && googleClientSecret != null && !googleClientSecret.isBlank()
            && googleRedirectUri != null && !googleRedirectUri.isBlank();
    }

    public String normalizePhoneE164(String rawPhone, String countryCode) {
        if (rawPhone == null || rawPhone.isBlank()) return null;
        String compact = rawPhone.trim().replaceAll("[\\s().-]", "");
        String normalized;
        if (compact.startsWith("+")) {
            normalized = compact;
        } else if (compact.startsWith("00")) {
            normalized = "+" + compact.substring(2);
        } else {
            String cc = (countryCode == null || countryCode.isBlank()) ? "+91" : countryCode.trim().replaceAll("[^\\d+]", "");
            if (!cc.startsWith("+")) cc = "+" + cc;
            String national = compact.replaceFirst("^0+", "");
            normalized = cc + national;
        }
        return normalized.matches("^\\+[1-9]\\d{7,14}$") ? normalized : null;
    }

    public VerifiedGoogleIdentity verifyGoogleIdToken(String credential) {
        String clientId = getGoogleClientId();
        if (clientId == null) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Google OAuth 2.0 is not configured");
        }
        try {
            GoogleIdTokenVerifier verifier = new GoogleIdTokenVerifier.Builder(new NetHttpTransport(), GsonFactory.getDefaultInstance())
                .setAudience(Collections.singletonList(clientId))
                .setIssuers(Arrays.asList("https://accounts.google.com", "accounts.google.com"))
                .build();
            GoogleIdToken idToken = verifier.verify(credential);
            if (idToken == null) {
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid Google ID token");
            }
            GoogleIdToken.Payload payload = idToken.getPayload();
            if (!Boolean.TRUE.equals(payload.getEmailVerified()) || payload.getEmail() == null) {
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Google account email is not verified");
            }
            String email = payload.getEmail().trim().toLowerCase(Locale.ROOT);
            String given = payload.get("given_name") != null ? payload.get("given_name").toString().trim() : "Patient";
            String family = payload.get("family_name") != null ? payload.get("family_name").toString().trim() : "User";
            String picture = payload.get("picture") != null ? payload.get("picture").toString().trim() : null;
            return new VerifiedGoogleIdentity(payload.getSubject(), email, given, family, picture);
        } catch (ResponseStatusException rse) {
            throw rse;
        } catch (Exception ex) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Google token verification failed");
        }
    }
}
