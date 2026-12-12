#!/usr/bin/env bash
# Run after the atomic upgrade. Leave the deployed release unchanged.
set -euo pipefail
release=learniox-staging
tag=${1:?Expected image tag is required}
for component in gateway server worker ai live client; do
  deployment="deployment/$release-$component"
  kubectl -n "$release" rollout status "$deployment" --timeout=5m
  actual=$(kubectl -n "$release" get "$deployment" -o jsonpath='{.spec.template.spec.containers[0].image}')
  [[ "$actual" == *":$tag" ]] || { echo "::error::Unexpected image tag on $deployment"; exit 1; }
done

history=$(helm history "$release" -n "$release" -o json)
jq -e 'max_by(.revision).status == "deployed"' <<<"$history" >/dev/null
previous=$(jq -r '[.[] | select(.status == "superseded")] | max_by(.revision).revision // empty' <<<"$history")
if [[ -z "$previous" ]]; then
  echo "::warning::No previous successful staging revision available for rollback"
  exit 0
fi
[[ "$previous" =~ ^[1-9][0-9]*$ ]]
helm rollback "$release" "$previous" -n "$release" --dry-run
echo "Staging rollback dry run completed for revision $previous"
