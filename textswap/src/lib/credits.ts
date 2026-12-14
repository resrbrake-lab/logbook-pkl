import { CREDITS_PER_EDIT } from "./site";

/** Mock until Supabase accounts exist (Stage 6): every visitor has the free edit. */
export const MOCK_AVAILABLE_CREDITS = 20;

export const canAfford = (available: number, cost = CREDITS_PER_EDIT) => available >= cost;

export const EXPORT_SIZES = ["original", "hd", "fhd", "4k"] as const;
export type ExportSize = (typeof EXPORT_SIZES)[number];

/** Long edge in px for each export size. `original` keeps the uploaded size. */
export const EXPORT_LONG_EDGE: Record<Exclude<ExportSize, "original">, number> = { hd: 1280, fhd: 1920, "4k": 3840 };

/** 20 credits per edit; 4K costs double because the upscale and encode are heavier. */
export function editCost(size: ExportSize = "original"): number {
  return size === "4k" ? CREDITS_PER_EDIT * 2 : CREDITS_PER_EDIT;
}

export type Reservation = { id: string; userId: string; amount: number };
export type ReserveResult = { ok: true; reservation: Reservation } | { ok: false; reason: "insufficient"; balance: number };

/**
 * Credit storage. A reservation takes the credits up front; the edit then
 * either commits it (success) or refunds it (any failure). Stage 6 provides a
 * Supabase implementation with the same contract.
 */
export interface CreditLedger {
  balance(userId: string): Promise<number>;
  reserve(userId: string, amount: number): Promise<ReserveResult>;
  commit(reservationId: string): Promise<void>;
  /** Idempotent: returns true only the first time a reserved (not committed) reservation is refunded. */
  refund(reservationId: string, reason: string): Promise<boolean>;
}

type Status = "reserved" | "committed" | "refunded";

export class MemoryLedger implements CreditLedger {
  private balances = new Map<string, number>();
  private reservations = new Map<string, Reservation & { status: Status; reason?: string }>();
  private seq = 0;

  constructor(private readonly initial = MOCK_AVAILABLE_CREDITS) {}

  async balance(userId: string): Promise<number> {
    return this.balances.get(userId) ?? this.initial;
  }

  async reserve(userId: string, amount: number): Promise<ReserveResult> {
    const balance = await this.balance(userId);
    if (!Number.isInteger(amount) || amount <= 0 || balance < amount) return { ok: false, reason: "insufficient", balance };
    this.balances.set(userId, balance - amount);
    const reservation = { id: `res_${++this.seq}`, userId, amount };
    this.reservations.set(reservation.id, { ...reservation, status: "reserved" });
    return { ok: true, reservation };
  }

  async commit(reservationId: string): Promise<void> {
    const r = this.reservations.get(reservationId);
    if (r?.status === "reserved") r.status = "committed";
  }

  async refund(reservationId: string, reason: string): Promise<boolean> {
    const r = this.reservations.get(reservationId);
    if (!r || r.status !== "reserved") return false;
    r.status = "refunded";
    r.reason = reason;
    this.balances.set(r.userId, (await this.balance(r.userId)) + r.amount);
    return true;
  }

  statusOf(reservationId: string): Status | undefined {
    return this.reservations.get(reservationId)?.status;
  }
}

/**
 * Run `work` against a reservation: commit on success, refund on any thrown
 * error or when `work` reports failure by returning `{ ok: false }`.
 */
export async function withCredits<T extends { ok: boolean }>(
  ledger: CreditLedger,
  userId: string,
  amount: number,
  work: () => Promise<T>,
): Promise<{ result: T; charged: number; refunded: boolean } | { insufficient: true; balance: number }> {
  const reserved = await ledger.reserve(userId, amount);
  if (!reserved.ok) return { insufficient: true, balance: reserved.balance };
  const id = reserved.reservation.id;
  try {
    const result = await work();
    if (result.ok) {
      await ledger.commit(id);
      return { result, charged: amount, refunded: false };
    }
    await ledger.refund(id, "edit_failed");
    return { result, charged: 0, refunded: true };
  } catch (err) {
    await ledger.refund(id, "error");
    throw err;
  }
}
