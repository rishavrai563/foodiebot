import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import {
  addToCart,
  addToCartInputSchema,
  cancelOrder,
  cancelOrderOutputSchema,
  cartOutputSchema,
  getDatabase,
  getMenu,
  getMenuInputSchema,
  getMenuOutputSchema,
  getUserById,
  isTwiggyError,
  orderIdInputSchema,
  placeOrder,
  placeOrderInputSchema,
  placeOrderOutputSchema,
  previewOrder,
  previewOrderOutputSchema,
  searchRestaurants,
  searchRestaurantsInputSchema,
  searchRestaurantsOutputSchema,
  trackOrder,
  trackOrderOutputSchema,
  TwiggyError,
  viewCart,
} from '@twiggy/core';
import * as z from 'zod/v4';

function toolError(err: unknown) {
  if (isTwiggyError(err)) {
    return {
      isError: true as const,
      content: [{ type: 'text' as const, text: JSON.stringify(err.toJSON()) }],
    };
  }
  console.error('Unhandled MCP tool error:', err);
  return {
    isError: true as const,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred.',
        }),
      },
    ],
  };
}

function toolOk<T extends Record<string, unknown>>(payload: T) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

async function loadAuthedUser(userId: string | undefined) {
  if (!userId) {
    throw new TwiggyError('UNAUTHORIZED', 'Authentication required.');
  }
  const { db } = getDatabase();
  const user = await getUserById(db, userId);
  if (!user) {
    throw new TwiggyError('UNAUTHORIZED', 'User not found.');
  }
  return { db, user };
}

export const mcpHandler = createMcpHandler((ctx) => {
  const userId = ctx.authInfo?.extra?.userId as string | undefined;
  const server = new McpServer({
    name: 'twiggy',
    version: '1.0.0',
  });

  // 1. search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      description:
        'Search open restaurants and safe dishes in the authenticated user\'s city. Respects the user\'s diet and allergens automatically. Pass exclude_allergens for extra chat-only restrictions. Never invents restaurants or dishes.',
      inputSchema: searchRestaurantsInputSchema,
      outputSchema: searchRestaurantsOutputSchema,
      annotations: { readOnlyHint: true },
    },
    async (input) => {
      try {
        const { db, user } = await loadAuthedUser(userId);
        const out = await searchRestaurants(db, user, input);
        return toolOk(out);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  // 2. get_menu
  server.registerTool(
    'get_menu',
    {
      description:
        'Fetch safe dishes for a specific restaurant in the user\'s city. Unsafe dishes (diet or allergen violations) are hidden and counted in hidden_unsafe_count. Shows is_open status.',
      inputSchema: getMenuInputSchema,
      outputSchema: getMenuOutputSchema,
      annotations: { readOnlyHint: true },
    },
    async (input) => {
      try {
        const { db, user } = await loadAuthedUser(userId);
        const out = await getMenu(db, user, input);
        return toolOk(out);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  // 3. add_to_cart
  server.registerTool(
    'add_to_cart',
    {
      description:
        'Add, update, swap, or remove a dish in the user\'s cart. Use mode="set" and quantity=0 to remove a line. Use replace_dish_id to swap a dish. Ask the user before setting replace_cart=true when switching restaurants. Chat-only exclude_allergens are unioned with profile allergens and never loosen them. Explicit max_total is a hard cap and may only be lowered; set confirm_raise_budget=true ONLY after the user explicitly asks for a higher budget limit.',
      inputSchema: addToCartInputSchema,
      outputSchema: cartOutputSchema,
      annotations: { readOnlyHint: false },
    },
    async (input) => {
      try {
        const { db, user } = await loadAuthedUser(userId);
        const out = await addToCart(db, user, input);
        return toolOk(out);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  // 4. view_cart
  server.registerTool(
    'view_cart',
    {
      description: 'View the user\'s current cart, total, ETA, constraints, and warnings.',
      inputSchema: z.object({}),
      outputSchema: cartOutputSchema,
      annotations: { readOnlyHint: true },
    },
    async () => {
      try {
        const { db, user } = await loadAuthedUser(userId);
        const out = await viewCart(db, user);
        return toolOk(out);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  // 5. preview_order
  server.registerTool(
    'preview_order',
    {
      description:
        'Create a 5-minute single-use confirmation_id bound to the current cart and profile. ALWAYS show the preview (items, total, ETA, delivery address) to the user and get an explicit yes before calling place_order. Ask separately if needs_high_value_confirmation or needs_over_budget_confirmation is true.',
      inputSchema: z.object({}),
      outputSchema: previewOrderOutputSchema,
      annotations: { readOnlyHint: false },
    },
    async () => {
      try {
        const { db, user } = await loadAuthedUser(userId);
        const out = await previewOrder(db, user);
        return toolOk(out);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  // 6. place_order
  server.registerTool(
    'place_order',
    {
      description:
        'Place the order using a valid, unexpired confirmation_id from preview_order. ONLY call this after showing the preview to the user and receiving an explicit yes. For high-value orders (above ₹2,000) or orders above the user\'s default budget, the FIRST call ALWAYS returns HIGH_VALUE_CONFIRMATION_REQUIRED or OVER_BUDGET_CONFIRMATION_REQUIRED even if flags are set; ask the user separately and call again with the matching flag only after explicit confirmation.',
      inputSchema: placeOrderInputSchema,
      outputSchema: placeOrderOutputSchema,
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async (input) => {
      try {
        const { db, user } = await loadAuthedUser(userId);
        const supportsElicitation = Boolean(server.server.getClientCapabilities()?.elicitation);
        let effectiveInput = { ...input };

        for (let step = 0; step < 3; step++) {
          try {
            const out = await placeOrder(db, user, effectiveInput);
            return toolOk(out);
          } catch (err) {
            if (
              supportsElicitation &&
              isTwiggyError(err) &&
              (err.code === 'HIGH_VALUE_CONFIRMATION_REQUIRED' ||
                err.code === 'OVER_BUDGET_CONFIRMATION_REQUIRED')
            ) {
              const elicited = await server.server.elicitInput({
                mode: 'form',
                message: err.message,
                requestedSchema: {
                  type: 'object',
                  properties: {
                    confirm: {
                      type: 'boolean',
                      title: 'Confirm placing this order',
                      default: false,
                    },
                  },
                  required: ['confirm'],
                },
              });
              if (elicited.action === 'accept' && elicited.content?.confirm === true) {
                if (err.code === 'HIGH_VALUE_CONFIRMATION_REQUIRED') {
                  effectiveInput = { ...effectiveInput, confirm_high_value: true };
                } else {
                  effectiveInput = { ...effectiveInput, confirm_over_budget: true };
                }
                continue;
              }
            }
            return toolError(err);
          }
        }
        return toolError(new TwiggyError('CONFIRMATION_REQUIRED', 'Confirmation was not completed.'));
      } catch (err) {
        return toolError(err);
      }
    },
  );

  // 7. track_order
  server.registerTool(
    'track_order',
    {
      description: 'Track the status and timeline of one of the authenticated user\'s orders.',
      inputSchema: orderIdInputSchema,
      outputSchema: trackOrderOutputSchema,
      annotations: { readOnlyHint: true },
    },
    async ({ order_id }) => {
      try {
        const { db, user } = await loadAuthedUser(userId);
        const out = await trackOrder(db, user, order_id);
        return toolOk(out);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  // 8. cancel_order
  server.registerTool(
    'cancel_order',
    {
      description:
        'Cancel one of the authenticated user\'s orders (only allowed while PLACED or ACCEPTED).',
      inputSchema: orderIdInputSchema,
      outputSchema: cancelOrderOutputSchema,
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async ({ order_id }) => {
      try {
        const { db, user } = await loadAuthedUser(userId);
        const out = await cancelOrder(db, user, order_id);
        return toolOk(out);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  return server;
});
