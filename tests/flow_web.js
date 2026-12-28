// node tests/flow_web.js   (set ZNC to override the sibling compiler)
'use strict';
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const vm = require('node:vm');

const cwd = join(__dirname, '..');
const temp = mkdtempSync(join(tmpdir(), 'flow-web-'));
let native;
try {
    const binary = join(temp, 'oracle');
    execFileSync(process.env.ZNC || '../Sylor/zag-poc/znc',
        ['tests/flow_web.syl', '--no-zagd', '--analyze-strict', '-o', binary], {cwd});
    const words = execFileSync(binary, {encoding:'utf8'}).trim().split(/\s+/);
    native = new Float64Array(BigInt64Array.from(words, BigInt).buffer);
} finally {
    rmSync(temp, {recursive:true, force:true});
}

const source = execFileSync(process.execPath, ['tools/flow-web.js'], {cwd, encoding:'utf8'});
const window = {};
vm.runInNewContext(source, {window});
const f = new window.Flow.Field(11, 7);
let cursor = 0;
function snapshot(stage, amount = 15.5) {
    assert.equal(f.depth.length, 77);
    assert.ok(Math.abs(f.volume() - amount) < 1e-10, stage + ' lost material');
    for (const actual of [...f.depth, f.volume(), f.sample(3.25, 1.875), f.sample(-1.25, 9)]) {
        const expected = native[cursor++];
        assert.ok(Number.isFinite(actual) && Object.is(expected, actual),
            stage + ' word ' + cursor + ': expected ' + expected + ', got ' + actual);
    }
}

f.add(0.125, 0.25, 2.25, 3.5);
f.add(5.5, 2.5, 3.75, 12);
snapshot('pour');
f.push(4.25, 2.75, 1.5, -0.5, 3.75);
snapshot('drag');
const d = {viscosity:0.25, tension:0.375, yield_stress:0};
for (let i = 0; i < 20; i++) f.step(d, 0.015625);
snapshot('settle');
f.push(0.25, 0.5, -2, 1.5, 4);
f.step({viscosity:0.875, tension:0.75, yield_stress:0.125}, 0.125);
snapshot('edge drag and yield');
f.add(9.875, 5.125, 0.375, 4);
f.step(window.Flow.defaults(), 0.5);
snapshot('subcell tap and suspended frame', 19.5);
assert.equal(cursor, native.length);
console.log('Native / web flow parity passed for ' + cursor + ' values');
