# Cold builds with Archimedes

[The optional compiler patch](../tools/archimedes-speed.patch) changes the edition-2027 ownership checker in Sylor. It also adds a regression test for a chain of functions declared in reverse dependency order. Kintsura source, flags and the package format stay the same.

## Measurements on Apple Silicon

On an Apple M5 running macOS 26.6.2, the full UI test compiled in **50.3 seconds** with both patches. The archived baseline took **810.3 seconds**. Every measured executable matched its baseline byte for byte and exited successfully. The full UI test loads the original 4,263-line `zk.syl` host and exercises headless pointer input, layout and control state.

| Cold compile, wall seconds | Baseline | Ownership patch | Both patches |
| --- | ---: | ---: | ---: |
| `tests/native_living_ui.syl` | 810.3 | 224.0 | 50.3 |
| 256 independent helpers plus main | 1.835 | 0.188 | 0.213 |
| 512 independent helpers plus main | 15.375 | 0.517 | 0.538 |

These are three-run medians except for the single archived full UI baseline. The machine was shared and the bootstraps overlapped the timing runs. Full UI elapsed times ranged from 136.8 to 228.5 seconds for the ownership patch and 49.0 to 68.5 seconds for both patches. Median compiler CPU times were 160.2 and 49.2 seconds. The index did not improve the two smaller medians. Use the figures as local measurements, especially when comparing runs under different loads.

In a separate back-to-back memory check, the ownership-only compiler took 133.1 seconds and peaked at 536 MB resident. With both patches it took 45.7 seconds and peaked at 658 MB. The timed trials also showed higher peak residency for the indexed build, with 594–677 MB versus 170–211 MB. Resident memory varied with machine load. These measurements do not isolate the cost of the index itself.

The full UI executable had SHA-256 `246b7a375d5b22f26ca6e1d1c92d6d308686d44d12544f722099891772554155`.

## Why ownership analysis took so long

Both the direct free check and aggregate provenance check ask `zt_build_owner_summaries` for the return ownership of each function. The original loop performs N + 1 full passes for N non-external functions. A pass revisits every body and searches the declaration and summary lists. Even independent functions can take roughly cubic time in this part of the checker.

The patch records changes to both fields that can vary, `returns_owned` and `return_param`. If a full pass writes no new value, the next pass would see the same declarations and summaries in the same order. It can stop. Each checker still runs. The original pass cap still applies and long chains of forward references can still need many passes. The remaining passes still use linear lookups.

## ARM64 declaration lookup

The separate [ARM64 patch](../tools/archimedes-index.patch) creates an index once per lowering, after generic expansion. Its buckets contain declaration positions in source order. Each lookup still checks the kind and full name, including when multiple names hash to the same bucket. The interface helpers search a smaller list of the original interface nodes in declaration order. Both structures are local to the build and are released on completion, including the missing-main error path.

The extra storage grows linearly with the number of declarations. Collisions can make a particular search linear. Other type checks and some symbol lookups still scan full lists.

## Reproduce on Apple Silicon

Start at the Kintsura root. Use an unused directory for the detached checkout. Export `ZAG_BOOTSTRAP_SEED` to the absolute path of a trusted native compiler. The measured baseline used local Apple Silicon Archimedes with the Wasm and component changes.

```sh
set -e
K="$PWD"
TREE="$K/../Sylor-speed"
git -C ../Sylor worktree add --detach "$TREE" 3338393f6eaa29deeb0902686587196b6ca9bded
git -C "$TREE" apply "$K/tools/archimedes-wasm.patch" "$K/tools/archimedes-component.patch"
git -C "$TREE" apply "$K/tools/archimedes-speed.patch"
# Omit this line to measure the ownership change on its own.
git -C "$TREE" apply "$K/tools/archimedes-index.patch"
(cd "$TREE/zag-poc" && ZAG_BOOTSTRAP_MEMORY_GUARD=off bash bootstrap.sh)
FAST="$TREE/zag-poc/archimedes-macos-arm64"
(cd "$TREE/zag-poc" && ZNC="$FAST" bash tests/run_owner_summary_fixpoint.sh)
```

Set the shell variable `BASE` to the path of a compiler built from the same revision with the first two patches only. Both compiler directories should have the matching `std` library. Run these commands in a clean copy of the Kintsura project. Each invocation starts a new compiler process, disables the planner and foreground cache and writes to a different output. The OS file cache is left alone.

```sh
set -e
SDK=$(xcrun --show-sdk-path)
mkdir -p out/timing
build_ui() {
    /usr/bin/time -p nice -n 19 "$1" tests/native_living_ui.syl \
        --target macos-arm64 --dynamic -F "$SDK/System/Library/Frameworks" \
        -framework Metal -framework Foundation --no-zagd --no-analyze \
        --no-foreground-cache -o "out/timing/$2"
    "out/timing/$2"
}
build_ui "$BASE" before
build_ui "$FAST" after
cmp out/timing/before out/timing/after
```

For the smaller cases, generate independent functions in the same edition-2027 project and verify the complete binaries.

```sh
for n in 256 512; do
    awk -v n="$n" 'BEGIN {
        for (i=0; i<n; ++i) printf "fn foo%d(x:i32)i32{return x+%d;}\n", i, i
        print "fn main() i32 {return foo0(0);}"
    }' > "out/timing/independent$n.syl"
    for which in before after; do
        compiler="$BASE"
        if [ "$which" = after ]; then compiler="$FAST"; fi
        /usr/bin/time -p nice -n 19 "$compiler" "out/timing/independent$n.syl" \
            --target macos-arm64 --no-zagd --no-analyze --no-foreground-cache \
            -o "out/timing/$which$n"
        "out/timing/$which$n"
    done
    cmp "out/timing/before$n" "out/timing/after$n"
done
```

## Semantic checks and limits

Both patched compilers reached a byte-identical self-hosting fixed point at stage three. The benchmarked stage-one binaries matched those final compilers.

The new test executes a valid transfer of a transitive owner through the second parameter. It also requires a leak diagnostic and no artifact when the outer caller drops the owner. A local differential harness compared the original and modified algorithms directly. All 125 generated summary tables matched, including reverse-order call chains, cycles and conflicts.

On this Mac, all three builds passed the aggregate provenance suite (20 checks), try-borrow suite (2), resource contract syntax suite (10), affine resource suite and native lint gate. The broader `tests/run_v2_edition.sh` had **152 passes and 35 failures on each build**. The failing cases include unsupported allocator built-ins, safety checks and borrow diagnostics. All six suite logs matched after normalizing temporary directory names. Each suite used the local compiler with the planner and foreground cache disabled, defaulting to macOS ARM64 when no target was specified. Kintsura’s `tests/wasm_compiler.py` also passed all six tests with each patched compiler.

The ownership-only and indexed compilers emitted byte-identical output for 59 programs in `tests/differential/` on each of the macOS ARM64 and Linux ARM64 targets. Exit codes, stdout and stderr also matched across both compilers for all 59 macOS programs. The new collision case, `t59_decl_lookup.syl`, returned 42. The Linux binaries were compared as files only. The macOS object, object encoder, checked safety (21 checks) and scalar intrinsic (5 checks) suites passed on both patched compilers. These checks do not expand Sylor’s platform support.
