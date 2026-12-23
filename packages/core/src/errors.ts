export type TwiggyErrorCode =
  | 'INVALID_INPUT'
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'ALLERGEN_BLOCKED'
  | 'DIET_BLOCKED'
  | 'RESTAURANT_CLOSED'
  | 'NOT_IN_YOUR_CITY'
  | 'DISH_UNAVAILABLE'
  | 'CART_CONFLICT'
  | 'CART_EMPTY'
  | 'BUDGET_EXCEEDED'
  | 'CONFIRMATION_REQUIRED'
  | 'CONFIRMATION_EXPIRED'
  | 'CONFIRMATION_STALE'
  | 'CONFIRMATION_USED'
  | 'HIGH_VALUE_CONFIRMATION_REQUIRED'
  | 'OVER_BUDGET_CONFIRMATION_REQUIRED'
  | 'TOO_LATE_TO_CANCEL';

export class TwiggyError extends Error {
  readonly code: TwiggyErrorCode;
  readonly hint?: string;
  readonly statusCode: number;

  constructor(code: TwiggyErrorCode, message: string, options?: { hint?: string; statusCode?: number }) {
    super(message);
    this.name = 'TwiggyError';
    this.code = code;
    this.hint = options?.hint;
    this.statusCode = options?.statusCode ?? defaultStatusForCode(code);
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      ...(this.hint ? { hint: this.hint } : {}),
    };
  }
}

function defaultStatusForCode(code: TwiggyErrorCode): number {
  switch (code) {
    case 'UNAUTHORIZED':
      return 401;
    case 'NOT_FOUND':
      return 404;
    case 'CART_CONFLICT':
    case 'CONFIRMATION_STALE':
    case 'CONFIRMATION_USED':
    case 'CONFIRMATION_EXPIRED':
    case 'TOO_LATE_TO_CANCEL':
    case 'RESTAURANT_CLOSED':
      return 409;
    case 'ALLERGEN_BLOCKED':
    case 'DIET_BLOCKED':
    case 'NOT_IN_YOUR_CITY':
    case 'BUDGET_EXCEEDED':
    case 'CONFIRMATION_REQUIRED':
    case 'HIGH_VALUE_CONFIRMATION_REQUIRED':
    case 'OVER_BUDGET_CONFIRMATION_REQUIRED':
    case 'DISH_UNAVAILABLE':
      return 422;
    case 'INVALID_INPUT':
    case 'CART_EMPTY':
    default:
      return 400;
  }
}

export function isTwiggyError(err: unknown): err is TwiggyError {
  return err instanceof TwiggyError;
}
