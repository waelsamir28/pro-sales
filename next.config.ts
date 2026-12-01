import type { NextConfig } from "next";

// DESKTOP_BUILD=1 ينتج مخرجات standalone يُغلَّف بها تطبيق Electron. البناء العادي لا يتغير.
const nextConfig: NextConfig = {
  ...(process.env.DESKTOP_BUILD === "1"
    ? {
        output: "standalone" as const,
        // التطبيق المكتبي لا يستخدم تحسين الصور على الخادم؛ هذا يُبقي sharp (ثنائيات كبيرة) خارج الحزمة
        images: { unoptimized: true },
      }
    : {}),
};

export default nextConfig;
