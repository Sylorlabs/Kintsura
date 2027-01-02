# Material finish control compatibility probe (source only)

This isolated test-source proposal is based on Kintsura checkpoint 5ea62014bfa80e0f3c99cce12afb85451831a2b0. It does not activate or change the toolkit, compiler pin, website, or application. The three fixture files have been independently source-reviewed, not run.

The model is an exact portable roughness reducer: integer control values 0–100 map to dyadic roughness values. The native test uses existing material, control and semantic-registry primitives; rejected competing pointer operations must immediately preserve the owner’s value and independent reference. The Wasm test source checks the exact two-export numeric ABI, no imports and no defined memory, and 1,089 independent expected reducer inputs. These are intended assertions, not observed test results.

Before any compatibility claim, run the existing tracked seven-function Wasm fixture and its Node verifier under matched pinned compilers. Its tracked native main exercises six scalar functions; the batch function is exercised by the Wasm verifier, not that native main. Require separate valid native batch-buffer parity before claiming all seven. Actual native fixture compilation, browser focus/keyboard/touch and rendering evidence remain unverified.

The checked Kintsura origin lacks `zk/site.syl`, `tools/sylor/{bootstrap,site,web_wasm,native_test,native_verify}.syl`, and `docs/BINDINGS.md` / `GREENHOUSE_NATIVE.md`; do not reconstruct missing tooling. The documented older patched Sylor pin remains unchanged. The new research branch is further ahead and contains named-export support in source, but that does not establish current binary interoperability. Do not blindly bump the compiler or claim the newest toolkit can reproduce the site.

Independent source review verified exact file hashes, the portable arithmetic, existing control API references, immediate rejected-pointer mutation assertions and Wasm verification design. HOLD native execution/integration, runtime performance and browser acceptance until a complete authorized source/toolchain and actual tests are available.
