import { BeforeAfter } from "./BeforeAfter";

const CHANGES = [
  ["Title", "SUNDAY BRUNCH → SATURDAY BRUNCH"],
  ["Hours", "9 AM – 2 PM → 8 AM – 1 PM"],
  ["Prices", "$12 → $14 and $14 → $16"],
];

export function DemoSection() {
  return (
    <section id="demo" aria-labelledby="demo-title" className="border-y border-line bg-white py-16 sm:py-24">
      <div className="mx-auto grid max-w-5xl items-center gap-10 px-5 md:grid-cols-2 md:gap-16">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted">See the difference</p>
          <h2 id="demo-title" className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">
            Same lettering. New words.
          </h2>
          <p className="mt-4 text-muted">
            Drag the handle. The marble background, gold serif and spacing stay put. Only the words change.
          </p>
          <dl className="mt-6 divide-y divide-line border-y border-line text-sm">
            {CHANGES.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-3">
                <dt className="font-medium">{k}</dt>
                <dd className="text-right text-muted">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <BeforeAfter />
      </div>
    </section>
  );
}
