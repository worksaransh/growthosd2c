import type { MetadataRoute } from "next";

// What a browser needs to install this as an app: a name, an icon, and how to open it (its own window, at the front door).
// The icons are the files in public/icons (icon.svg is the source). The colours are the page background of the light theme.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "D2C Growth Command Center",
    short_name: "D2C Command Center",
    description: "Sales, ads, shipping, payments and stock for Luxor Office, in one place.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f4f5fa",
    theme_color: "#f4f5fa",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Right-click the installed app's icon for these.
    shortcuts: [
      { name: "Alerts", url: "/alerts", description: "What needs attention now" },
      { name: "Import data", url: "/data/import-center", description: "Upload the latest files" },
    ],
  };
}
