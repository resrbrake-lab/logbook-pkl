import { CREDITS_PER_EDIT } from "./site";

/** Mock until Supabase accounts exist (Stage 6): every visitor has the free edit. */
export const MOCK_AVAILABLE_CREDITS = 20;

export const canAfford = (available: number, cost = CREDITS_PER_EDIT) => available >= cost;
