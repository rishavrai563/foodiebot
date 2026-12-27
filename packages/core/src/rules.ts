import { isRestaurantOpen } from './clock';
import { TwiggyError, type TwiggyErrorCode } from './errors';

export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export const KNOWN_ALLERGENS = [
  'dairy',
  'gluten',
  'soy',
  'peanut',
  'tree_nut',
  'egg',
  'shellfish',
] as const;

export type KnownAllergen = (typeof KNOWN_ALLERGENS)[number];

export interface RuleDish {
  id: string;
  restaurantId: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  allergens: string[] | null | undefined;
}

export interface RuleRestaurant {
  id: string;
  city: string;
  isOpen: boolean;
  openMin: number;
  closeMin: number;
}

export interface RuleUser {
  diet: Diet | string;
  allergens: string[];
  city: string;
}

export interface RuleCartConstraints {
  excludedAllergens?: string[];
}

export interface RuleViolation {
  code: TwiggyErrorCode;
  message: string;
  hint?: string;
}

export interface CheckDishResult {
  allowed: boolean;
  violations: RuleViolation[];
  warnings: string[];
}

const KNOWN_ALLERGEN_SET = new Set<string>(KNOWN_ALLERGENS);

export interface ExpandedAllergens {
  canonical: Set<string>;
  unknown: Set<string>;
  checkFishInName: boolean;
}

export const SUPPORTED_ALLERGEN_INPUTS = [
  ...KNOWN_ALLERGENS,
  'groundnut',
  'moongfali',
  'milk',
  'lactose',
  'doodh',
  'wheat',
  'nuts',
  'soya',
  'seafood',
  'anda',
] as const;

const FILLER_WORDS = new Set([
  'allergy',
  'allergies',
  'allergic',
  'intolerance',
  'intolerant',
  'sensitivity',
  'sensitive',
  'products',
  'product',
  'free',
  'avoid',
  'no',
  'without',
  'foods',
  'food',
  'contains',
  'containing',
  'derived',
  'based',
  'items',
  'item',
  'to',
  'of',
  'diet',
  'restriction',
  'restrictions',
  'only',
  'strictly',
  'please',
  'nahi',
  'chahiye',
]);

function normalizeAllergenToken(raw: string): string {
  const words = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '';
  const core = words.filter((w) => !FILLER_WORDS.has(w));
  return core.join('_');
}

function mapCanonicalAllergen(token: string): {
  canonical: string[];
  checkFishInName?: boolean;
} | null {
  switch (token) {
    case 'groundnut':
    case 'groundnuts':
    case 'moongfali':
    case 'moongphali':
    case 'mungfali':
    case 'peanut':
    case 'peanuts':
      return { canonical: ['peanut'] };
    case 'milk':
    case 'lactose':
    case 'doodh':
    case 'dudh':
    case 'dairy':
      return { canonical: ['dairy'] };
    case 'wheat':
    case 'gluten':
      return { canonical: ['gluten'] };
    case 'nuts':
    case 'nut':
      return { canonical: ['peanut', 'tree_nut'] };
    case 'tree_nut':
    case 'tree_nuts':
    case 'treenut':
    case 'treenuts':
      return { canonical: ['tree_nut'] };
    case 'soya':
    case 'soy':
    case 'soybean':
    case 'soybeans':
      return { canonical: ['soy'] };
    case 'seafood':
      return { canonical: ['shellfish'], checkFishInName: true };
    case 'shellfish':
      return { canonical: ['shellfish'] };
    case 'egg':
    case 'eggs':
    case 'anda':
    case 'ande':
      return { canonical: ['egg'] };
    default:
      if (KNOWN_ALLERGEN_SET.has(token)) {
        return { canonical: [token] };
      }
      return null;
  }
}

/**
 * Expands raw allergen names using synonym & phrase rules:
 * - phrases like "peanut allergy", "peanut-free", "lactose intolerance", "dairy products"
 *   are stripped of filler words and mapped to canonical allergens.
 * - groundnut/moongfali -> peanut; milk/lactose/doodh -> dairy; wheat -> gluten;
 *   nuts -> peanut + tree_nut; soya -> soy; seafood -> shellfish + fish-in-name check.
 * - any term that cannot be mapped is recorded in `unknown`.
 */
export function expandAllergens(rawList: readonly string[]): ExpandedAllergens {
  const canonical = new Set<string>();
  const unknown = new Set<string>();
  let checkFishInName = false;

  for (const raw of rawList) {
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed) continue;

    // First try the direct underscored string, then try stripping filler words
    const direct = trimmed.replace(/[\s-]+/g, '_');
    const mapped =
      mapCanonicalAllergen(direct) ?? mapCanonicalAllergen(normalizeAllergenToken(trimmed));

    if (mapped) {
      for (const c of mapped.canonical) canonical.add(c);
      if (mapped.checkFishInName) checkFishInName = true;
    } else {
      unknown.add(trimmed);
    }
  }

  return { canonical, unknown, checkFishInName };
}

/**
 * Strictly validates and normalizes allergen inputs.
 * Rejects any unmapped term with INVALID_INPUT and the list of supported terms.
 */
export function normalizeAllergenList(rawList: readonly string[]): string[] {
  const expanded = expandAllergens(rawList);
  if (expanded.unknown.size > 0) {
    const bad = Array.from(expanded.unknown).join(', ');
    throw new TwiggyError(
      'INVALID_INPUT',
      `Unsupported allergen term(s): ${bad}. Supported allergens: ${KNOWN_ALLERGENS.join(', ')}, seafood (plus common synonyms like groundnut, milk, lactose, wheat, nuts, soya, moongfali, doodh, anda).`,
      { statusCode: 400 },
    );
  }
  const result = new Set<string>(expanded.canonical);
  if (expanded.checkFishInName) {
    result.add('seafood');
  }
  return Array.from(result).sort();
}

export function effectiveAllergens(
  userAllergens: readonly string[],
  cartExcludedAllergens: readonly string[] = [],
): ExpandedAllergens {
  return expandAllergens([...userAllergens, ...cartExcludedAllergens]);
}

export function checkDiet(diet: string, dish: Pick<RuleDish, 'name' | 'vegType' | 'jainFriendly'>): RuleViolation | null {
  switch (diet) {
    case 'veg':
      if (dish.vegType !== 'veg') {
        return {
          code: 'DIET_BLOCKED',
          message: `"${dish.name}" is ${dish.vegType} and violates your vegetarian diet.`,
          hint: 'Choose a veg dish instead.',
        };
      }
      return null;
    case 'jain':
      if (!dish.jainFriendly || dish.vegType !== 'veg') {
        return {
          code: 'DIET_BLOCKED',
          message: `"${dish.name}" is not Jain-friendly.`,
          hint: 'Choose a Jain-friendly vegetarian dish instead.',
        };
      }
      return null;
    case 'eggetarian':
      if (dish.vegType !== 'veg' && dish.vegType !== 'egg') {
        return {
          code: 'DIET_BLOCKED',
          message: `"${dish.name}" is ${dish.vegType} and violates your eggetarian diet.`,
          hint: 'Choose a veg or egg dish instead.',
        };
      }
      return null;
    case 'nonveg':
    default:
      return null;
  }
}

export function checkAllergens(
  dish: Pick<RuleDish, 'name' | 'allergens'>,
  userAllergens: readonly string[],
  cartExcludedAllergens: readonly string[] = [],
): { violations: RuleViolation[]; warnings: string[] } {
  const violations: RuleViolation[] = [];
  const warnings: string[] = [];

  const eff = effectiveAllergens(userAllergens, cartExcludedAllergens);
  const hasAnyAllergy =
    eff.canonical.size > 0 || eff.unknown.size > 0 || eff.checkFishInName;

  if (!hasAnyAllergy) {
    return { violations, warnings };
  }

  // Missing allergen field blocks for any user with an allergy
  if (!Array.isArray(dish.allergens)) {
    violations.push({
      code: 'ALLERGEN_BLOCKED',
      message: `"${dish.name}" is missing allergen information and is blocked for your safety.`,
      hint: 'Pick a dish with verified allergen tags.',
    });
    return { violations, warnings };
  }

  const dishExpanded = expandAllergens(dish.allergens);
  const matchedCanonical: string[] = [];
  for (const allergen of eff.canonical) {
    if (dishExpanded.canonical.has(allergen)) {
      matchedCanonical.push(allergen);
    }
  }

  if (matchedCanonical.length > 0) {
    violations.push({
      code: 'ALLERGEN_BLOCKED',
      message: `"${dish.name}" contains allergen(s): ${matchedCanonical.join(', ')}.`,
      hint: 'Choose a dish without these allergens.',
    });
  }

  const nameLower = dish.name.toLowerCase();

  if (eff.checkFishInName && /\bfish\b/i.test(nameLower)) {
    violations.push({
      code: 'ALLERGEN_BLOCKED',
      message: `"${dish.name}" appears to contain fish (blocked by your seafood restriction).`,
      hint: 'Choose a non-seafood dish.',
    });
  }

  if (eff.unknown.size > 0) {
    const unsupported = Array.from(eff.unknown).join(', ');
    violations.push({
      code: 'ALLERGEN_BLOCKED',
      message: `Your profile contains unsupported allergen term(s): ${unsupported}. Please fix your profile to use supported allergens (${KNOWN_ALLERGENS.join(', ')}, seafood) before ordering.`,
      hint: 'Update your profile allergens with supported terms.',
    });
  }

  return { violations, warnings };
}

/**
 * Pure safety guardrail check called from search, get_menu, add_to_cart, preview_order, and place_order.
 */
export function checkDish(
  dish: RuleDish,
  restaurant: RuleRestaurant,
  user: RuleUser,
  cartConstraints: RuleCartConstraints = {},
  options?: { at?: Date; checkOpen?: boolean },
): CheckDishResult {
  const violations: RuleViolation[] = [];
  const warnings: string[] = [];

  if (restaurant.city !== user.city) {
    violations.push({
      code: 'NOT_IN_YOUR_CITY',
      message: `This restaurant is in ${restaurant.city}, not your city (${user.city}).`,
      hint: 'Search for restaurants in your city.',
    });
  }

  const checkOpen = options?.checkOpen ?? true;
  if (checkOpen && !isRestaurantOpen(restaurant, options?.at)) {
    violations.push({
      code: 'RESTAURANT_CLOSED',
      message: 'This restaurant is currently closed and cannot take orders.',
      hint: 'Pick an open restaurant.',
    });
  }

  const dietViolation = checkDiet(user.diet, dish);
  if (dietViolation) {
    violations.push(dietViolation);
  }

  const allergenResult = checkAllergens(
    dish,
    user.allergens,
    cartConstraints.excludedAllergens,
  );
  violations.push(...allergenResult.violations);
  warnings.push(...allergenResult.warnings);

  return {
    allowed: violations.length === 0,
    violations,
    warnings,
  };
}
