import { describe, expect, it } from "vitest";
import { ValidationError, parseId, parseLimit, parseNewItem } from "../src/validation.js";

describe("parseNewItem", () => {
  it("accepts a valid item and trims the name", () => {
    expect(parseNewItem(JSON.stringify({ name: "  Brake pad ", priceCents: 1999 }))).toEqual({
      name: "Brake pad",
      description: null,
      priceCents: 1999,
    });
  });

  it("reports every invalid field", () => {
    try {
      parseNewItem(JSON.stringify({ name: "", description: 3, priceCents: -1 }));
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as ValidationError).issues).toHaveLength(3);
    }
  });

  it.each([undefined, "not json", "[]", "null"])("rejects body %s", (body) => {
    expect(() => parseNewItem(body)).toThrow(ValidationError);
  });
});

describe("parseLimit / parseId", () => {
  it("defaults limit to 20 and bounds it", () => {
    expect(parseLimit(undefined)).toBe(20);
    expect(() => parseLimit("0")).toThrow(ValidationError);
    expect(() => parseLimit("101")).toThrow(ValidationError);
  });

  it("only accepts positive integer ids", () => {
    expect(parseId("42")).toBe(42);
    for (const bad of [undefined, "0", "-1", "1.5", "abc"]) {
      expect(() => parseId(bad)).toThrow(ValidationError);
    }
  });
});
