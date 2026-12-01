#!/usr/bin/env bash
# runs every 2 minutes: when GitHub has new commits on branch ulov, pull them and redeploy
cd /opt/ulov || exit 0
exec 9>/tmp/ulov-autodeploy.lock
flock -n 9 || exit 0
GIT_TERMINAL_PROMPT=0 timeout 60 git fetch -q origin ulov || exit 0
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/ulov)" ] && exit 0
git reset -q --hard origin/ulov
bash tools/deploy.sh
