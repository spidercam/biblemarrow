#!/usr/bin/env bash
# Overlap independent build and verification steps on the same runner.
set -euo pipefail
checks="${RUNNER_TEMP:?}/pages-checks"

start_check() {
  local name=$1
  shift
  # A runner step cannot wait on a previous step's children. Publish the exit
  # status atomically, and fail closed if a worker dies without writing it.
  (
    status=0
    "$@" || status=$?
    echo "$status" > "$checks/$name.tmp"
    mv "$checks/$name.tmp" "$checks/$name.status"
  ) </dev/null > "$checks/$name.log" 2>&1 &
}

wait_check() {
  local task=$1
  until [[ -f "$checks/$task.status" || $SECONDS -ge 180 ]]; do sleep 0.25; done
  echo "::group::$task"
  cat "$checks/$task.log"
  echo "::endgroup::"
  if [[ ! -f "$checks/$task.status" ]] || [[ "$(<"$checks/$task.status")" != 0 ]]; then
    echo "::error::$task failed or timed out"
    return 1
  fi
}

mkdir -p "$checks"
case "${1:?}" in
  blood)
    # Each Blood process auto-syncs its own workspace. MemFs tests need only source.
    for task in test check; do
      mkdir -p "$checks/$task"
      cp -R src package.blood package.lock "$checks/$task/"
    done
    (cd "$checks/test" && start_check test blood test)
    (cd "$checks/check" && start_check check bash -ec 'blood check && blood lint')
    ;;
  build)
    start_check build bash scripts/ci-build.sh
    ;;
  export)
    wait_check build
    seconds=$(<"$checks/build.seconds")
    echo "SITE_BUILD_SECONDS=$seconds" >> "$GITHUB_ENV"
    start_check export "$RUNNER_TEMP/bin/site" --check-export
    ;;
  wait)
    failed=0
    if [[ "${SKIP_BLOOD_CHECKS:-}" == "true" ]]; then
      tasks=(export)
    else
      tasks=(test check export)
    fi
    for task in "${tasks[@]}"; do
      wait_check "$task" || failed=1
    done
    exit "$failed"
    ;;
  *) exit 2 ;;
esac
