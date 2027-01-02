// Real Chromium, including DOM order and real pointer clicks. No JS physics.
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({headless: true, executablePath: process.env.BROWSER_PATH});
try {
    const page = await browser.newPage();
    await page.setContent('<button id="a" data-id="1">A</button><button id="b" data-id="2">B</button>');
    await page.evaluate(async bytes => {
        const {instance} = await WebAssembly.instantiate(Uint8Array.from(bytes));
        const {blade_visit, memory} = instance.exports;
        const records = new Float64Array(memory.buffer, 64, 38);
        let pressed = 0;
        document.addEventListener('click', e => { pressed = Number(e.target.dataset.id); });
        window.tick = ({tick, empty, swap, wind, paint, cleared}) => {
            if (!tick) {
                records.fill(0);
                document.body.append(document.getElementById('b'));
            }
            if (swap) document.body.append(document.querySelector('button'));
            const visits = Array.from(document.querySelectorAll('button'), button => {
                const id = Number(button.dataset.id);
                const n = blade_visit(id, empty, tick, wind, paint, pressed, cleared, records.byteOffset);
                const start = 19*(id-1);
                return [id, n, ...records.slice(start, start+19)];
            });
            pressed = 0;
            return visits;
        };
    }, [...readFileSync(process.argv[2])]);
    const bytes=readFileSync(process.argv[3]);
    const trace=new Float64Array(bytes.buffer,bytes.byteOffset,bytes.length/8);
    assert.equal(trace.length,96*48);
    const rows = [];
    for (let off=0;off<trace.length;off+=48) {
        const [tick,empty,wind,paint,pressed,cleared]=trace.slice(off,off+6);
        const event={tick,empty,swap:tick===4,wind,paint,pressed,cleared};
        if (event.pressed) await page.click('[data-id="'+event.pressed+'"]');
        const row=await page.evaluate(event => window.tick(event), event);
        assert.deepEqual(row.flat(),[...trace.slice(off+6,off+48)],'Mismatch at '+JSON.stringify(event));
        rows.push(row);
    }
    assert.deepEqual(rows.slice(0,48),rows.slice(48));
    console.log('Native and Chromium matched 192 visits with order changes, empty controls and frost unlocks');
} finally {
    await browser.close();
}
