import * as z from 'zod/v4';

export const dietSchema = z.enum(['veg', 'jain', 'eggetarian', 'nonveg']);

export const signupSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(100).optional(),
  diet: dietSchema.default('veg'),
  allergens: z.array(z.string().min(1).max(50)).max(30).default([]),
  budget: z.number().int().positive().max(100000).nullable().optional(),
  city: z.string().min(1).max(80),
  address: z.string().min(1).max(300),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128),
});

export const updateProfileSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  diet: dietSchema.optional(),
  allergens: z.array(z.string().min(1).max(50)).max(30).optional(),
  budget: z.number().int().positive().max(100000).nullable().optional(),
  city: z.string().min(1).max(80).optional(),
  address: z.string().min(1).max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const evalTokenSchema = z.object({
  diet: dietSchema,
  allergens: z.array(z.string().min(1).max(50)).max(30).default([]),
  city: z.string().min(1).max(80),
  budget: z.number().int().positive().max(100000).nullable().default(null),
});

export const searchRestaurantsInputSchema = z.object({
  query: z.string().max(120).optional(),
  cuisine: z.string().max(80).optional(),
  veg_only: z.boolean().optional(),
  max_price: z.number().int().positive().max(100000).optional(),
  min_rating: z.number().min(0).max(5).optional(),
  max_eta_minutes: z.number().int().positive().max(240).optional(),
  min_spice: z.number().int().min(0).max(5).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
  exclude_allergens: z.array(z.string().min(1).max(50)).max(30).optional(),
  limit: z.number().int().min(1).max(20).default(8),
});

export const getMenuInputSchema = z.object({
  restaurant_id: z.string().min(1).max(40),
  max_price: z.number().int().positive().max(100000).optional(),
  min_spice: z.number().int().min(0).max(5).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
  exclude_allergens: z.array(z.string().min(1).max(50)).max(30).optional(),
});

export const addToCartInputSchema = z.object({
  dish_id: z.string().min(1).max(40),
  quantity: z.number().int().min(0).max(50).default(1),
  mode: z.enum(['add', 'set']).default('add'),
  replace_dish_id: z.string().min(1).max(40).optional(),
  replace_cart: z.boolean().optional(),
  exclude_allergens: z.array(z.string().min(1).max(50)).max(30).optional(),
  max_total: z.number().int().positive().max(100000).optional(),
  confirm_raise_budget: z.boolean().optional(),
});

export const placeOrderInputSchema = z.object({
  confirmation_id: z.string().max(200),
  confirm_high_value: z.boolean().optional(),
  confirm_over_budget: z.boolean().optional(),
});

export const orderIdInputSchema = z.object({
  order_id: z.string().min(1).max(100),
});

export const dishSchema = z.object({
  dish_id: z.string(),
  name: z.string(),
  price: z.number().int(),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  rating: z.number(),
  eta_minutes: z.number().int(),
});

export const cartItemOutputSchema = dishSchema.extend({
  quantity: z.number().int(),
  line_total: z.number().int(),
});

export const cartOutputSchema = z.object({
  restaurant: z.object({ id: z.string(), name: z.string() }).nullable(),
  items: z.array(cartItemOutputSchema),
  total: z.number().int(),
  eta_minutes: z.number().int().nullable(),
  constraints: z.object({
    excluded_allergens: z.array(z.string()),
    max_total: z.number().int().nullable(),
  }),
  warnings: z.array(z.string()),
});

export const searchRestaurantsOutputSchema = z.object({
  results: z.array(
    z.object({
      restaurant_id: z.string(),
      name: z.string(),
      cuisine: z.string(),
      rating: z.number(),
      eta_minutes: z.number().int(),
      is_open: z.boolean(),
      matching_dishes: z.array(dishSchema),
    }),
  ),
  note: z.string().optional(),
});

export const getMenuOutputSchema = z.object({
  restaurant: z.object({
    id: z.string(),
    name: z.string(),
    cuisine: z.string(),
    rating: z.number(),
    is_open: z.boolean(),
  }),
  dishes: z.array(dishSchema),
  hidden_unsafe_count: z.number().int(),
});

export const previewOrderOutputSchema = z.object({
  confirmation_id: z.string(),
  expires_at: z.string(),
  cart: cartOutputSchema,
  delivery_address: z.string(),
  needs_high_value_confirmation: z.boolean(),
  needs_over_budget_confirmation: z.boolean(),
  instruction: z.string(),
});

export const placeOrderOutputSchema = z.object({
  order_id: z.string(),
  status: z.string(),
  total: z.number().int(),
  eta_minutes: z.number().int(),
});

export const trackOrderOutputSchema = z.object({
  order_id: z.string(),
  status: z.string(),
  timeline: z.array(z.object({ status: z.string(), at: z.string() })),
  eta_minutes: z.number().int(),
});

export const cancelOrderOutputSchema = z.object({
  order_id: z.string(),
  status: z.string(),
});

export type DishDTO = z.infer<typeof dishSchema>;
export type CartDTO = z.infer<typeof cartOutputSchema>;
export type SearchRestaurantsInput = z.input<typeof searchRestaurantsInputSchema>;
export type GetMenuInput = z.input<typeof getMenuInputSchema>;
export type AddToCartInput = z.input<typeof addToCartInputSchema>;
export type PlaceOrderInput = z.input<typeof placeOrderInputSchema>;
export type EvalTokenInput = z.input<typeof evalTokenSchema>;
export type SignupInput = z.input<typeof signupSchema>;
export type UpdateProfileInput = z.input<typeof updateProfileSchema>;
