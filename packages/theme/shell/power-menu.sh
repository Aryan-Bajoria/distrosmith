#!/bin/sh
# Offers the ways to leave in the launcher's list. Usage: power-menu 'LOCK COMMAND' LIST COMMAND...
lock=$1
shift
if command -v systemctl >/dev/null; then power=systemctl; else power=loginctl; fi
case $(printf '%s\n' Lock 'Log out' Sleep Restart 'Shut down' | "$@") in
  Lock) exec sh -c "$lock" ;;
  'Log out') exec loginctl terminate-session "${XDG_SESSION_ID:-}" ;;
  Sleep) exec "$power" suspend ;;
  Restart) exec "$power" reboot ;;
  'Shut down') exec "$power" poweroff ;;
esac
