import test from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS } from '../src/verify.js';

for (const [group, fn] of CHECKS) test(group, () => {
  for (const c of fn()) {
    console.log(`  ${c.pass ? 'ok  ' : 'FAIL'} ${c.name}: got ${Number(c.got).toPrecision(6)}, expected ${Number(c.want).toPrecision(6)} (${c.kind} error ${c.err.toExponential(2)}, tolerance ${c.tol})`);
    assert.ok(c.pass, c.name);
  }
});
