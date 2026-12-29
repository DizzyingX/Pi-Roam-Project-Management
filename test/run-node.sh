#!/bin/sh
# Prefer the active toolchain. Pi Roam's CLI install also ships a compatible Node.
set -eu
if ! node -e 'const [a,b,c]=process.versions.node.split(".").map(Number); process.exit(a>26||a===26&&(b>15||b===15&&c>=1)?0:1)' && [ -x "$HOME/.local/share/pi/install/current/node/bin/node" ]; then
  export PATH="$HOME/.local/share/pi/install/current/node/bin:$PATH"
fi
exec "$@"
