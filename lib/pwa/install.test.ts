import { describe, expect, it } from "vitest";
import { browserKind, installApp, installStatus, installSteps } from "./install";

const UA = {
  chrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  firefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0",
  safari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  opera: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/115.0.0.0",
  iphoneChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1",
};

describe("browserKind", () => {
  it("tells the browsers apart, even though most of them say they are Chrome and Safari too", () => {
    expect(browserKind(UA.chrome)).toBe("chrome");
    expect(browserKind(UA.edge)).toBe("edge");
    expect(browserKind(UA.firefox)).toBe("firefox");
    expect(browserKind(UA.safari)).toBe("safari");
    expect(browserKind(UA.opera)).toBe("other");
    expect(browserKind(UA.iphoneChrome)).toBe("chrome");
    expect(browserKind("")).toBe("other");
  });
});

describe("installSteps", () => {
  it("gives every browser some way forward, named in that browser's own words", () => {
    expect(installSteps("chrome")).toMatch(/Install page as app/);
    expect(installSteps("edge")).toMatch(/Install this site as an app/);
    expect(installSteps("safari")).toMatch(/Add to Dock/);
    expect(installSteps("firefox")).toMatch(/Chrome or Edge/);
    expect(installSteps("other")).toMatch(/Chrome or Edge/);
  });
});

describe("on the server", () => {
  it("shows nothing and offers nothing, since there is no browser to install into", async () => {
    expect(installStatus()).toBe("unknown");
    expect(await installApp()).toBe("unavailable");
  });
});
