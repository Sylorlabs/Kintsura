#!/bin/sh
# tests/run_lint.sh — fixture gate for tools/kintsura_lint.syl (and its Sylor reference).
#
# Every file under tests/lint_cases/ marks the lines that must be flagged with a
# trailing `// expect: Z00x [Z00y ...]`. A file with no marker (neg_*) must lint
# clean. The expected set of (line, code) is compared with the lint's output.
# The independent reference scan in tools/sylor/legacy_lint.syl (Z001-Z004 only) runs the same
# fixtures and must agree on those codes, and the Sylor lint must agree with it
# on the real app files (Z001-Z004, unique line+code).
set -u
ZNC="${ARCHIMEDES:-${ZNC:-$PWD/out/toolchain-fields/archimedes}}"
OUT="${OUT:-$(pwd)/out}"
LINT="$OUT/kintsura_lint"
TMP="$OUT/lint_test"
mkdir -p "$TMP"
FAIL=0

if ! ZNC="$ZNC" OUT="$OUT" ./tools/build_lint.sh > "$TMP/build.log" 2>&1; then
    echo "lint: BUILD FAIL"; grep error "$TMP/build.log" | head -5; exit 1
fi

# expected "line code" pairs from the markers in $1, optionally limited to $2 (regex)
expected() {
    awk -v pat="${2:-Z00[0-9]}" '
        /\/\/ expect:/ {
            s = $0; sub(/.*\/\/ expect:/, "", s)
            n = split(s, w, " ")
            for (i = 1; i <= n; i++) if (w[i] ~ "^" pat "$") print NR, w[i]
        }' "$1" | sort -u
}
# "line code" pairs from lint output on stdin, optionally limited to $1
found() {
    awk -v pat="${1:-Z00[0-9]}" '{ split($1, a, ":"); if ($2 ~ "^" pat "$") print a[2], $2 }' | sort -u
}

# Both linters use status 1 for findings. A compiler or launcher failure
# must not count as clean output, even for a file with no expected markers.
lint_pairs() {
    "$@" > "$TMP/scan.txt"
    status=$?
    if [ "$status" -gt 1 ] || ! grep -q '^kintsura_lint: ' "$TMP/scan.txt"; then
        echo "lint command failed ($status): $*" >&2
        exit 1
    fi
    found 'Z00[1-4]' < "$TMP/scan.txt"
}

N=0
for f in tests/lint_cases/*.syl tests/lint_cases/art/*.syl; do
    N=$((N + 1))
    "$LINT" "$f" > "$TMP/out.txt" 2>&1; rc=$?
    expected "$f" > "$TMP/want.txt"
    found < "$TMP/out.txt" > "$TMP/got.txt"
    want_rc=0; [ -s "$TMP/want.txt" ] && want_rc=1
    if cmp -s "$TMP/want.txt" "$TMP/got.txt" && [ "$rc" -eq "$want_rc" ]; then
        echo "$f: ok ($(wc -l < "$TMP/want.txt" | tr -d ' ') finding(s), rc=$rc)"
    else
        echo "$f: FAILED (rc=$rc, want rc=$want_rc)"; diff "$TMP/want.txt" "$TMP/got.txt" | head -10; FAIL=1
    fi
    # the reference scan must agree on Z001-Z004
    # (the Sylor reference has no art/ exemption)
    if [ "${f#tests/lint_cases/art/}" = "$f" ]; then
        lint_pairs tools/legacy.sh lint "$f" > "$TMP/actual.txt"
        expected "$f" 'Z00[1-4]' > "$TMP/markers.txt"
        if ! cmp -s "$TMP/markers.txt" "$TMP/actual.txt"; then
            echo "$f: SYLOR REFERENCE DISAGREES"; diff "$TMP/markers.txt" "$TMP/actual.txt" | head -5; FAIL=1
        fi
    fi
done

# parity on real files (the reference lint reports one Z003 per line, the Sylor lint
# one per occurrence, so compare unique line+code)
P=0
for f in demo/*.syl ui/*.syl kit/kit.syl tests/*.syl zk.syl; do
    [ -f "$f" ] || continue
    lint_pairs tools/legacy.sh lint "$f" > "$TMP/actual.txt"
    lint_pairs "$LINT" "$f" > "$TMP/got.txt"
    if ! cmp -s "$TMP/actual.txt" "$TMP/got.txt"; then
        echo "parity: $f differs"; diff "$TMP/actual.txt" "$TMP/got.txt" | head -5; FAIL=1
    fi
    P=$((P + 1))
done
echo "parity: $P real files agree with the Sylor reference on Z001-Z004"

# the shipped example apps must stay clean
for f in demo/zk_display.syl demo/zk_centre.syl demo/zk_centre_live.syl demo/zk_centre_replay.syl; do
    if "$LINT" "$f" > "$TMP/out.txt" 2>&1; then echo "$f: lint clean"; else echo "$f: LINT FINDINGS"; head -5 "$TMP/out.txt"; FAIL=1; fi
done

[ "$FAIL" -eq 0 ] && echo "LINT GATE: PASS ($N fixtures)" || { echo "LINT GATE: FAIL"; exit 1; }
