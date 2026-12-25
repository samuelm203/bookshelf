#!/usr/bin/env bash
# Turns a fresh Ubuntu server into the bookshelf server. Safe to run again.
#   sudo bash setup.sh bookshelf.example.com
set -euo pipefail

domain=${1:-}
[[ $EUID -eq 0 ]] || { echo "Run this with sudo." >&2; exit 1; }
[[ $domain =~ ^[A-Za-z0-9.-]+$ ]] || { echo "Usage: sudo bash setup.sh <domain>" >&2; exit 1; }

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q docker.io docker-compose-v2 git sqlite3 curl age jq

# The smallest servers have only 1 GB of memory, which is tight for the app and an update at once.
if (($(awk '/MemTotal/ {print $2}' /proc/meminfo) < 3000000)) && [[ ! -f /swapfile ]]; then
  fallocate -l 3G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo "/swapfile none swap sw 0 0" >>/etc/fstab
fi

[[ -d /opt/bookshelf ]] || git clone https://github.com/samuelm203/bookshelf /opt/bookshelf
source /opt/bookshelf/deploy/common.sh

mkdir -p "$DATA_DIR"
touch "$SETTINGS"
chmod 600 "$SETTINGS"
sed -i '/^DOMAIN=/d' "$SETTINGS"
echo "DOMAIN=$domain" >>"$SETTINGS"

cp "$REPO_DIR"/deploy/bookshelf-nightly.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now bookshelf-nightly.timer

commit=$(git -C "$REPO_DIR" rev-parse HEAD)
fetch_image "$commit" || { echo "The image of $commit could not be downloaded; GitHub may still be building it. Try again in a few minutes." >&2; exit 1; }
grep -q '^BOOKSHELF_PASSWORD_HASH=' "$SETTINGS" || "$REPO_DIR/deploy/set-password.sh"
compose up -d
wait_until_healthy
echo "$commit" >"$DATA_DIR/.deployed"
echo "bookshelf is running at https://$domain"
