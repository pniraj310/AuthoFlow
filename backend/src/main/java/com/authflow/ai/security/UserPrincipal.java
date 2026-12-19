package com.authflow.ai.security;

import com.authflow.ai.model.AccountStatus;
import com.authflow.ai.model.Permission;
import com.authflow.ai.model.Role;
import com.authflow.ai.model.User;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;
import java.util.*;

public class UserPrincipal implements UserDetails {
    private final User user;
    private final Collection<? extends GrantedAuthority> authorities;

    public UserPrincipal(User user) {
        this.user = user;
        Set<GrantedAuthority> auths = new HashSet<>();
        auths.add(new SimpleGrantedAuthority("ROLE_" + user.getPrimaryRole()));
        for (Role role : user.getRoles()) {
            auths.add(new SimpleGrantedAuthority("ROLE_" + role.getRoleName()));
            for (Permission perm : role.getPermissions()) {
                auths.add(new SimpleGrantedAuthority(perm.getPermissionName()));
            }
        }
        this.authorities = auths;
    }

    public User getUser() { return user; }
    public UUID getId() { return user.getId(); }
    public String getPrimaryRole() { return user.getPrimaryRole(); }
    public int getTokenVersion() { return user.getTokenVersion(); }

    @Override public Collection<? extends GrantedAuthority> getAuthorities() { return authorities; }
    @Override public String getPassword() { return user.getPasswordHash(); }
    @Override public String getUsername() { return user.getEmail(); }
    @Override public boolean isAccountNonExpired() { return user.getDeletedAt() == null; }
    @Override public boolean isAccountNonLocked() { return user.getStatus() != AccountStatus.SUSPENDED; }
    @Override public boolean isCredentialsNonExpired() { return true; }
    @Override public boolean isEnabled() { return user.getStatus() == AccountStatus.ACTIVE && user.isActive(); }
}
