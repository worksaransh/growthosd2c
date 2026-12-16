/** The app's mark: three rising bars on an indigo tile. The same drawing is the browser icon (app/icon.svg). */
export function AppLogo({ size = 40 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 64 64" className="shrink-0">
      <rect width="64" height="64" rx="14" fill="#4f46e5" />
      <rect x="14" y="34" width="9" height="16" rx="2.5" fill="#fff" opacity=".7" />
      <rect x="27.5" y="25" width="9" height="25" rx="2.5" fill="#fff" opacity=".85" />
      <rect x="41" y="14" width="9" height="36" rx="2.5" fill="#fff" />
    </svg>
  );
}
