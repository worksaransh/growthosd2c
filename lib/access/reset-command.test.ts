import { describe, expect, it } from "vitest";
import { EMAIL_PLACEHOLDER, resetCommand } from "./reset-command";

describe("the password reset command", () => {
  it("fills in an ordinary email address", () => {
    expect(resetCommand("priya@example.com")).toBe("npm run db:reset-password -- priya@example.com");
    expect(resetCommand("  priya.k+ops@example.com ")).toBe("npm run db:reset-password -- priya.k+ops@example.com");
  });

  it("shows a placeholder until there is one", () => {
    expect(resetCommand("")).toBe(`npm run db:reset-password -- ${EMAIL_PLACEHOLDER}`);
    expect(resetCommand("priya")).toBe(`npm run db:reset-password -- ${EMAIL_PLACEHOLDER}`);
    expect(resetCommand("priya@company")).toBe(`npm run db:reset-password -- ${EMAIL_PLACEHOLDER}`);
  });

  it("never lets something typed in the box become part of the command", () => {
    for (const hostile of [
      "a@b.co; rm -rf .",
      "a@b.co && echo hi",
      "a@b.co | more",
      "$(whoami)@b.co",
      "`id`@b.co",
      "a@b.co > out",
      'a@b.co"',
      "a@b.co'",
      "a b@c.co",
      "a@b.co\nrm x",
      "a@b.co\\",
    ]) {
      expect(resetCommand(hostile)).toBe(`npm run db:reset-password -- ${EMAIL_PLACEHOLDER}`);
    }
  });
});
