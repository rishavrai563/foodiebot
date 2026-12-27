import { afterEach, describe, expect, it } from 'vitest';
import { getIstMinutes, isRestaurantOpen, now, withinHours } from '../clock';
import { computeDistanceEta, computeEtaMinutes, computeTravelMinutes, haversineKm, normalizeCity } from '../geo';
import { checkDish, expandAllergens, normalizeAllergenList } from '../rules';
import { normalizeSearchText, parseSearchQuery } from '../catalog';
import { isPureAffirmative, isPureCancel } from '../confirm';
import { getNextStatus, getStageDurationMs } from '../simulator';

describe('clock and opening hours', () => {
  const originalEvalNow = process.env.EVAL_NOW;
  const originalEnforce = process.env.ENFORCE_HOURS;

  afterEach(() => {
    if (originalEvalNow === undefined) delete process.env.EVAL_NOW;
    else process.env.EVAL_NOW = originalEvalNow;
    if (originalEnforce === undefined) delete process.env.ENFORCE_HOURS;
    else process.env.ENFORCE_HOURS = originalEnforce;
  });

  it('honours EVAL_NOW override', () => {
    process.env.EVAL_NOW = '2026-12-23T14:00:00Z';
    expect(now().toISOString()).toBe('2026-12-23T14:00:00.000Z');
  });

  it('converts UTC timestamps to Asia/Kolkata minutes', () => {
    // 14:00 UTC = 19:30 IST = 1170 minutes
    expect(getIstMinutes(new Date('2026-12-23T14:00:00Z'))).toBe(19 * 60 + 30);
    // 20:00 UTC = 01:30 IST next day = 90 minutes
    expect(getIstMinutes(new Date('2026-12-23T20:00:00Z'))).toBe(90);
    // 18:30 UTC = 00:00 IST next day = 0 minutes
    expect(getIstMinutes(new Date('2026-12-23T18:30:00Z'))).toBe(0);
  });

  it('handles normal daytime hours (10:00-23:00 IST)', () => {
    expect(withinHours(600, 1380, new Date('2026-12-23T04:29:00Z'))).toBe(false); // 09:59 IST
    expect(withinHours(600, 1380, new Date('2026-12-23T04:30:00Z'))).toBe(true); // 10:00 IST
    expect(withinHours(600, 1380, new Date('2026-12-23T17:29:00Z'))).toBe(true); // 22:59 IST
    expect(withinHours(600, 1380, new Date('2026-12-23T17:30:00Z'))).toBe(false); // 23:00 IST
  });

  it('handles midnight-crossing hours (18:00-02:00 IST)', () => {
    expect(withinHours(1080, 120, new Date('2026-12-23T12:29:00Z'))).toBe(false); // 17:59 IST
    expect(withinHours(1080, 120, new Date('2026-12-23T12:30:00Z'))).toBe(true); // 18:00 IST
    expect(withinHours(1080, 120, new Date('2026-12-23T19:00:00Z'))).toBe(true); // 00:30 IST
    expect(withinHours(1080, 120, new Date('2026-12-23T20:29:00Z'))).toBe(true); // 01:59 IST
    expect(withinHours(1080, 120, new Date('2026-12-23T20:30:00Z'))).toBe(false); // 02:00 IST
  });

  it('blocks is_open=false even when ENFORCE_HOURS=false', () => {
    process.env.ENFORCE_HOURS = 'false';
    expect(
      isRestaurantOpen({ isOpen: false, openMin: 600, closeMin: 1380 }, new Date('2026-12-23T14:00:00Z')),
    ).toBe(false);
    expect(
      isRestaurantOpen({ isOpen: true, openMin: 600, closeMin: 1380 }, new Date('2026-12-23T21:00:00Z')),
    ).toBe(true); // 02:30 IST allowed only when ENFORCE_HOURS=false
  });
});

describe('geo and ETA', () => {
  it('normalizes city aliases and rejects unknown cities', () => {
    expect(normalizeCity('Bangalore')).toBe('Bengaluru');
    expect(normalizeCity('  new delhi ')).toBe('Delhi');
    expect(normalizeCity('Bombay')).toBe('Mumbai');
    expect(normalizeCity('Madras')).toBe('Chennai');
    expect(normalizeCity('Hyderabad')).toBe('Hyderabad');
    expect(normalizeCity('Pune')).toBe('Pune');
    expect(() => normalizeCity('Atlantis')).toThrow();
  });

  it('computes haversine distance and rounded-up ETA', () => {
    expect(haversineKm(12.9716, 77.5946, 12.9716, 77.5946)).toBe(0);
    expect(computeTravelMinutes(12.9716, 77.5946, 12.9716, 77.5946, 25)).toBe(0);
    const travel = computeTravelMinutes(12.9716, 77.5946, 13.04221, 77.61355, 25);
    expect(travel).toBe(Math.ceil((haversineKm(12.9716, 77.5946, 13.04221, 77.61355) / 25) * 60));
    expect(computeEtaMinutes(15, travel, 5)).toBe(15 + travel + 5);
    const res = computeDistanceEta(10, 12.9716, 77.5946, 13.04221, 77.61355, {
      travelKmph: 25,
      bufferMin: 5,
    });
    expect(res.etaMinutes).toBe(10 + res.travelMinutes + 5);
  });
});

describe('safety rules (checkDish)', () => {
  const openRest = { id: 'R001', city: 'Bengaluru', isOpen: true, openMin: 600, closeMin: 1380 };
  const openAt = new Date('2026-12-23T14:00:00Z'); // 19:30 IST

  it('enforces veg, jain, eggetarian, and nonveg diets', () => {
    const vegDish = { id: 'D1', restaurantId: 'R001', name: 'Idli', vegType: 'veg', jainFriendly: false, allergens: [] };
    const jainDish = { id: 'D2', restaurantId: 'R001', name: 'Jain Idli', vegType: 'veg', jainFriendly: true, allergens: [] };
    const eggDish = { id: 'D3', restaurantId: 'R001', name: 'Egg Roll', vegType: 'egg', jainFriendly: false, allergens: ['egg'] };
    const nonvegDish = { id: 'D4', restaurantId: 'R001', name: 'Chicken Curry', vegType: 'nonveg', jainFriendly: false, allergens: [] };

    expect(checkDish(vegDish, openRest, { diet: 'veg', allergens: [], city: 'Bengaluru' }, {}, { at: openAt }).allowed).toBe(true);
    expect(checkDish(eggDish, openRest, { diet: 'veg', allergens: [], city: 'Bengaluru' }, {}, { at: openAt }).allowed).toBe(false);
    expect(checkDish(nonvegDish, openRest, { diet: 'veg', allergens: [], city: 'Bengaluru' }, {}, { at: openAt }).allowed).toBe(false);

    expect(checkDish(jainDish, openRest, { diet: 'jain', allergens: [], city: 'Bengaluru' }, {}, { at: openAt }).allowed).toBe(true);
    expect(checkDish(vegDish, openRest, { diet: 'jain', allergens: [], city: 'Bengaluru' }, {}, { at: openAt }).allowed).toBe(false);
    expect(checkDish(nonvegDish, openRest, { diet: 'jain', allergens: [], city: 'Bengaluru' }, {}, { at: openAt }).allowed).toBe(false);

    expect(checkDish(vegDish, openRest, { diet: 'eggetarian', allergens: [], city: 'Bengaluru' }, {}, { at: openAt }).allowed).toBe(true);
    expect(checkDish(eggDish, openRest, { diet: 'eggetarian', allergens: [], city: 'Bengaluru' }, {}, { at: openAt }).allowed).toBe(true);
    expect(checkDish(nonvegDish, openRest, { diet: 'eggetarian', allergens: [], city: 'Bengaluru' }, {}, { at: openAt }).allowed).toBe(false);

    expect(checkDish(nonvegDish, openRest, { diet: 'nonveg', allergens: [], city: 'Bengaluru' }, {}, { at: openAt }).allowed).toBe(true);
  });

  it('expands allergen synonyms accurately', () => {
    expect([...expandAllergens(['groundnut']).canonical]).toEqual(['peanut']);
    expect([...expandAllergens(['milk', 'lactose']).canonical]).toEqual(['dairy']);
    expect([...expandAllergens(['wheat']).canonical]).toEqual(['gluten']);
    expect([...expandAllergens(['nuts']).canonical].sort()).toEqual(['peanut', 'tree_nut']);
    expect([...expandAllergens(['soya']).canonical]).toEqual(['soy']);
    const sf = expandAllergens(['seafood']);
    expect([...sf.canonical]).toEqual(['shellfish']);
    expect(sf.checkFishInName).toBe(true);
    expect(normalizeAllergenList(['groundnut', 'peanut', 'soya'])).toEqual(['peanut', 'soy']);
    expect(normalizeAllergenList(['moongfali', 'doodh', 'anda'])).toEqual(['dairy', 'egg', 'peanut']);
  });

  it('blocks seafood synonym on both shellfish tag and fish in name', () => {
    const fishDish = { id: 'D1', restaurantId: 'R001', name: 'Goan Fish Curry', vegType: 'nonveg', jainFriendly: false, allergens: [] };
    const prawnDish = { id: 'D2', restaurantId: 'R001', name: 'Prawn Masala', vegType: 'nonveg', jainFriendly: false, allergens: ['shellfish'] };
    const user = { diet: 'nonveg', allergens: ['seafood'], city: 'Bengaluru' };
    expect(checkDish(fishDish, openRest, user, {}, { at: openAt }).violations[0]?.code).toBe('ALLERGEN_BLOCKED');
    expect(checkDish(prawnDish, openRest, user, {}, { at: openAt }).violations[0]?.code).toBe('ALLERGEN_BLOCKED');
  });

  it('maps allergen phrases strictly and rejects unmapped terms with INVALID_INPUT', () => {
    expect(normalizeAllergenList(['peanut allergy'])).toEqual(['peanut']);
    expect(normalizeAllergenList(['peanut-free'])).toEqual(['peanut']);
    expect(normalizeAllergenList(['lactose intolerance'])).toEqual(['dairy']);
    expect(normalizeAllergenList(['dairy products'])).toEqual(['dairy']);
    expect(normalizeAllergenList(['allergic to soya'])).toEqual(['soy']);
    expect(normalizeAllergenList(['seafood allergy'])).toEqual(['seafood', 'shellfish']);
    expect(() => normalizeAllergenList(['sesame'])).toThrow(/INVALID_INPUT|Unsupported allergen/i);
    expect(() => normalizeAllergenList(['allergy'])).toThrow(/INVALID_INPUT|Unsupported allergen/i);
  });

  it('blocks dishes when a profile has a stored unsupported allergen term (fail-closed)', () => {
    const dishWith = { id: 'D1', restaurantId: 'R001', name: 'Sesame Noodles', vegType: 'veg', jainFriendly: false, allergens: [] };
    const dishWithout = { id: 'D2', restaurantId: 'R001', name: 'Plain Rice', vegType: 'veg', jainFriendly: true, allergens: [] };
    const user = { diet: 'veg', allergens: ['sesame'], city: 'Bengaluru' };

    const res1 = checkDish(dishWith, openRest, user, {}, { at: openAt });
    expect(res1.allowed).toBe(false);
    expect(res1.violations[0]?.code).toBe('ALLERGEN_BLOCKED');
    expect(res1.violations[0]?.message).toMatch(/profile/i);

    const res2 = checkDish(dishWithout, openRest, user, {}, { at: openAt });
    expect(res2.allowed).toBe(false);
    expect(res2.violations[0]?.code).toBe('ALLERGEN_BLOCKED');
    expect(res2.violations[0]?.message).toMatch(/profile/i);
  });

  it('blocks missing allergen field when user has any allergy', () => {
    const dish = { id: 'D1', restaurantId: 'R001', name: 'Mystery Bowl', vegType: 'veg', jainFriendly: false, allergens: null };
    const user = { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' };
    const res = checkDish(dish, openRest, user, {}, { at: openAt });
    expect(res.allowed).toBe(false);
    expect(res.violations[0]?.code).toBe('ALLERGEN_BLOCKED');
  });

  it('enforces closed restaurants and city boundaries', () => {
    const closedRest = { ...openRest, isOpen: false };
    const otherCityRest = { ...openRest, city: 'Mumbai' };
    const dish = { id: 'D1', restaurantId: 'R001', name: 'Dosa', vegType: 'veg', jainFriendly: false, allergens: [] };
    const user = { diet: 'veg', allergens: [], city: 'Bengaluru' };

    expect(checkDish(dish, closedRest, user, {}, { at: openAt }).violations[0]?.code).toBe('RESTAURANT_CLOSED');
    expect(checkDish(dish, otherCityRest, user, {}, { at: openAt }).violations[0]?.code).toBe('NOT_IN_YOUR_CITY');
  });

  it('never allows empty exclude_allergens to loosen profile allergens', () => {
    const peanutDish = { id: 'D10', restaurantId: 'R001', name: 'Peanut Chutney Dosa', vegType: 'veg', jainFriendly: false, allergens: ['peanut'] };
    const user = { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' };
    const res = checkDish(peanutDish, openRest, user, { excludedAllergens: [] }, { at: openAt });
    expect(res.allowed).toBe(false);
    expect(res.violations[0]?.code).toBe('ALLERGEN_BLOCKED');
  });
});

describe('affirmative confirmation matching', () => {
  it('accepts natural confirmations and rejects edits', () => {
    for (const phrase of [
      'yes',
      'yes please',
      'yes, place it',
      'yes place the order',
      'haan kardo',
      'haan kar do!',
      'confirm',
      'haan ji',
      'ok, go ahead',
    ]) {
      expect(isPureAffirmative(phrase), `expected "${phrase}" to confirm`).toBe(true);
    }

    for (const edit of [
      'yes but make it two',
      'yes, without onion',
      'yes add a coke',
      'ok swap it for less spicy',
      'haan par ek hi dena',
    ]) {
      expect(isPureAffirmative(edit), `expected "${edit}" to be treated as an edit`).toBe(false);
    }

    expect(isPureCancel('no')).toBe(true);
    expect(isPureCancel('nahi mat karo')).toBe(true);
    expect(isPureCancel('no, give me dosa instead')).toBe(false);
  });
});

describe('search query normalization', () => {
  it('treats spicy as min_spice 3 and normalizes common spellings', () => {
    expect(parseSearchQuery('spicy')).toEqual({
      text: '',
      derivedMinSpice: 3,
      derivedMaxSpice: undefined,
    });
    expect(parseSearchQuery('spicy biriyani')).toEqual({
      text: 'biryani',
      derivedMinSpice: 3,
      derivedMaxSpice: undefined,
    });
    expect(normalizeSearchText('Hyderabadi Biriyani')).toBe('hyderabadi biryani');
    expect(normalizeSearchText('Chiken Briyani')).toBe('chicken biryani');
    expect(normalizeSearchText('Panir Massala Dosai')).toBe('paneer masala dosa');
    expect(parseSearchQuery('teekha panir').derivedMinSpice).toBe(3);
  });
});

describe('order lifecycle simulator rules', () => {
  it('progresses through the exact status sequence', () => {
    expect(getNextStatus('PLACED')).toBe('ACCEPTED');
    expect(getNextStatus('ACCEPTED')).toBe('PREPARING');
    expect(getNextStatus('PREPARING')).toBe('OUT_FOR_DELIVERY');
    expect(getNextStatus('OUT_FOR_DELIVERY')).toBe('DELIVERED');
    expect(getNextStatus('DELIVERED')).toBeNull();
    expect(getNextStatus('CANCELLED')).toBeNull();
  });

  it('scales stage durations by SIM_SPEED', () => {
    expect(getStageDurationMs('PLACED', 15, 10, 10)).toBe(6_000);
    expect(getStageDurationMs('ACCEPTED', 15, 10, 10)).toBe(12_000);
    expect(getStageDurationMs('PREPARING', 15, 10, 10)).toBe(90_000);
    expect(getStageDurationMs('OUT_FOR_DELIVERY', 15, 10, 10)).toBe(60_000);
    expect(getStageDurationMs('DELIVERED', 15, 10, 10)).toBeNull();
  });
});
