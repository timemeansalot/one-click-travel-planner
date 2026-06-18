import { describe, expect, it } from "vitest";
import { getAmapJsConfig, getAmapJsConfigNotice } from "./amap-js-config";

describe("getAmapJsConfig", () => {
  it("returns null when the JS API key or security code is missing", () => {
    expect(getAmapJsConfig({ NEXT_PUBLIC_AMAP_JS_API_KEY: "js-key" })).toBeNull();
    expect(getAmapJsConfig({ NEXT_PUBLIC_AMAP_SECURITY_JS_CODE: "security" })).toBeNull();
  });

  it("returns the trimmed browser map config when both public values are set", () => {
    expect(
      getAmapJsConfig({
        NEXT_PUBLIC_AMAP_JS_API_KEY: " js-key ",
        NEXT_PUBLIC_AMAP_SECURITY_JS_CODE: " security ",
      }),
    ).toEqual({
      key: "js-key",
      securityJsCode: "security",
    });
  });
});

describe("getAmapJsConfigNotice", () => {
  it("explains whether the native AMap JS map can be used", () => {
    expect(getAmapJsConfigNotice(null)).toContain("NEXT_PUBLIC_AMAP_JS_API_KEY");
    expect(getAmapJsConfigNotice({ key: "js-key", securityJsCode: "security" })).toContain("高德 JS API");
  });
});
