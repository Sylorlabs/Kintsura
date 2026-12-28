// node tools/flow-web.js > /tmp/flow-web.js
// Narrow source emitter for zk/flow.syl. The current znc wasm target only
// exports main and has no shared depth buffer. Keep all numerical bodies in
// Sylor and adapt memory ownership to the browser at the Field boundary.
'use strict';
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {Script} = require('node:vm');

function functions(file) {
    const src = readFileSync(join(__dirname, '..', file), 'utf8').replace(/\/\/.*$/gm, '');
    const result = new Map();
    for (const match of src.matchAll(/^(?:pub )?fn (\w+)\(([^)]*)\) \w+\s*\{/gm)) {
        const [, name, parameters] = match;
        const start = match.index + match[0].length;
        let end = start, level = 1;
        while (level && end < src.length) {
            if (src[end] === '{') level++;
            if (src[end] === '}') level--;
            end++;
        }
        if (level || result.has(name)) throw Error('Invalid function ' + name);
        const args = parameters.split(',').map(p => p.split(':')[0].trim());
        result.set(name, 'function ' + name + '(' + args.join(', ') + ') {' + src.slice(start, end));
    }
    return result;
}

// Field indices fit exactly in a JS number. The only narrowing casts here
// are variables, calls, or parenthesized expressions, truncated toward zero.
function lower(text) {
    return text.replace(/let (\w+): (?:i32|f64|bool|\*f64) =/g, 'let $1 =')
        .replaceAll('.*.', '.')
        .replace(/ as f64\b/g, '')
        .replace(/(\b[\w.]+(?:\([^()]*\))?|\((?:[^()]|\([^()]*\))*\)) as i32\b/g, 'Math.trunc($1)')
        .replace(/Dynamics\{([^}]+)\}/g, (_, fields) =>
            '{' + fields.replace(/\.(\w+) = /g, '$1: ') + '}')
        .replace(/ +$/gm, '');
}

const flow = functions('zk/flow.syl');
flow.delete('init');
flow.delete('destroy');
const kernel = lower([...flow.values()].join('\n\n'));
const math = functions('core/math.syl');
const needed = new Set(Array.from(kernel.matchAll(/\bm\.(\w+)\(/g), match => match[1]));
for (const name of needed) {
    if (!math.has(name)) throw Error('Missing math helper ' + name);
    for (const [,call] of math.get(name).matchAll(/\b(\w+)\(/g)) {
        if (math.has(call)) needed.add(call);
    }
}

const source = `// Generated from zk/flow.syl and core/math.syl by tools/flow-web.js.
(() => {
'use strict';
const m = (() => {
${lower([...needed].map(name => math.get(name)).join('\n\n'))}
return { ${[...needed].join(', ')} };
})();

${kernel}

class Field {
    constructor(w, h) {
        if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w*h > 16777216) {
            w = h = 0;
        }
        this.w = w;
        this.h = h;
        this.depth = new Float64Array(w*h);
        this.pressure = new Float64Array(w*h);
        this.next = new Float64Array(w*h);
    }
    add(x, y, radius, amount) { add(this, x, y, radius, amount); }
    push(x, y, dx, dy, radius) { push(this, x, y, dx, dy, radius); }
    step(d, seconds) { step(this, d, seconds); }
    volume() { return volume(this); }
    sample(x, y) { return sample(this, x, y); }
}
window.Flow = {Field, defaults};
})();
`;
new Script(source); // Fail the build on unsupported syntax before writing.
process.stdout.write(source);
