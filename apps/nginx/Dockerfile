# ==============================================================================
# LearnioX Nginx Ingress Reverse Proxy Dockerfile
# ==============================================================================

FROM nginx:stable-alpine

# Install curl for container healthchecking
RUN apk upgrade --no-cache && apk add --no-cache curl

# Copy custom Nginx configuration files
COPY nginx.conf /etc/nginx/nginx.conf
COPY conf.d/ /etc/nginx/conf.d/

# Create upload directory mount point
RUN mkdir -p /app/uploads

EXPOSE 80 443

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -f http://localhost/health || exit 1

CMD ["nginx", "-g", "daemon off;"]
