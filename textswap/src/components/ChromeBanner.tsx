export function ChromeBanner() {
  return (
    <aside aria-label="Upcoming feature" className="mx-auto max-w-5xl px-5 pb-16">
      <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-line bg-panel px-6 py-5 sm:flex-row sm:items-center">
        <div>
          <p className="font-medium tracking-tight">Chrome extension coming soon</p>
          <p className="text-sm text-muted">Fix text on any image without leaving the page.</p>
        </div>
        <span className="rounded-full border border-line bg-white px-3 py-1 text-xs font-medium text-muted">
          Coming soon
        </span>
      </div>
    </aside>
  );
}
