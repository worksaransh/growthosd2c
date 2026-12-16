import { brandChip, brandInitials, type BrandChip as Chip } from "@/lib/access/brand";

// Full class names (not built up from the chip's name) so the stylesheet keeps them.
const STYLE: Record<Chip, string> = {
  accent: "border-accent bg-accent/15",
  good: "border-good bg-good/15",
  warning: "border-warning bg-warning/15",
  serious: "border-serious bg-serious/15",
  critical: "border-critical bg-critical/15",
  ink: "border-ink bg-ink/10",
};

/** A brand's colour and initials. The same brand is always the same colour, so brands are told apart at a glance and the name is never the only clue. */
export function BrandChip({ id, name, size = "md" }: { id: string; name: string; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-md border font-semibold text-ink ${STYLE[brandChip(id)]} ${size === "sm" ? "size-6 text-[10px]" : "size-8 text-xs"}`}
    >
      {brandInitials(name)}
    </span>
  );
}
