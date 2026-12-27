import { isRestaurantOpen } from './clock';
import type { TwiggyErrorCode } from './errors';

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

/**
 * Expands raw allergen names using synonym rules:
 * - groundnut -> peanut
 * - milk, lactose -> dairy
 * - wheat -> gluten
 * - nuts -> peanut + tree_nut
 * - soya -> soy
 * - seafood -> shellfish + block dishes with "fish" in name
 * - unknown allergens are preserved for name-substring blocking + warning
 */
export function expandAllergens(rawList: readonly string[]): ExpandedAllergens {
  const canonical = new Set<string>();
  const unknown = new Set<string>();
  let checkFishInName = false;

  for (const raw of rawList) {
    const token = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (!token) continue;

    switch (token) {
      case 'groundnut':
      case 'groundnuts':
      case 'moongfali':
      case 'moongphali':
      case 'mungfali':
      case 'peanut':
      case 'peanuts':
        canonical.add('peanut');
        break;
      case 'milk':
      case 'lactose':
      case 'doodh':
      case 'dudh':
      case 'dairy':
        canonical.add('dairy');
        break;
      case 'wheat':
      case 'gluten':
        canonical.add('gluten');
        break;
      case 'nuts':
      case 'nut':
        canonical.add('peanut');
        canonical.add('tree_nut');
        break;
      case 'tree_nut':
      case 'tree_nuts':
      case 'treenut':
      case 'treenuts':
        canonical.add('tree_nut');
        break;
      case 'soya':
      case 'soy':
      case 'soybean':
      case 'soybeans':
        canonical.add('soy');
        break;
      case 'seafood':
        canonical.add('shellfish');
        checkFishInName = true;
        break;
      case 'shellfish':
        canonical.add('shellfish');
        break;
      case 'egg':
      case 'eggs':
      case 'anda':
      case 'ande':
        canonical.add('egg');
        break;
      default:
        if (KNOWN_ALLERGEN_SET.has(token)) {
          canonical.add(token);
        } else {
          unknown.add(raw.trim().toLowerCase());
        }
        break;
    }
  }

  return { canonical, unknown, checkFishInName };
}

/**
 * Normalizes and unions user allergen inputs while keeping unknown items intact.
 */
export function normalizeAllergenList(rawList: readonly string[]): string[] {
  const expanded = expandAllergens(rawList);
  const result = new Set<string>([...expanded.canonical, ...expanded.unknown]);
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

  for (const unknown of eff.unknown) {
    if (unknown && nameLower.includes(unknown)) {
      violations.push({
        code: 'ALLERGEN_BLOCKED',
        message: `"${dish.name}" mentions "${unknown}" in its name and is blocked.`,
      });
    } else if (unknown) {
      warnings.push(
        `Allergen tags cannot verify "${unknown}"; only dish name matching was checked.`,
      );
    }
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
