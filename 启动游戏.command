#!/bin/zsh -l
cd "${0:A:h}" || exit 1
if ! command -v node >/dev/null || [[ $(node -p 'Number(process.versions.node.split(".")[0])') -lt 24 ]]; then
  if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
    source "$HOME/.nvm/nvm.sh"
    nvm use 24 >/dev/null
  fi
fi
if ! command -v node >/dev/null || [[ $(node -p 'Number(process.versions.node.split(".")[0])') -lt 24 ]]; then
  echo "需要 Node.js 24 或更新版本。"; exit 1
fi
port=${PORT:-4173}
base="http://127.0.0.1:$port"
url="$base${SGS_PAGE:-/}"
if curl --noproxy '*' --silent --fail "$base/healthz" | grep -q '"ok":true'; then
  open "$url"
  exit 0
fi
if [[ ! -d node_modules ]]; then npm ci --no-fund --no-audit || exit 1; fi
if [[ ! -f dist/index.html ]]; then npm run build || exit 1; fi
echo '游戏服务仅供本机和同一局域网的朋友使用。按 Ctrl+C 退出。'
( for i in {1..20}; do
    sleep .5
    if curl --noproxy '*' -fsS "$base/healthz" 2>/dev/null | grep -q '"ok":true'; then open "$url"; break; fi
  done ) &
exec node server/main.ts --lan
