#!/usr/bin/env bash
# push reports/*.json|log to the "reports" branch; HEAD and working tree are untouched, .env never leaves the server
cd /opt/ulov || exit 0
export GIT_INDEX_FILE=/tmp/ulov-report-index
git read-tree HEAD && git add -f reports/*.log reports/*.json 2>/dev/null
C=$(git -c user.name=server -c user.email=server@ulov commit-tree "$(git write-tree)" -p HEAD -m "server report $(date -Is)")
GIT_TERMINAL_PROMPT=0 timeout 20 git push -q -f origin "$C:refs/heads/ulov-reports" </dev/null >/dev/null 2>&1 && echo "report pushed" || true
