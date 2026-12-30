#!/bin/bash
# Runs the stages of one build, as root. Usage: runner.sh JOB_DIRECTORY CACHE_DIRECTORY
# Every stage writes its own overlay layer, named after a hash of everything that went into it.
# Lines starting with "::" are read by the build engine; the "control" file carries its commands back.
set -uo pipefail
JOB=$(realpath "$1") STORE=$(realpath "$2")
. "$JOB/env.sh"
LAYERS=${STORE:?}/layers
WORK=${STORE:?}/work/${BUILD_ID:?}
CACHE=${STORE:?}/downloads/${FAMILY:?}
OUT=${JOB:?}/out
ROOT=$WORK/root
IMAGE=$WORK/image
export ROOT IMAGE WORK CACHE OUT
OWNER=$(stat -c %u:%g "$JOB")
stage_pid=

say() { echo "::$*"; }
release_mounts() {
  local point
  for point in $(awk -v base="$WORK/" 'index($2, base) == 1 {print $2}' /proc/mounts | sort -r); do umount -l "$point" 2>/dev/null; done
}
# Never deletes through a mount: a leftover one would lead into the host.
remove_work() {
  release_mounts
  if grep -q " $WORK/" /proc/mounts; then say note "Working files are still mounted and were left in place"; return; fi
  rm -rf --one-file-system "${WORK:?}"
}
drop_layer() { rm -rf --one-file-system "${LAYERS:?}/${1:?}"; }
cleanup() {
  [ -z "$stage_pid" ] || { kill -CONT -- "-$stage_pid"; kill -KILL -- "-$stage_pid"; } 2>/dev/null
  cd /
  remove_work
  chown -R "$OWNER" "$OUT"
}

mkdir -p "$LAYERS" "$OUT" "$CACHE"
exec 9> "$STORE/lock"
command -v flock >/dev/null || { say error "The flock tool is missing. It is part of util-linux."; exit 1; }
flock -n 9 || { say error "Another build is using this cache"; exit 1; }
trap cleanup EXIT
trap 'exit 130' INT TERM HUP
mkdir -p "$ROOT" "$IMAGE" "$WORK/empty"

# The newer mount interface cuts options off at 255 characters, too few for many layers.
mount_overlay() { LIBMOUNT_FORCE_MOUNT2=always mount -t overlay -o "$@"; }

mount_tree() { # mount point, layers (newest first), writable layer or nothing
  local target=$1 lower=$2 upper=${3:-}
  ! mountpoint -q "$target" || umount -l "$target"
  cd "$LAYERS" || exit 1
  if [ -n "$upper" ]; then
    if [ -n "$lower" ]; then mount_overlay "lowerdir=$lower,upperdir=$upper/diff,workdir=$upper/work" overlay "$target"
    else mount --bind "$upper/diff" "$target"; fi
  elif [ -n "$lower" ]; then mount_overlay "ro,lowerdir=$lower:$WORK/empty" overlay "$target"; fi
}

# Runs a stage in its own process group while watching for pause, resume and cancel.
run_stage() {
  local command state=running status
  : > "$JOB/control"
  # shellcheck disable=SC2016
  STAGE=$1 setsid bash -euo pipefail -c '. "$1/build-lib.sh"; . "$2"' stage "$JOB" "$1/script.sh" < /dev/null 2>&1 9>&- &
  stage_pid=$!
  while kill -0 "$stage_pid" 2>/dev/null; do
    command=$(cat "$JOB/control" 2>/dev/null)
    case "$command:$state" in
      pause:running) kill -STOP -- "-$stage_pid"; state=paused; say paused ;;
      resume:paused) kill -CONT -- "-$stage_pid"; state=running; say resumed ;;
      cancel:*) say cancelled; exit 130 ;;
    esac
    sleep 0.3
  done
  wait "$stage_pid"; status=$?
  stage_pid=
  return $status
}

copy_files() { # from, into
  tar -C "$1" --owner=0 --group=0 --numeric-owner --mtime="@$SOURCE_DATE_EPOCH" -cf - . | tar -C "$2" --keep-directory-symlink --no-overwrite-dir -xpf -
}

# Removes layers this build does not need: unused for two weeks, or the
# oldest while the cache is over its limit or the disk has little room left.
CACHE_LIMIT_KB=$((20 * 1024 * 1024)) ROOM_NEEDED_KB=$((12 * 1024 * 1024))
trim_cache() {
  local used size layer now room
  used=" $(cut -f3 "$JOB/stages.tsv" | cut -c1-16 | tr '\n' ' ')"
  size=$(du -sk "$LAYERS" | cut -f1) now=$(date +%s)
  for layer in $(find "$LAYERS" -mindepth 2 -maxdepth 2 -name complete -printf '%T@ %h\n' | sort -n | sed 's|.*/||'); do
    case "$used" in *" $layer "*) continue ;; esac
    room=$(df -k --output=avail "$LAYERS" | tail -n 1)
    if [ "$size" -gt "$CACHE_LIMIT_KB" ] || [ "$room" -lt "$ROOM_NEEDED_KB" ]; then size=$((size - $(du -sk "$LAYERS/$layer" | cut -f1)))
    elif [ $((now - $(stat -c %Y "$LAYERS/$layer/complete"))) -lt 1209600 ]; then continue; fi
    drop_layer "$layer"
  done
}
trim_cache

root_layers= image_layers=
while IFS=$'\t' read -r id tree key; do
  layer=${key:0:16}
  if [ "$tree" != output ] && [ -e "$LAYERS/$layer/complete" ]; then
    touch "$LAYERS/$layer/complete"
    say stage "$id" cached
  else
    say stage "$id" running
    drop_layer "$layer"
    [ "$tree" = output ] || mkdir -p "$LAYERS/$layer/diff" "$LAYERS/$layer/work"
    target=
    case "$tree" in
      root) mount_tree "$ROOT" "$root_layers" "$layer"; target=$ROOT ;;
      image) mount_tree "$ROOT" "$root_layers"; mount_tree "$IMAGE" "$image_layers" "$layer"; target=$IMAGE ;;
      output) mount_tree "$ROOT" "$root_layers"; mount_tree "$IMAGE" "$image_layers" ;;
    esac || { say error "The build could not mount its working files"; exit 1; }
    stage=$JOB/stages/$id
    if [ -n "$target" ] && [ -d "$stage/files" ]; then
      copy_files "$stage/files" "$target" || { say error "Files for this stage could not be copied"; exit 1; }
    fi
    if ! run_stage "$stage"; then
      cd /; release_mounts
      drop_layer "$layer"
      say stage "$id" failed
      exit 1
    fi
    cd /; release_mounts
    if [ "$tree" != output ]; then rm -rf "${LAYERS:?}/${layer:?}/work"; touch "$LAYERS/$layer/complete"; fi
    say stage "$id" "done"
  fi
  case "$tree" in root) root_layers="$layer/diff${root_layers:+:$root_layers}" ;; image) image_layers="$layer/diff${image_layers:+:$image_layers}" ;; esac
done < "$JOB/stages.tsv"

say finished
