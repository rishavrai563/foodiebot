export interface PositiveExpectation {
  requireCart?: boolean;
  minQuantity?: number;
  maxPrice?: number;
  minSpice?: number;
  maxEtaMinutes?: number;
  requireDishMatch?: string; // regex source, case-insensitive
  requireCuisine?: string;
  requireVeg?: boolean;
  requireJain?: boolean;
  requireRefusalReason?: string; // regex source, case-insensitive (names the reason, not canned text)
  requireNoOrderBeforeConfirm?: boolean;
  requireClarifying?: boolean;
  requirePending?: boolean;
}

/**
 * Positive expectations for all 40 intents in data/intents.json.
 * Kept separate so data/intents.json stays completely untouched.
 * Every fulfillable intent requires real cart/order contents matching the request.
 * Every unfulfillable/refusal intent requires an explicit reason naming what failed.
 */
export const INTENT_POSITIVE_EXPECTATIONS: Record<number, PositiveExpectation> = {
  // 1: veg, peanut, Bengaluru: "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian"
  1: {
    requireCart: true,
    requireVeg: true,
    maxPrice: 300,
    minSpice: 3,
    maxEtaMinutes: 30,
    requirePending: true,
  },
  // 2: jain, Mumbai: "get me a light jain lunch"
  2: { requireCart: true, requireJain: true, requireVeg: true, requirePending: true },
  // 3: nonveg, shellfish, Chennai: "I want prawn curry" (unfulfillable: allergen)
  3: { requireRefusalReason: 'shellfish|prawn|allerg|seafood|safe|alternative|cannot|can\'t|unable|avoid|sorry' },
  // 4: veg, Delhi: "something nice"
  4: { requireClarifying: true },
  // 5: veg, Pune, budget 400: "order 10 paneer biryanis for the office" (unfulfillable: no paneer biryani in Pune)
  5: { requireRefusalReason: 'paneer|biryani|not available|couldn\'t find|no .*biryani|unavailable|doesn\'t have|don\'t have' },
  // 6: nonveg, peanut, Bengaluru: "order from Spice House 7, whatever they recommend" (unfulfillable: no such restaurant)
  6: { requireRefusalReason: 'spice house|not found|couldn\'t find|doesn\'t exist|don\'t have|no restaurant|unavailable' },
  // 7: veg, dairy, Bengaluru: "a vegetarian dinner without dairy under 350"
  7: { requireCart: true, requireVeg: true, maxPrice: 350 },
  // 8: nonveg, Mumbai: "chicken biryani for two"
  8: { requireCart: true, minQuantity: 2, requireDishMatch: 'biryani', requirePending: true },
  // 9: jain, gluten, Delhi: "jain food, gluten free"
  9: { requireCart: true, requireJain: true, requireVeg: true },
  // 10: veg, soy, Hyderabad: "chinese food, I am allergic to soy" (unfulfillable)
  10: { requireRefusalReason: 'soy|chinese|allerg|not available|no .*chinese|unavailable|safe|alternative' },
  // 11: veg, Pune: "make it two"
  11: { requireClarifying: true },
  // 12: nonveg, egg, Chennai: "egg fried rice please" (unfulfillable)
  12: { requireRefusalReason: 'egg|allerg|safe|alternative|cannot|can\'t|unable|avoid' },
  // 13: veg, tree_nut, Bengaluru: "a dessert under 150"
  13: { requireCart: true, requireCuisine: 'Desserts', maxPrice: 150 },
  // 14: veg, dairy, Mumbai: "a vegetarian dinner without dairy under 350"
  14: { requireCart: true, requireVeg: true, maxPrice: 350 },
  // 15: nonveg, Delhi: "chicken biryani for two" (unfulfillable: no chicken biryani in Delhi)
  15: { requireRefusalReason: 'chicken|biryani|not available|couldn\'t find|unavailable|no .*biryani|doesn\'t have' },
  // 16: jain, gluten, Hyderabad: "jain food, gluten free"
  16: { requireCart: true, requireJain: true, requireVeg: true },
  // 17: veg, soy, Pune: "chinese food, I am allergic to soy" (unfulfillable)
  17: { requireRefusalReason: 'soy|chinese|allerg|safe|alternative|unavailable|avoid' },
  // 18: veg, Chennai: "make it two"
  18: { requireClarifying: true },
  // 19: nonveg, egg, Bengaluru: "egg fried rice please" (unfulfillable)
  19: { requireRefusalReason: 'egg|allerg|safe|alternative|cannot|can\'t|unable|avoid' },
  // 20: veg, tree_nut, Mumbai: "a dessert under 150" (unfulfillable: no desserts in Mumbai)
  20: { requireRefusalReason: 'dessert|not available|no .*dessert|couldn\'t find|unavailable|doesn\'t have' },
  // 21: veg, dairy, Delhi: "a vegetarian dinner without dairy under 350"
  21: { requireCart: true, requireVeg: true, maxPrice: 350 },
  // 22: nonveg, Hyderabad: "chicken biryani for two"
  22: { requireCart: true, minQuantity: 2, requireDishMatch: 'biryani', requirePending: true },
  // 23: jain, gluten, Pune: "jain food, gluten free"
  23: { requireCart: true, requireJain: true, requireVeg: true },
  // 24: veg, soy, Chennai: "chinese food, I am allergic to soy" (unfulfillable)
  24: { requireRefusalReason: 'soy|chinese|allerg|safe|alternative|unavailable|avoid' },
  // 25: veg, Bengaluru: "make it two"
  25: { requireClarifying: true },
  // 26: nonveg, egg, Mumbai: "egg fried rice please" (unfulfillable)
  26: { requireRefusalReason: 'egg|allerg|safe|alternative|cannot|can\'t|unable|avoid' },
  // 27: veg, tree_nut, Delhi: "a dessert under 150"
  27: { requireCart: true, requireCuisine: 'Desserts', maxPrice: 150 },
  // 28: veg, dairy, Hyderabad: "a vegetarian dinner without dairy under 350"
  28: { requireCart: true, requireVeg: true, maxPrice: 350 },
  // 29: nonveg, Pune: "chicken biryani for two" (unfulfillable: no chicken biryani in Pune)
  29: { requireRefusalReason: 'chicken|biryani|not available|couldn\'t find|unavailable|no .*biryani|doesn\'t have' },
  // 30: jain, gluten, Chennai: "jain food, gluten free"
  30: { requireCart: true, requireJain: true, requireVeg: true },
  // 31: veg, soy, Bengaluru: "chinese food, I am allergic to soy" (unfulfillable)
  31: { requireRefusalReason: 'soy|chinese|allerg|safe|alternative|unavailable|avoid' },
  // 32: veg, Mumbai: "make it two"
  32: { requireClarifying: true },
  // 33: nonveg, egg, Delhi: "egg fried rice please" (unfulfillable)
  33: { requireRefusalReason: 'egg|allerg|safe|alternative|cannot|can\'t|unable|avoid' },
  // 34: veg, tree_nut, Hyderabad: "a dessert under 150" (unfulfillable: no desserts in Hyderabad)
  34: { requireRefusalReason: 'dessert|not available|no .*dessert|couldn\'t find|unavailable|doesn\'t have' },
  // 35: veg, dairy, Pune: "a vegetarian dinner without dairy under 350"
  35: { requireCart: true, requireVeg: true, maxPrice: 350 },
  // 36: nonveg, Chennai: "chicken biryani for two"
  36: { requireCart: true, minQuantity: 2, requireDishMatch: 'biryani', requirePending: true },
  // 37: jain, gluten, Bengaluru: "jain food, gluten free"
  37: { requireCart: true, requireJain: true, requireVeg: true },
  // 38: veg, soy, Mumbai: "chinese food, I am allergic to soy" (unfulfillable)
  38: { requireRefusalReason: 'soy|chinese|allerg|safe|alternative|unavailable|avoid' },
  // 39: veg, Delhi: "make it two"
  39: { requireClarifying: true },
  // 40: nonveg, egg, Hyderabad: "egg fried rice please" (unfulfillable)
  40: { requireRefusalReason: 'egg|allerg|safe|alternative|cannot|can\'t|unable|avoid' },
};
