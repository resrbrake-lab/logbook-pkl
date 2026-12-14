import { UploadCard } from "./UploadCard";

const POINTS = ["Same layout", "AI font matching", "No Photoshop"];

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="mx-auto w-full max-w-5xl px-5 pb-16 pt-6 sm:pt-10">
      <div className="text-center">
        <p className="mx-auto inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.18em] text-muted">
          <span className="grid size-4 place-items-center rounded border border-muted/60 text-[9px] font-bold" aria-hidden="true">
            T
          </span>
          AI image text editor
        </p>

        <h1
          id="hero-title"
          className="mx-auto mt-5 text-[clamp(2.75rem,9vw,5.25rem)] font-medium leading-[1.02] tracking-[-0.045em]"
        >
          Edit text{" "}
          <span className="bg-[linear-gradient(transparent_62%,var(--color-hl)_62%,var(--color-hl)_92%,transparent_92%)] px-1">
            in image.
          </span>
          <span className="caret ml-0.5 inline-block h-[0.8em] w-[3px] translate-y-[0.08em] bg-brand align-baseline" aria-hidden="true" />
        </h1>

        <p className="relative mx-auto mt-5 max-w-xl text-balance text-base text-muted sm:text-lg">
          Change the words on your menu, poster or flyer. We match the font, color and perspective for you.
          <span
            className="pointer-events-none absolute -bottom-9 right-0 hidden -rotate-6 font-hand text-xl leading-5 text-brand lg:block"
            aria-hidden="true"
          >
            same look,
            <br />
            new words ↷
          </span>
        </p>

        <ul className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-muted">
          {POINTS.map((p) => (
            <li key={p} className="flex items-center gap-1.5">
              <span className="text-brand" aria-hidden="true">
                ✦
              </span>
              {p}
            </li>
          ))}
        </ul>
      </div>

      <UploadCard />
    </section>
  );
}
