# ==============================================================================
# LearnioX Nginx Ingress Reverse Proxy Dockerfile
# ==============================================================================

FROM nginx:stable-alpine

# Install curl and openssl (auto-generates localhost dev TLS cert if none mounted)
RUN apk upgrade --no-cache && apk add --no-cache curl openssl

# Copy custom Nginx configuration files and TLS bootstrap entrypoint
COPY nginx.conf /etc/nginx/nginx.conf
COPY conf.d/ /etc/nginx/conf.d/
COPY docker-entrypoint.d/ /docker-entrypoint.d/
RUN sed -i 's/\r$//' /docker-entrypoint.d/*.sh && chmod +x /docker-entrypoint.d/*.sh

# Create upload directory mount point
RUN mkdir -p /app/uploads

EXPOSE 80 443

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -f http://localhost/health || exit 1

CMD ["nginx", "-g", "daemon off;"]
