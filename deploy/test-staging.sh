#!/usr/bin/env bash
set -euo pipefail
kubectl() {
  if [[ $3 == get ]]; then
    if [[ $4 == deployment/learniox-staging-worker && $CASE == mismatch ]]; then
      echo image:old
    else
      echo image:sha-test
    fi
  elif [[ $CASE == timeout ]]; then
    return 1
  fi
}
helm() {
  if [[ $1 == history ]]; then
    case $CASE in
      initial) echo '[{"revision":1,"status":"deployed"}]' ;;
      failed) echo '[{"revision":2,"status":"failed"}]' ;;
      *) echo '[{"revision":1,"status":"superseded"},{"revision":2,"status":"failed"},{"revision":3,"status":"deployed"}]' ;;
    esac
  else
    [[ "$*" == "rollback learniox-staging 1 -n learniox-staging --dry-run" ]] || return 1
    [[ $CASE != invalid ]]
  fi
}
export -f kubectl helm
verify() { CASE=$1 bash deploy/verify-staging.sh sha-test; }
result=$(verify success)
grep -q 'completed for revision 1' <<<"$result"
result=$(verify initial)
grep -q 'No previous' <<<"$result"
for scenario in mismatch timeout failed invalid; do
  if verify "$scenario" >/dev/null; then
    echo "Unexpected success for $scenario"
    exit 1
  fi
done
