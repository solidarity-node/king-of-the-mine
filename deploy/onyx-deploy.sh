#!/bin/sh
# Deploys the King of the Mine packages on Onyx with gnokey, signed by the admin key
# (deploy/README.md). Run it from the admin's
# computer, in a clean copy of the commit to release.
#
#   deploy/onyx-deploy.sh <admin key name in gnokey>
#
# It registers the namespace, then adds each package in the order of their
# imports, skipping those already on chain: run it again after an error. On
# Onyx a new package waits a few seconds for the gpao oracle to activate it
# (code_submission_policy = inert); a package whose import is not active yet
# fails in simulation, which costs nothing: wait a minute and run it again.
set -eu
KEY=${1:?usage: deploy/onyx-deploy.sh <admin key name in gnokey>}
RPC=${RPC:-https://rpc.onyx.testnets.gno.land:443}
CHAIN=${CHAIN:-onyx-1}
NS=nym-kingofthemine042
cd "$(dirname "$0")/../gno"

# Whether a package is on chain: its files can be listed.
exists() { gnokey query vm/qfile -data "gno.land/$1" -remote "$RPC" 2>/dev/null | grep -q '\.gno'; }

if exists "p/$NS/packed/v1"; then
  echo "namespace $NS: in use already"
else
  echo "namespace $NS: registering (free, only the fee)"
  gnokey maketx call -pkgpath gno.land/r/sys/namereg/v0 -func Register -args "$NS" \
    -gas-wanted 20000000 -gas-fee 20000ugnot -broadcast -chainid "$CHAIN" -remote "$RPC" "$KEY" ||
    echo "(Register failed: if the namespace is yours already, carry on)"
fi

for pkg in "p/$NS/codec/v1" "p/$NS/packed/v1" "p/$NS/elo/v1" "p/$NS/art/v1" "p/$NS/glossary/v1" "r/$NS/players" "r/$NS/game/v1" "r/$NS/shop/v1" "r/$NS/campaign/v1"; do
  if exists "$pkg"; then
    echo "$pkg: on chain already"
    continue
  fi
  echo "$pkg: deploying"
  gnokey maketx addpkg -pkgdir "$pkg" -pkgpath "gno.land/$pkg" \
    -gas-wanted 400000000 -gas-fee 400000ugnot -broadcast -chainid "$CHAIN" -remote "$RPC" "$KEY"
  printf '%s: waiting for its activation' "$pkg"
  tries=0
  until exists "$pkg"; do
    tries=$((tries + 1))
    if [ "$tries" -gt 60 ]; then
      echo
      echo "$pkg: not active after 5 minutes; check https://gpas.latest.testnets.gno.land, then run this again"
      exit 1
    fi
    printf '.'
    sleep 5
  done
  echo " active"
done
echo "All the packages are on $CHAIN. Next: the admin setup (deploy/README.md, step 3)."
