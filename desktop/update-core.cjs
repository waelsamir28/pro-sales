"use strict";
// منطق التحديث التلقائي (بدون Electron حتى يمكن اختباره): اختيار أحدث إصدار سطح مكتب من GitHub، ومقارنة الأرقام، والتحقق من رابط التنزيل
const SETUP_NAME = "PRO-SALES-setup-x64.exe";
const RELEASES_URL = "https://api.github.com/repos/waelsamir28/pro-sales/releases?per_page=20";
const TAG_PREFIX = "desktop-v";

function parseVersion(text) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(text || "").trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

// true إذا كان candidate أحدث من current (أرقام منفصلة: 1.0.31 أحدث من 1.0.30)
function isNewer(candidate, current) {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

// يختار أعلى إصدار سطح مكتب صالح: غير مسودة، وغير تجريبي، ويحتوي ملف التثبيت
function pickRelease(releases) {
  let best = null;
  for (const release of Array.isArray(releases) ? releases : []) {
    if (!release || release.draft || release.prerelease) continue;
    const tag = String(release.tag_name || "");
    if (!tag.startsWith(TAG_PREFIX)) continue;
    const version = tag.slice(TAG_PREFIX.length);
    if (!parseVersion(version)) continue;
    const asset = (release.assets || []).find(item => item && item.name === SETUP_NAME);
    if (!asset || !isTrustedDownload(asset.browser_download_url)) continue;
    if (best && !isNewer(version, best.version)) continue;
    best = {
      version,
      url: asset.browser_download_url,
      size: Number(asset.size) || 0,
      sha256: typeof asset.digest === "string" && asset.digest.startsWith("sha256:") ? asset.digest.slice(7) : "",
    };
  }
  return best;
}

// التنزيل مسموح فقط من صفحة إصدارات المستودع نفسه على github.com
function isTrustedDownload(url) {
  return /^https:\/\/github\.com\/waelsamir28\/pro-sales\/releases\/download\/[^/]+\/PRO-SALES-setup-x64\.exe$/.test(String(url || ""));
}

module.exports = { SETUP_NAME, RELEASES_URL, parseVersion, isNewer, pickRelease, isTrustedDownload };
