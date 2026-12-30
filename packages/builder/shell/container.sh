#!/bin/bash
# Prepares the tools container once, then runs the build in it.
# Usage: container.sh ENGINE JOB_DIRECTORY CACHE_DIRECTORY TOOLS_IMAGE
set -euo pipefail
engine=$1 job=$2 cache=$3 image=$4
proxies=()
for name in HTTP_PROXY HTTPS_PROXY NO_PROXY http_proxy https_proxy no_proxy; do [ -z "${!name:-}" ] || proxies+=("$name=${!name}"); done
if ! "$engine" image inspect "$image" >/dev/null 2>&1; then
  echo "::stage tools running"
  "$engine" build --network host "${proxies[@]/#/--build-arg=}" -t "$image" -f "$job/tools/Dockerfile" "$job/tools" 2>&1
  echo "::stage tools done"
fi
. "$job/env.sh"
source_mount=()
[ -z "$SOURCE_IMAGE" ] || source_mount=(-v "$SOURCE_IMAGE:$SOURCE_IMAGE:ro")
exec "$engine" run --rm --init --privileged --network host --name "distrosmith-$(basename "$job")" "${proxies[@]/#/--env=}" \
  -v "$job:$job" -v "$cache:$cache" "${source_mount[@]}" "$image" bash "$job/runner.sh" "$job" "$cache"
