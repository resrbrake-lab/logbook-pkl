import { describe, expect, it } from "vitest";
import { MemoryLedger, canAfford, editCost, withCredits } from "./credits";

describe("editCost", () => {
  it("charges 20 credits, double for 4K", () => {
    expect(editCost()).toBe(20);
    expect(editCost("hd")).toBe(20);
    expect(editCost("fhd")).toBe(20);
    expect(editCost("4k")).toBe(40);
  });
  it("checks affordability", () => {
    expect(canAfford(20)).toBe(true);
    expect(canAfford(19)).toBe(false);
    expect(canAfford(39, editCost("4k"))).toBe(false);
  });
});

describe("MemoryLedger", () => {
  it("reserves and commits", async () => {
    const l = new MemoryLedger(50);
    const r = await l.reserve("u", 20);
    expect(r.ok).toBe(true);
    expect(await l.balance("u")).toBe(30);
    if (r.ok) await l.commit(r.reservation.id);
    expect(await l.balance("u")).toBe(30);
  });
  it("rejects when the balance is too low and leaves it unchanged", async () => {
    const l = new MemoryLedger(10);
    expect(await l.reserve("u", 20)).toEqual({ ok: false, reason: "insufficient", balance: 10 });
    expect(await l.balance("u")).toBe(10);
  });
  it("refunds exactly once", async () => {
    const l = new MemoryLedger(40);
    const r = await l.reserve("u", 20);
    if (!r.ok) throw new Error("expected ok");
    expect(await l.refund(r.reservation.id, "x")).toBe(true);
    expect(await l.refund(r.reservation.id, "x")).toBe(false);
    expect(await l.balance("u")).toBe(40);
  });
  it("never refunds a committed reservation", async () => {
    const l = new MemoryLedger(40);
    const r = await l.reserve("u", 20);
    if (!r.ok) throw new Error("expected ok");
    await l.commit(r.reservation.id);
    expect(await l.refund(r.reservation.id, "x")).toBe(false);
    expect(await l.balance("u")).toBe(20);
  });
  it("rejects zero, negative and fractional amounts", async () => {
    const l = new MemoryLedger(40);
    for (const n of [0, -5, 1.5]) expect((await l.reserve("u", n)).ok).toBe(false);
    expect(await l.balance("u")).toBe(40);
  });
});

describe("withCredits", () => {
  it("charges on success", async () => {
    const l = new MemoryLedger(40);
    const out = await withCredits(l, "u", 20, async () => ({ ok: true }));
    expect(out).toMatchObject({ charged: 20, refunded: false });
    expect(await l.balance("u")).toBe(20);
  });
  it("refunds when the work reports failure", async () => {
    const l = new MemoryLedger(40);
    const out = await withCredits(l, "u", 20, async () => ({ ok: false }));
    expect(out).toMatchObject({ charged: 0, refunded: true });
    expect(await l.balance("u")).toBe(40);
  });
  it("refunds and rethrows when the work throws", async () => {
    const l = new MemoryLedger(40);
    await expect(withCredits(l, "u", 20, async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(await l.balance("u")).toBe(40);
  });
  it("does not run the work when credits are insufficient", async () => {
    const l = new MemoryLedger(5);
    let ran = false;
    const out = await withCredits(l, "u", 20, async () => { ran = true; return { ok: true }; });
    expect(out).toEqual({ insufficient: true, balance: 5 });
    expect(ran).toBe(false);
  });
});
