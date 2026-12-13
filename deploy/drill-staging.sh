#!/usr/bin/env bash
# Exercise the actual Helm chart with disposable HTTP fixtures, never staging credentials.
set -euo pipefail
[[ "$(kubectl config current-context)" == kind-learniox-drill ]] || exit 1
release=learniox-staging
kubectl create namespace "$release"
kubectl -n "$release" create secret generic "$release-secrets" --from-literal=DRILL=1
docker build -t learniox-drill:first -t learniox-drill:second - <<'DOCKER'
FROM busybox:1.37
RUN mkdir /web && cd /web && for path in health ready index.html; do echo ok > "$path"; done && \
    printf '#!/bin/sh\ntest "$DRILL" = 1 && test "$AUTO_SEED" = false\n' >/bin/alembic && chmod +x /bin/alembic
USER 1001
CMD ["sh", "-c", "for port in 8000 8001 8003 8080 3000; do httpd -p $port -h /web; done; exec sleep 3600"]
DOCKER
kind load docker-image --name learniox-drill learniox-drill:first learniox-drill:second
for tag in first second; do
  args=()
  for service in apiGateway serverService aiService liveService clientService taskWorker; do
    args+=(--set "$service.replicaCount=1,$service.image.repository=learniox-drill,$service.image.tag=$tag")
    if [[ "$service" != taskWorker ]]; then
      args+=(--set "$service.autoscaling.enabled=false,$service.probes.readiness.initialDelaySeconds=1")
    fi
  done
  helm upgrade --install "$release" deploy/helm/learniox -n "$release" --atomic --timeout 3m \
    --set 'serverService.persistence.enabled=false,pgbouncer.enabled=false,ingress.enabled=false,podDisruptionBudgets.enabled=false' \
    --set-json 'taskWorker.command=["sleep","3600"]' "${args[@]}"
  bash deploy/verify-staging.sh "$tag"
done
helm rollback "$release" 1 -n "$release" --wait --timeout 3m
bash deploy/verify-staging.sh first
