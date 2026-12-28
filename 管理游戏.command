#!/bin/zsh -l
cd "${0:A:h}" || exit 1
if curl --noproxy '*' -fsS http://127.0.0.1:4173/healthz | grep -q '"ok":true'; then
  open http://127.0.0.1:4173/manage
else
  export SGS_PAGE=/manage
  exec ./启动游戏.command
fi
