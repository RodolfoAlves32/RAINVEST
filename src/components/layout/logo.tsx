export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#0b0d0e" />
      <rect x="0.5" y="0.5" width="63" height="63" rx="13.5" fill="none" stroke="#1f2427" />
      <path d="M17 46V18h12.5c6 0 9.5 3.2 9.5 8.3 0 4-2.2 6.8-6 7.7L40 46h-6.6l-6.5-11.4H23V46h-6Zm6-16.3h6.1c2.6 0 4-1.2 4-3.4s-1.4-3.4-4-3.4H23v6.8Z" fill="#eceff0" />
      <path d="M38 46l9-28h.4L56 46h-6l-2.8-9h0" fill="none" stroke="#10b981" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="font-semibold tracking-tight text-[15px] text-fg">RA <span className="text-brand">Invest</span></span>
    </span>
  );
}
