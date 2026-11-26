#!/usr/bin/env node
/**
 * GPU/manual validation helper.
 *
 * Automated formula validation runs in Vitest (`npm test`) and compares the
 * CPU mirror of the fragment-shader height-field/binary search with GB 50057
 * rolling-sphere formulas at centimetre tolerance.
 *
 * WebGL2 frame timing is hardware/browser dependent. Run `npm run dev`, open
 * 保护预览, and read the built-in FPS chip. The renderer lowers its internal
 * scale automatically if frame time cannot stay near 30 FPS.
 */
console.log('Rolling-sphere automated accuracy: run `npm test`.');
console.log('WebGL2/FPS validation: npm run dev → 保护预览 → inspect FPS chip.');
console.log('Seed workload: 30 needles + 10 catenary spans; node uniform cap = 192.');
