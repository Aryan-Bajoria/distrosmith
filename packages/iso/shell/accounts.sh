# Creates users the way this distribution expects.
# shellcheck shell=sh
. /etc/distrosmith/install.conf

create_user() {
  for group in $GROUPS_DEFAULT; do getent group "$group" >/dev/null || groupadd -r "$group"; done
  useradd -m -U -s "$LOGIN_SHELL" -G "$(echo "$GROUPS_DEFAULT" | tr ' ' ',')" "$1"
}
