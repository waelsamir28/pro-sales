import { describe, expect, it } from "vitest";
interface Core {
  SETUP_NAME: string;
  parseVersion: (text: string) => number[] | null;
  isNewer: (candidate: string, current: string) => boolean;
  pickRelease: (releases: unknown[]) => { version: string; url: string; size: number; sha256: string } | null;
  isTrustedDownload: (url: string) => boolean;
}
const core: Core = require("../../desktop/update-core.cjs");

const asset = (version: string, extra: Record<string, unknown> = {}) => ({
  name: core.SETUP_NAME,
  browser_download_url: `https://github.com/waelsamir28/pro-sales/releases/download/desktop-v${version}/${core.SETUP_NAME}`,
  size: 280000000,
  ...extra,
});

describe("version compare", () => {
  it("detects a newer patch, minor and major", () => {
    expect(core.isNewer("1.0.31", "1.0.30")).toBe(true);
    expect(core.isNewer("1.1.0", "1.0.99")).toBe(true);
    expect(core.isNewer("2.0.0", "1.9.9")).toBe(true);
  });
  it("same or older is not newer, and 1.0.10 is newer than 1.0.9", () => {
    expect(core.isNewer("1.0.30", "1.0.30")).toBe(false);
    expect(core.isNewer("1.0.29", "1.0.30")).toBe(false);
    expect(core.isNewer("1.0.10", "1.0.9")).toBe(true);
  });
  it("bad versions are never newer", () => {
    expect(core.isNewer("latest", "1.0.30")).toBe(false);
    expect(core.parseVersion("1.0")).toBeNull();
  });
});

describe("pickRelease", () => {
  it("picks the highest desktop version, skipping drafts, prereleases and other tags", () => {
    const picked = core.pickRelease([
      { tag_name: "v9.9.9", assets: [asset("9.9.9")] },
      { tag_name: "desktop-v1.0.31", draft: true, assets: [asset("1.0.31")] },
      { tag_name: "desktop-v1.0.32", prerelease: true, assets: [asset("1.0.32")] },
      { tag_name: "desktop-v1.0.30", assets: [asset("1.0.30")] },
      { tag_name: "desktop-v1.0.9", assets: [asset("1.0.9")] },
    ]);
    expect(picked?.version).toBe("1.0.30");
  });
  it("returns null when no installer asset exists", () => {
    expect(core.pickRelease([{ tag_name: "desktop-v1.0.31", assets: [{ name: "other.zip", browser_download_url: "https://github.com/waelsamir28/pro-sales/releases/download/x/other.zip" }] }])).toBeNull();
  });
  it("reads sha256 from the asset digest when present", () => {
    const hash = "a".repeat(64);
    expect(core.pickRelease([{ tag_name: "desktop-v1.0.31", assets: [asset("1.0.31", { digest: `sha256:${hash}` })] }])?.sha256).toBe(hash);
  });
  it("refuses download links outside this repository", () => {
    const evil = { ...asset("1.0.31"), browser_download_url: `https://evil.example.com/releases/download/x/${core.SETUP_NAME}` };
    expect(core.pickRelease([{ tag_name: "desktop-v1.0.31", assets: [evil] }])).toBeNull();
  });
});
