import Link from "next/link";
import { SITE } from "@/lib/site";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight" aria-label={`${SITE.name} home`}>
      <span className="grid size-7 place-items-center rounded-lg bg-ink" aria-hidden="true">
        <svg viewBox="0 0 32 32" className="size-5">
          <path d="M9 10h14M16 10v13" stroke="#d4e7b8" strokeWidth="3" strokeLinecap="round" fill="none" />
        </svg>
      </span>
      <span>{SITE.name}</span>
    </Link>
  );
}
