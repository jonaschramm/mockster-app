#!/bin/sh
# Veroeffentlicht den Dateistand von main als neuen Commit im oeffentlichen Repo (Remote "public").
# Die private Historie wird nicht uebertragen, Autor ist die GitHub-noreply-Adresse.
set -e
cd "$(git rev-parse --show-toplevel)"

if git grep -nIiE "client_secret|refresh_token\"[[:space:]]*:|BEGIN (RSA|OPENSSH)" main -- . ':!scripts/publish.sh' >/dev/null; then
  echo "Abbruch: moegliches Geheimnis in main" >&2
  git grep -nIiE "client_secret|refresh_token\"[[:space:]]*:|BEGIN (RSA|OPENSSH)" main -- . ':!scripts/publish.sh' >&2
  exit 1
fi

git fetch -q public 2>/dev/null || true
tree=$(git rev-parse 'main^{tree}')
src=$(git rev-parse --short main)
parent=""
if git rev-parse -q --verify refs/remotes/public/main >/dev/null; then
  if [ "$(git rev-parse 'public/main^{tree}')" = "$tree" ]; then echo "Nichts Neues."; exit 0; fi
  parent="-p $(git rev-parse public/main)"
fi

export GIT_AUTHOR_NAME=jonaschramm GIT_COMMITTER_NAME=jonaschramm
export GIT_AUTHOR_EMAIL=285050198+jonaschramm@users.noreply.github.com
export GIT_COMMITTER_EMAIL=$GIT_AUTHOR_EMAIL
msg=$(printf 'Stand %s\n\n%s%s' "$src" "$(git log -1 --format=%s main)" "${PUBLISH_TRAILER:+

$PUBLISH_TRAILER}")
commit=$(git commit-tree "$tree" $parent -m "$msg")
git push public "$commit:refs/heads/main"
echo "Veroeffentlicht: $src -> public/main $(git rev-parse --short "$commit")"
