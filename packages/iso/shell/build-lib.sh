# Sourced by every build stage. Runs on the build host, as root.
# ROOT: root filesystem being built. IMAGE: image contents. STAGE: this stage's files.
# CACHE: downloads kept between builds. WORK: scratch space. OUT: finished files.
: "${ROOT:?}" "${IMAGE:?}" "${WORK:?}" "${OUT:?}"
export LC_ALL=C.UTF-8 TZ=UTC
umask 022

# Lines starting with "::" are read by the build engine.
progress() { echo "::progress $1 ${2:-}"; }
note() { echo "::note $*"; }
fail() { echo "::error $*" >&2; exit 1; }

# Runs a command inside ROOT with its own mounts. pivot_root is used rather than chroot
# so that sandboxing tools such as bubblewrap keep working inside.
in_root() {
  # shellcheck disable=SC2016
  unshare --mount --fork --kill-child --propagation private bash -c '
    set -e
    root=$1; cache=$2; shift 2
    mount --rbind "$root" "$root"
    cd "$root"
    mkdir -p proc sys dev run tmp
    mount -t proc proc proc
    mount --rbind /sys sys
    mount --rbind /dev dev
    mount -t tmpfs tmpfs run
    mount -t tmpfs tmpfs tmp
    if [ -n "$PACKAGE_CACHE" ]; then
      mkdir -p "$cache/packages" ".$PACKAGE_CACHE"
      mount --bind "$cache/packages" ".$PACKAGE_CACHE"
    fi
    resolver=$(mktemp); cp -L /etc/resolv.conf "$resolver"; chmod 644 "$resolver"
    mkdir -p run/build etc
    if [ -L etc/resolv.conf ] || [ ! -e etc/resolv.conf ]; then
      target=$(readlink -m etc/resolv.conf 2>/dev/null || true)
      case "$(readlink etc/resolv.conf || true)" in
        "") touch etc/resolv.conf ;;
        /*) target=".$(readlink etc/resolv.conf)"; mkdir -p "$(dirname "$target")"; cp "$resolver" "$target" ;;
        *) target="etc/$(readlink etc/resolv.conf)"; mkdir -p "$(dirname "$target")"; cp "$resolver" "$target" ;;
      esac
    fi
    if [ ! -L etc/resolv.conf ]; then mount --bind "$resolver" etc/resolv.conf; fi
    if [ -n "$EXTRA_CA" ] && [ -r "$EXTRA_CA" ]; then
      cp "$EXTRA_CA" run/build/ca.crt
      echo "Acquire::https::CAInfo \"/run/build/ca.crt\";" > run/build/apt.conf
      export APT_CONFIG=/run/build/apt.conf SSL_CERT_FILE=/run/build/ca.crt CURL_CA_BUNDLE=/run/build/ca.crt GIT_SSL_CAINFO=/run/build/ca.crt NODE_EXTRA_CA_CERTS=/run/build/ca.crt
    fi
    mkdir tmp/.host
    pivot_root . tmp/.host
    cd /
    export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin HOME=/root
    umount -l /tmp/.host
    rmdir /tmp/.host
    exec "$@"
  ' in_root "$ROOT" "$CACHE" "$@"
}

root_sh() { in_root /bin/sh -euc "$1"; }
root_bash() { in_root /bin/bash -euo pipefail -c "$1"; }

# Calls functions from the distribution's adapter inside ROOT.
adapter() { root_sh ". /usr/lib/distrosmith/distro.sh; $1"; }

retry() {
  local attempt
  for attempt in 1 2 3; do
    "$@" && return 0
    note "Attempt $attempt failed, trying again"
    sleep $((attempt * 4))
  done
  return 1
}
