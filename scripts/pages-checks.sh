#!/usr/bin/env bash
# Checks can overlap the artifact upload. Only the final gate authorizes deployment.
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

case "${1:?}" in
  blood)
    mkdir -p "$checks"
    # Each Blood process auto-syncs its own workspace. MemFs tests need only source.
    for task in test check; do
      mkdir -p "$checks/$task"
      cp -R src package.blood package.lock "$checks/$task/"
    done
    (cd "$checks/test" && start_check test blood test)
    (cd "$checks/check" && start_check check bash -ec 'blood check && blood lint')
    ;;
  export)
    mkdir -p "$checks"
    if [[ -x "${RUNNER_TEMP}/bin/check-export" ]]; then
      start_check export "${RUNNER_TEMP}/bin/check-export"
    else
      start_check export blood run --release biblemarrow.check_export.main
    fi
    ;;
  wait)
    failed=0
    if [[ "${SKIP_BLOOD_CHECKS:-}" == "true" ]]; then
      tasks=(export)
    else
      tasks=(test check export)
    fi
    for task in "${tasks[@]}"; do
      until [[ -f "$checks/$task.status" || $SECONDS -ge 180 ]]; do sleep 0.25; done
      echo "::group::$task"
      cat "$checks/$task.log"
      echo "::endgroup::"
      if [[ ! -f "$checks/$task.status" ]] || [[ "$(<"$checks/$task.status")" != 0 ]]; then
        echo "::error::$task failed or timed out"
        failed=1
      fi
    done
    exit "$failed"
    ;;
  *) exit 2 ;;
esac
