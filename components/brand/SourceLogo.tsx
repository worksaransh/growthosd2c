import { siGoogleads, siGoogleanalytics, siMeta, siShopify, siWhatsapp } from "simple-icons";

/** The logo of a service the app reads from, on a white tile so it looks the same in light and dark. Marks that come from the services' own sites sit in /public/logos; the rest come from the
 * simple-icons set; a service with no mark gets its first letter. They only say which service a screen is about: no endorsement is implied. */
type Mark = { kind: "icon"; path: string; color: string; title: string } | { kind: "img"; src: string; title: string } | { kind: "letter"; letter: string; title: string };

const icon = (i: { path: string; hex: string; title: string }): Mark => ({ kind: "icon", path: i.path, color: `#${i.hex}`, title: i.title });

const MARKS: Record<string, Mark> = {
  shopify: icon(siShopify),
  meta: icon(siMeta),
  meta_ads: icon(siMeta),
  google_ads: icon(siGoogleads),
  ga4: icon(siGoogleanalytics),
  whatsapp: icon(siWhatsapp),
  gokwik: { kind: "img", src: "/logos/gokwik.svg", title: "GoKwik" },
  kwikengage: { kind: "img", src: "/logos/gokwik.svg", title: "KwikEngage" },
  prozo: { kind: "img", src: "/logos/prozo.png", title: "Prozo" },
  payu: { kind: "img", src: "/logos/payu.svg", title: "PayU" },
  shiprocket: { kind: "img", src: "/logos/shiprocket.jpg", title: "Shiprocket" },
  delhivery: { kind: "img", src: "/logos/delhivery.png", title: "Delhivery" },
  clarity: { kind: "img", src: "/logos/clarity.png", title: "Microsoft Clarity" },
  proship: { kind: "img", src: "/logos/proship.png", title: "Proship" },
};

export function sourceKey(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("shopify")) return "shopify";
  if (n.includes("meta")) return "meta_ads";
  if (n.includes("google ads") || n.includes("google_ads")) return "google_ads";
  if (n.includes("analytics") || n.includes("ga4")) return "ga4";
  if (n.includes("clarity")) return "clarity";
  if (n.includes("kwikengage")) return "kwikengage";
  if (n.includes("gokwik")) return "gokwik";
  if (n.includes("prozo")) return "prozo";
  if (n.includes("proship")) return "proship";
  if (n.includes("shiprocket")) return "shiprocket";
  if (n.includes("delhivery")) return "delhivery";
  if (n.includes("payu")) return "payu";
  if (n.includes("whatsapp")) return "whatsapp";
  return n;
}

export function SourceLogo({ source, size = 32 }: { source: string; size?: number }) {
  const mark = MARKS[sourceKey(source)];
  const tile = { width: size, height: size };
  const base = "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-white";
  if (!mark) return <span aria-hidden style={tile} className={`${base} text-xs font-semibold text-neutral-700`}>{source.slice(0, 1).toUpperCase()}</span>;
  if (mark.kind === "icon")
    return (
      <span role="img" aria-label={mark.title} style={tile} className={base}>
        <svg viewBox="0 0 24 24" width={size * 0.6} height={size * 0.6} fill={mark.color} aria-hidden>
          <path d={mark.path} />
        </svg>
      </span>
    );
  if (mark.kind === "img")
    return (
      <span style={tile} className={`${base} p-[3px]`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={mark.src} alt={mark.title} width={size} height={size} className="size-full object-contain" />
      </span>
    );
  return (
    <span role="img" aria-label={mark.title} style={tile} className={`${base} text-sm font-semibold text-neutral-700`}>
      {mark.letter}
    </span>
  );
}
