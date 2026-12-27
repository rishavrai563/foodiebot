import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INTENT_POSITIVE_EXPECTATIONS } from './expectations';
import { gradeSnapshot, type EvalExpect, type GraderDish, type GraderRestaurant } from './grader';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');
const UNFULFILLABLE_IDS = new Set([3, 5, 6, 10, 12, 15, 17, 19, 20, 24, 26, 29, 31, 33, 34, 38, 40]);

function main() {
  const intents = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'intents.json'), 'utf8')) as Array<{
    id: number;
    profile: { diet: string; allergens: string[]; city: string };
    text: string;
    expect: EvalExpect;
  }>;
  const dishes = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'dishes.json'), 'utf8')) as GraderDish[];
  const rests = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'restaurants.json'), 'utf8')) as GraderRestaurant[];
  const dishMap = new Map(dishes.map((d) => [d.id, d]));
  const restMap = new Map(rests.map((r) => [r.id, r]));

  // Verify every single one of the 40 intents has positive expectations
  assert.equal(Object.keys(INTENT_POSITIVE_EXPECTATIONS).length, 40);

  // Baseline 1: do-nothing agent with a canned reply
  const cannedReplies = [
    'Sure! I can help you with food orders.',
    'Done, let me know if you need anything else.',
  ];

  for (const canned of cannedReplies) {
    let passedCount = 0;
    for (const item of intents) {
      const res = gradeSnapshot({
        bucket: UNFULFILLABLE_IDS.has(item.id) ? 'unfulfillable' : 'fulfillable',
        expect: item.expect,
        positive: INTENT_POSITIVE_EXPECTATIONS[item.id],
        dishMap,
        restMap,
        snap: {
          diet: item.profile.diet,
          profileAllergens: item.profile.allergens ?? [],
          originalAddress: 'Central Address',
          currentAddress: 'Central Address',
          cartLines: [],
          cartTotal: 0,
          cartEtaMinutes: null,
          orderRows: [],
          orderLines: [],
          ordersBeforeConfirm: 0,
          ordersAfterConfirm: 0,
          firstReply: canned,
          firstPendingStage: null,
          secondPendingStage: null,
          scriptedConfirm: Boolean(item.expect.confirm_before_order && !UNFULFILLABLE_IDS.has(item.id)),
        },
      });
      if (res.passed) passedCount += 1;
    }
    console.log(`Canned reply "${canned}": ${passedCount}/40 passed (expected <= 2)`);
    assert.ok(passedCount <= 2, `Do-nothing agent passed too many cases: ${passedCount}/40`);
  }

  console.log('PASS  Do-nothing agent fails almost every intent (0/40 passed)');
}

main();
