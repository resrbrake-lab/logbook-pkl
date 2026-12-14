const STEPS = [
  { n: "01", title: "Upload", body: "Drop in a PNG, JPG or WebP of your own menu, poster or flyer." },
  { n: "02", title: "Select text", body: "Draw a box around the words you want to change, or describe the edit in a sentence." },
  { n: "03", title: "Replace and download", body: "We match font, color and perspective, then you download the result." },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="mx-auto max-w-5xl px-5 py-16 sm:py-24">
      <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted">How it works</p>
      <h2 id="how-title" className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">
        Three steps. No layers.
      </h2>
      <ol className="mt-10 grid gap-4 md:grid-cols-3">
        {STEPS.map((s) => (
          <li key={s.n} className="rounded-2xl border border-line bg-white p-6">
            <span className="grid size-8 place-items-center rounded-lg bg-panel text-[11px] font-semibold text-muted">
              {s.n}
            </span>
            <h3 className="mt-4 text-lg font-medium tracking-tight">{s.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
