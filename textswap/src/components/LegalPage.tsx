import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-2xl px-5 py-10">
        <h1 className="text-4xl font-medium tracking-[-0.03em]">{title}</h1>
        <p className="mt-2 rounded-lg border border-line bg-panel px-3 py-2 text-xs text-muted">
          Draft. This text is a placeholder and must be reviewed by a lawyer before launch.
        </p>
        <div className="mt-6 space-y-4 text-sm leading-relaxed text-muted [&_h2]:mt-8 [&_h2]:text-base [&_h2]:font-medium [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc">
          {children}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
