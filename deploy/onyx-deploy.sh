#!/bin/sh
# Deploys the King of the Mine packages on Onyx with gnokey, signed by the admin key
# (deploy/README.md). Run it from the admin's
# computer, in a clean copy of the commit to release.
#
#   deploy/onyx-deploy.sh <admin key name in gnokey>
#
# On the mainnet, with the same key:
#
#   RPC=https://rpc.gno.land:443 CHAIN=gnoland-1 deploy/onyx-deploy.sh <admin key name>
#
# It asks the admin key's password once, checks it on this computer, and hands
# it to each gnokey call on its standard input; the password is never written
# to a file. When Onyx does not answer, it tries again, up to 20 times.
#
# It registers the namespace, then sends every package in the order of their
# imports, skipping those already on chain: run it again after an error. On
# Onyx a new package waits for the gpao oracle to activate it
# (code_submission_policy = inert): a few seconds when the oracle runs, much
# longer when it is behind. A package that waits is not sent again.
set -eu
KEY=${1:?usage: deploy/onyx-deploy.sh <admin key name in gnokey>}
RPC=${RPC:-https://rpc.onyx.testnets.gno.land:443}
CHAIN=${CHAIN:-onyx-1}
NS=nym-kingofthemine042
cd "$(dirname "$0")/../gno"

ADDR=$(gnokey list | sed -n "s/^[0-9]*\. $KEY (.*addr: \(g1[0-9a-z]*\).*/\1/p")
if [ -z "$ADDR" ]; then
  echo "no key named $KEY in gnokey"
  exit 1
fi

TMP=$(mktemp -d)
trap 'stty echo 2>/dev/null; rm -rf "$TMP"' EXIT
trap 'exit 130' INT TERM
printf 'Password of %s: ' "$KEY"
stty -echo 2>/dev/null || true
read -r PASS
stty echo 2>/dev/null || true
echo

# The password is checked by signing a dummy transaction for a made-up chain, on this computer only.
printf '{"msg":[{"@type":"/bank.MsgSend","from_address":"%s","to_address":"%s","amount":"1ugnot"}],"fee":{"gas_wanted":"1","gas_fee":"1ugnot"},"signatures":null,"memo":""}' \
  "$ADDR" "$ADDR" >"$TMP/check.json"
if ! printf '%s\n' "$PASS" | gnokey sign -insecure-password-stdin -tx-path "$TMP/check.json" \
  -chainid offline-password-check -account-number 0 -account-sequence 0 "$KEY" >/dev/null 2>&1; then
  echo "wrong password for $KEY"
  exit 1
fi

# Whether gnokey's output says that Onyx did not answer, rather than that it refused.
unanswered() {
  printf '%s' "$1" | grep -q -e 'unable to call RPC' -e 'context deadline exceeded' -e 'invalid status code' \
    -e 'timed out' -e 'EOF' -e 'connection reset' -e 'invalid character'
}

# Asks Onyx and prints its answer. A query changes nothing, so any failure but
# "no such package" is asked again, up to 20 times.
ask() {
  n=0
  while :; do
    if out=$(gnokey query "$@" -remote "$RPC" 2>&1); then
      printf '%s\n' "$out"
      return 0
    fi
    case $out in *"invalid package"*) n=20 ;; esac
    if [ "$n" -ge 20 ]; then
      printf '%s\n' "$out"
      return 1
    fi
    n=$((n + 1))
    sleep 5
  done
}

# Sends a transaction signed with the password, again while Onyx does not answer.
# Its last output stays in OUT.
send() {
  n=0
  while :; do
    if OUT=$(printf '%s\n' "$PASS" | gnokey "$@" 2>&1); then
      printf '%s\n' "$OUT"
      return 0
    fi
    if ! unanswered "$OUT" || [ "$n" -ge 20 ]; then
      printf '%s\n' "$OUT"
      return 1
    fi
    n=$((n + 1))
    echo "(Onyx did not answer; trying again in 15 s, $n/20)"
    sleep 15
  done
}

# Whether a package is on chain and active: Onyx lists its files. Only an answer
# counts: an error names the RPC address, and "testnets.gno.land" matches too.
exists() {
  files=$(ask vm/qfile -data "gno.land/$1") || return 1
  printf '%s\n' "$files" | grep -q '\.gno$'
}

# Whether a package was sent and waits for the gpao oracle to activate it. It is
# not sent again: the oracle ignores a resubmission of the same files. Without
# an answer it stops rather than send it twice.
parked() {
  if ! paths=$(ask vm/qinertpaths); then
    echo "Onyx does not answer; run this again later"
    exit 1
  fi
  printf '%s\n' "$paths" | grep -qx -e "gno.land/$1" -e "data: gno.land/$1"
}

# Whether the namespace is registered. Onyx's last answer stays in ANS.
registered() {
  ANS=$(ask vm/qeval -data "gno.land/r/sys/users.IsNameTaken(\"$NS\")") || true
  case $ANS in *"(true bool)"*) return 0 ;; esac
  return 1
}

if exists "p/$NS/packed/v1"; then
  echo "namespace $NS: in use already"
elif registered; then
  echo "namespace $NS: registered already"
else
  echo "namespace $NS: registering (free, only the fee)"
  # Measured on Onyx on 12 December: 37.5 M gas, and 2,374 bytes of storage deposit (~0.24 GNOT).
  send maketx call -insecure-password-stdin -pkgpath gno.land/r/sys/namereg/v0 -func Register -args "$NS" \
    -gas-wanted 50000000 -gas-fee 50000ugnot -broadcast -chainid "$CHAIN" -remote "$RPC" "$KEY" ||
    echo "(Register failed: if the namespace is yours already, carry on)"
  # A node that answers a few blocks late still says no: ask a few times.
  tries=0
  until registered; do
    tries=$((tries + 1))
    if [ "$tries" -ge 6 ]; then
      echo "namespace $NS: not registered yet (Onyx says: $(printf '%s' "$ANS" | tail -n 1)); run this again"
      exit 1
    fi
    sleep 5
  done
fi

PKGS="p/$NS/codec/v1 p/$NS/packed/v1 p/$NS/elo/v1 p/$NS/art/v1 p/$NS/glossary/v1 r/$NS/players r/$NS/game/v2 r/$NS/shop/v1 r/$NS/campaign/v1"

# Every package is sent at once, in the order of their imports. A parked package
# is not type-checked, so it does not need its imports active: gpao keeps a
# package whose import is parked pending, and enables it once the import is.
for pkg in $PKGS; do
  if exists "$pkg"; then
    echo "$pkg: on chain already"
  elif parked "$pkg"; then
    echo "$pkg: sent already, waiting for gpao"
  else
    echo "$pkg: deploying"
    if ! send maketx addpkg -insecure-password-stdin -pkgdir "$pkg" -pkgpath "gno.land/$pkg" \
      -gas-wanted 400000000 -gas-fee 400000ugnot -broadcast -chainid "$CHAIN" -remote "$RPC" "$KEY"; then
      # A package Onyx took just before it stopped answering comes back as already there.
      case $OUT in
      *"package already exists"*) echo "$pkg: sent already" ;;
      *) exit 1 ;;
      esac
    fi
  fi
done

# Then the activations, for up to 5 minutes.
printf 'Waiting for gpao to activate them'
since=$(date +%s)
while :; do
  waiting=""
  for pkg in $PKGS; do
    exists "$pkg" || waiting="$waiting $pkg"
  done
  [ -z "$waiting" ] && break
  if [ $(($(date +%s) - since)) -gt 300 ]; then
    echo
    echo "Not active yet:$waiting"
    echo "They are sent: gpao activates them by itself when it runs (https://gpas.onyx.testnets.gno.land)."
    echo "Run this again later to check; nothing is sent twice."
    exit 1
  fi
  printf '.'
  sleep 10
done
echo
echo "All the packages are on $CHAIN. Next: the admin setup (deploy/README.md, step 3)."
