// Shown while a screen's figures are being worked out, so the page doesn't look frozen or blank. Pulses are switched off for people who ask for reduced motion.
export default function Loading() {
  return (
    <div role="status" aria-live="polite" aria-label="Loading" className="flex flex-col gap-6">
      <div className="h-8 w-64 rounded-md bg-wash motion-safe:animate-pulse" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 rounded-lg border border-line bg-surface motion-safe:animate-pulse" />
        ))}
      </div>
      <div className="h-64 rounded-lg border border-line bg-surface motion-safe:animate-pulse" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
