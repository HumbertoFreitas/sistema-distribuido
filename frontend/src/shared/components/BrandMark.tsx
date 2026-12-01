export function BrandMark() {
  return <span className="brand inline-flex shrink-0 items-center gap-2.5 text-foreground" aria-label="Sabor & Arte">
    <svg aria-hidden="true" className="size-9 text-primary sm:size-11" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="25" cy="24" r="15" />
      <circle cx="25" cy="24" r="10.5" />
      <path d="M4 8v10c0 4 6 4 6 0V8M7 8v31M44 39V8c-4 3-5 10-5 17h5" />
    </svg>
    <span className="text-xl font-medium tracking-tight sm:text-2xl">sabor <em className="font-serif text-primary">&amp;</em> arte</span>
  </span>;
}
