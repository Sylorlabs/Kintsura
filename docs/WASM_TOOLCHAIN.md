# WebAssembly libraries from Sylor

Use Archimedes to emit a browser module from a flat Sylor file or a file with local imports. The compiler parses the source, generates the instructions and writes the export table. The [site builder](../tools/sylor/web_wasm.syl) also checks that the module has no imports and exports exactly the requested functions.

## Build the compiler

The [Archimedes patch](../tools/archimedes-wasm.patch) applies to Sylor commit `3338393f6eaa29deeb0902686587196b6ca9bded`. An unpatched compiler at that revision accepts an unknown export flag silently and emits only `main` when present. It also miscompiles some comparisons, logical operations and lengths. The wrapper requires the patched `--wasm-exports` interface.

From the Kintsura root, use a separate checkout so the compiler in an existing project stays intact. Adjust `SYLOR` to point to a local Sylor repository containing the revision. On Apple Silicon or ARM Linux, set `ZAG_BOOTSTRAP_SEED` to the absolute path of a trusted native seed for that host before running this block. The checkout provides an x86-64 Linux seed.

```sh
SYLOR=../Sylor
TREE="$PWD/../Sylor-wasm"
PATCH="$PWD/tools/archimedes-wasm.patch"
git -C "$SYLOR" worktree add --detach "$TREE" 3338393f6eaa29deeb0902686587196b6ca9bded
git -C "$TREE" apply --check "$PATCH"
git -C "$TREE" apply "$PATCH"
(cd "$TREE/zag-poc" && ZAG_BOOTSTRAP_MEMORY_GUARD=off bash bootstrap.sh)
```

Bootstrap reports a byte-identical compiler rebuild on success. Select its executable in the shell where you build Kintsura.

```sh
# Apple Silicon
export ARCHIMEDES="$TREE/zag-poc/archimedes-macos-arm64"

# For Linux x86-64 use "$TREE/zag-poc/archimedes".
# For Linux ARM64 use "$TREE/zag-poc/archimedes-linux-arm64".
"$ARCHIMEDES" --help | grep -- --wasm-exports
```

The test runner uses `ARCHIMEDES` for both targets unless you set a separate `WASM_ARCHIMEDES`. A browser only needs the emitted module and its host code.

## Use the exported functions

```sh
mkdir -p out
"$ARCHIMEDES" tests/wasm_compiler.syl --target wasm \
    --wasm-exports convert,branches,batch --no-zagd --no-foreground-cache -o out/probe.wasm
```

```js
const bytes = await (await fetch('./probe.wasm')).arrayBuffer();
const {instance} = await WebAssembly.instantiate(bytes);
const {convert, branches, batch, memory} = instance.exports;
console.log(convert(-0.75), branches(3.5));  // -1.5, 1
const values = new Float64Array(memory.buffer);
values.set([1, 2, 3], 1);
batch(3, 8, 32);
console.log([...values.slice(4, 7)]);         // [2, 5, 8]
```

- Request defined, non-generic `pub fn` functions by name. Private helpers stay internal. `main` is optional and is never invoked automatically. Keep `@cabi_export` on the native object build only. Use a project with `edition = "2027"` in `sylor.mod` for `unsafe` pointer indexing.
- Use `i32`, `bool` (0 or 1) and `f64` parameters and results, or a `void` result. Keep arithmetic in range. Use explicit casts between integers and floats. Finite, in-range casts to `i32` truncate toward zero. The tested subset includes direct calls, local variables, comparisons, short-circuit conditions and `while` loops.
- A `*f64` parameter is an **i32 byte offset** into the exported `memory`. Indexed loads and stores advance eight bytes per element. Each instance starts with one zeroed 65,536-byte page when memory is needed. Grow it with `memory.grow(extraPages)` before constructing typed arrays, or recreate views after growth. The host must check buffer capacities and avoid address overflow. Wasm traps on access outside the memory but cannot check individual array bounds.
- String literal `.len` counts decoded UTF-8 bytes, including escape sequences and embedded zero bytes. This also works on a local bound to a literal. A field named `len` on a local struct is an ordinary field. There is no dynamic string or slice ABI.
- All functions in the input are compiled. Keep the file limited to portable numerical code. Exclude native I/O, printing, switch statements, deferred work, and dynamic allocation. The compiler rejects unsupported library signatures, missing or private exports, and unsupported field access.

## Check the toolchain

```sh
out/sylor-bin/kintsura test physics compiler
out/sylor-bin/kintsura test physics replay
```

Build the [test runner](LIVING_PHYSICS.md#running-the-checks) with `setup --tests` and install Node.js. The first test compiles the same scalar fixture natively and for Wasm. It checks export selection, deterministic builds, relative imports, 28- and 129-argument calls, out-of-bounds traps, memory growth and error handling. The second compares material updates in native Sylor against the emitted Wasm. Kintsura uses the host's WebAssembly implementation. The compiler's `--run` remains unavailable for Wasm.
