#!/usr/bin/env bash
# Sets or changes the Owner's password. Only its hash is stored.
set -euo pipefail
source "$(dirname "$0")/common.sh"

read -rsp "New password: " password </dev/tty; echo
read -rsp "Repeat it: " repeated </dev/tty; echo
[[ -n $password ]] || { echo "The password must not be empty." >&2; exit 1; }
[[ $password == "$repeated" ]] || { echo "The two entries differ." >&2; exit 1; }

docker image inspect bookshelf:current >/dev/null 2>&1 || docker build -t bookshelf:current "$REPO_DIR"
hash=$(printf '%s\n' "$password" | docker run --rm -i bookshelf:current hash-password | grep '^\$argon2id\$')

# Single quotes keep Compose from reading the $ signs in the hash as variables.
sed -i '/^BOOKSHELF_PASSWORD_HASH=/d' "$SETTINGS"
printf "BOOKSHELF_PASSWORD_HASH='%s'\n" "$hash" >>"$SETTINGS"

compose up -d
wait_until_healthy && echo "The password is set and Bookshelf is running."
