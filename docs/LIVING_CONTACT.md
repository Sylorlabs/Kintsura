# Optional wet fibre contact

The [contact module](../zk/living/contact.syl) adds the weight of wet paint, adhesion and pigment exchange to [living materials](LIVING_PHYSICS.md). It uses the existing eight lanes. Controls stay independent unless the application explicitly connects a pair.

For painted grass, start with weight 0.65, adhesion 0.75 and transfer 0.5. Set the original recipe's gravity and transfer to zero to limit transport to contact. Those original settings still work independently. Leave this second pass out entirely when it is disabled.

## One control

Compile `physics.syl`, your `rule.syl`, the adapter, `batch.syl` and `contact.syl` together. Choose `dispatch.syl` for `living_rule` or `gesture.syl` for `living_effect`. For Wasm remove the native ` @cabi_export` annotations and export `living_contact` and `living_bridge` by name.

```syl
pub fn living_contact(n: i32, m: i32, p: *f64, src: *f64, dst: *f64) i32
```

| Parameter | Meaning |
| --- | --- |
| n, m | Positive column and row counts, identical to advance_surface |
| p[0] | Elapsed seconds, clamped to 0–1/30 |
| p[1] | Weight 0–1. Wet paint pulls tips downward and damps motion. |
| p[2] | Adhesion 0–1. A wet pair attracts and resists sliding while in contact. |
| p[3] | Transfer 0–1. A wet bead moves into available space, faster downhill. |
| src | Output of advance_surface, read only |
| dst | Separate writable buffer of n × m × 8 doubles |

Call the solver once per simulation tick, after the ordinary advance and before rendering. No new grid is needed. With two buffers A and B the ordinary step reads A and writes B. If any contact parameter is on, call living_contact with B as src and A as dst, then display A. Otherwise display B. The extra pass writes the full grid, including on a paused or inactive step. A return of 1 reports an active force or exchange. Combine it with the ordinary wake decision. A return of 0 does not cancel an existing wake request.

The caller can reuse the first four slots of the regular parameter array once advance_surface returns. Refill all ordinary inputs before the next advance. In Wasm pass byte offsets into the instance's memory. Keep the parameter and grid ranges disjoint, allocate them before stepping, and rebuild typed array views after memory growth. In native code all three pointers address double arrays. The solver allocates no storage and retains no references.

## An explicitly shared edge

```syl
pub fn living_bridge(n: i32, m: i32, dt: f64, amount: f64, left: *f64, right: *f64) i32
```

Connect touching controls of equal grid size, row alignment and simulation scale. Pass their separate, current state buffers after both have advanced. The rightmost column of the left control exchanges wet pigment with the leftmost column of the right control, one pair per row. The amount is 0–1. A separated or dry pair does nothing. The function updates the two grids **in place** and returns 1 if an exchange occurred. Mark both controls dirty and awake in that case. Skipping the function leaves a closed boundary. Never call it for a paused pair or disconnected controls, even if their atlas slots happen to be adjacent.

Call each connected edge once per shared tick. Join any parallel updates before this stage. Avoid simultaneous writers to the same buffer. If several connections share a cell, use a stable order because the next connection sees the previous result.

For a native C caller, `living_bridge_params(n, m, p, left, right)` supplies the same operation with `p[0] = dt` and `p[1] = amount`. This adapter avoids floating-point arguments in C export signatures. Sylor and Wasm use living_bridge directly.

## What the model resolves

A cell represents a tuft. Neighboring roots are 0.34 blade lengths apart in this approximation. The tips follow the renderer's quadratic bend. For adjacent tufts, the solver finds the smallest separation along the outer 40 percent of their blades. A smooth contact weight falls to zero at a gap of 0.26 blade lengths. Touch can survive a crossing, then break when the tips separate. Horizontal and vertical neighbors participate. The solver does not track each rendered strand, diagonal collisions or free-falling drops in empty space.

Each local pair reads the same old state and contributes once. Equal and opposite impulses pull the tips together. The spring damps the weight impulse using nominal grass coefficients, so very stiff or soft custom materials may need a different weight. Only mobile paint on a wet tip drives these forces. Drying or erasing the paint releases them. The fixed base pigment and custom memory remain untouched.

The exchange conserves **tip pigment and moisture separately**. Each edge moves at most 7 × dt of the available load or empty capacity. Even four simultaneous exchanges at 1/30 second stay below the available total. No clamping of transported mass is needed. Ordinary deposition, drying and erasure are separate steps. The grids store coverage, so a transferred bead takes the recipient's paint color. Give the two controls the same pigment color for a continuous visible smear.

## Checks

Run [`kintsura test physics`](LIVING_PHYSICS.md#running-the-checks) with Archimedes and Node.js. The suite exercises sag at three frame rates, drying and erasure, mechanical release on reversal, downward transfer bias, closed and shared boundaries and conservation over repeated contacts. It compares every value in the native and Wasm contact and bridge outputs.
