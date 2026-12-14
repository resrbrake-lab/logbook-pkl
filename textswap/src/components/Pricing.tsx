import { PLANS } from "@/lib/site";

export function Pricing() {
  return (
    <section id="pricing" aria-labelledby="pricing-title" className="border-y border-line bg-white py-16 sm:py-24">
      <div className="mx-auto max-w-5xl px-5">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted">Pricing</p>
        <h2 id="pricing-title" className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">
          Pay per edit. No subscription.
        </h2>
        <p className="mt-3 text-muted">Each edit costs 20 credits. Failed edits are refunded automatically.</p>

        <ul className="mt-10 grid gap-4 md:grid-cols-3">
          {PLANS.map((p) => (
            <li
              key={p.id}
              className={`flex flex-col rounded-2xl border p-6 ${
                p.highlighted ? "border-brand bg-brand-soft/60" : "border-line bg-paper"
              }`}
            >
              <h3 className="font-medium">{p.name}</h3>
              <p className="mt-3 text-4xl font-medium tracking-[-0.04em]">{p.price}</p>
              <p className="mt-1 text-sm text-muted">{p.note}</p>
              <ul className="mt-5 space-y-2 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <span className="text-brand" aria-hidden="true">
                      ✓
                    </span>
                    {f}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
