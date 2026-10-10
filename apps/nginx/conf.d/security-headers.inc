# ==============================================================================
# LearnioX Edge Security Headers (SEC-04)
# ==============================================================================

# Prevent MIME-type sniffing
add_header X-Content-Type-Options "nosniff" always;

# Clickjacking protection (SAMEORIGIN allows classroom video player/iframe previews)
add_header X-Frame-Options "SAMEORIGIN" always;

# Cross-Site Scripting filter protection
add_header X-XSS-Protection "1; mode=block" always;

# Strict referrer policy protecting internal paths while allowing secure cross-origin API calls
add_header Referrer-Policy "strict-origin-when-cross-origin" always;

# Permissions Policy: allows camera and microphone for live classroom WebRTC while restricting sensitive hardware
add_header Permissions-Policy "camera=(self), microphone=(self), geolocation=(), payment=(self)" always;

# Cross-Origin Opener Policy: enables secure OAuth popups (e.g. Google Login) without window hijacking
add_header Cross-Origin-Opener-Policy "same-origin-allow-popups" always;

# HSTS: Strict-Transport-Security is dynamically populated only when request is served over HTTPS
# Evaluates to empty string on local development HTTP (preventing localhost TLS lock-out)
add_header Strict-Transport-Security $hsts_header always;
