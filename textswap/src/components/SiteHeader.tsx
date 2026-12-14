import { Logo } from "./Logo";

const NAV = [
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/#faq", label: "FAQ" },
];

export function SiteHeader() {
  return (
    <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5">
      <Logo />
      <nav aria-label="Primary" className="flex items-center gap-1 text-sm sm:gap-2">
        {NAV.map((n) => (
          <a
            key={n.href}
            href={n.href}
            className="hidden rounded-full px-3 py-2 text-muted transition-colors hover:text-ink sm:inline-block"
          >
            {n.label}
          </a>
        ))}
        <span className="rounded-full border border-line bg-brand-soft px-3 py-1.5 text-xs font-medium text-brand">
          1 free edit
        </span>
      </nav>
    </header>
  );
}
