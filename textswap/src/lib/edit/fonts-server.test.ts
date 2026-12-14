import { describe, expect, it } from "vitest";
import { fontAlias, isAllowedFontUrl, parseFontUrl } from "./fonts-server";

describe("font source safety", () => {
  it("parses the TTF url from Google Fonts css", () => {
    const css = `@font-face { font-family: 'Tinos'; font-weight: 700; src: url(https://fonts.gstatic.com/s/tinos/v34/abc.ttf) format('truetype'); }`;
    expect(parseFontUrl(css)).toBe("https://fonts.gstatic.com/s/tinos/v34/abc.ttf");
  });
  it("returns null when there is no url", () => {
    expect(parseFontUrl("body { color: red }")).toBeNull();
  });
  it("allows only https fonts.gstatic.com", () => {
    expect(isAllowedFontUrl("https://fonts.gstatic.com/s/x.ttf")).toBe(true);
    expect(isAllowedFontUrl("http://fonts.gstatic.com/s/x.ttf")).toBe(false);
    expect(isAllowedFontUrl("https://evil.example.com/x.ttf")).toBe(false);
    expect(isAllowedFontUrl("https://fonts.gstatic.com.evil.com/x.ttf")).toBe(false);
    expect(isAllowedFontUrl("https://127.0.0.1/x.ttf")).toBe(false);
    expect(isAllowedFontUrl("not a url")).toBe(false);
  });
  it("builds a distinct alias per weight and style", () => {
    expect(fontAlias("Tinos", 700, false)).not.toBe(fontAlias("Tinos", 400, false));
    expect(fontAlias("Tinos", 400, true)).not.toBe(fontAlias("Tinos", 400, false));
  });
});
