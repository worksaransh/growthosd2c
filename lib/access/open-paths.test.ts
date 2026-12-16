import { describe, expect, it } from "vitest";
import { isOpenFile } from "./open-paths";

describe("isOpenFile", () => {
  it("lets a signed-out browser read what installing the app needs", () => {
    for (const path of ["/manifest.webmanifest", "/sw.js", "/offline.html", "/embed", "/icons/icon-192.png", "/icons/icon-maskable-512.png", "/icons/app.ico"]) {
      expect(isOpenFile(path)).toBe(true);
    }
  });

  it("keeps every screen, download and data route behind the sign-in", () => {
    for (const path of ["/", "/alerts", "/settings", "/data/import-center", "/account/password", "/orders", "/inventory/forecast", "/icons", "/iconsX/icon.png", "/sw.js.map", "/embed/x", "/embedded", "/manifest.webmanifest/x", "/../settings"]) {
      expect(isOpenFile(path)).toBe(false);
    }
  });
});
