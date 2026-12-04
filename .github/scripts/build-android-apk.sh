#!/usr/bin/env bash
set -euo pipefail

# Standalone Android APK build wrapper for ReShoes Technician.
# Supports both positional arguments and flag-based invocation from any directory:
#   build-android-apk.sh [dist_dir] [out_apk_path] [version_name] [version_code]
#   build-android-apk.sh [--skip-web-build] [--prepare-only] [--release] [--tag v1.0.0] ...

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js is required to run build-android-apk.sh." >&2
  exit 1
fi

# Auto-detect Android SDK path if ANDROID_HOME / ANDROID_SDK_ROOT are unset
if [ -z "${ANDROID_HOME:-}" ] && [ -n "${ANDROID_SDK_ROOT:-}" ]; then
  export ANDROID_HOME="${ANDROID_SDK_ROOT}"
elif [ -z "${ANDROID_HOME:-}" ]; then
  for candidate in \
    "/usr/local/lib/android/sdk" \
    "${HOME:-}/Android/Sdk" \
    "${HOME:-}/Library/Android/sdk"; do
    if [ -d "${candidate}" ]; then
      export ANDROID_HOME="${candidate}"
      break
    fi
  done
fi

if [ -n "${ANDROID_HOME:-}" ] && [ -z "${ANDROID_SDK_ROOT:-}" ]; then
  export ANDROID_SDK_ROOT="${ANDROID_HOME}"
fi

cd "${ROOT_DIR}"

if [ "$#" -eq 0 ]; then
  exec node "${ROOT_DIR}/scripts/build-android-apk.mjs"
fi

if [[ "${1}" == -* ]]; then
  exec node "${ROOT_DIR}/scripts/build-android-apk.mjs" "$@"
fi

DIST_DIR="${1:-dist}"
OUT_APK_PATH="${2:-}"
VERSION_NAME="${3:-}"
VERSION_CODE="${4:-}"

ARGS=(--dist-dir "${DIST_DIR}")

if [ -f "${DIST_DIR}/index.html" ]; then
  ARGS+=(--skip-web-build)
fi

if [ -n "${OUT_APK_PATH}" ]; then
  ARGS+=(--out-apk "${OUT_APK_PATH}")
fi

if [ -n "${VERSION_NAME}" ]; then
  ARGS+=(--version-name "${VERSION_NAME}")
fi

if [ -n "${VERSION_CODE}" ]; then
  ARGS+=(--version-code "${VERSION_CODE}")
fi

exec node "${ROOT_DIR}/scripts/build-android-apk.mjs" "${ARGS[@]}"
