// يبني نسخة سطح المكتب: Next.js (standalone) + تطبيق Electron + PostgreSQL مضمّن، ثم ينتج exe عبر electron-builder.
// الاستخدام: node desktop/build.mjs            (Windows: exe مثبّت و portable)
//           node desktop/build.mjs --prepare-only  (تجهيز المجلدات فقط للفحص)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "desktop-build");
const appDir = path.join(outDir, "app");
const serverDir = path.join(outDir, "server");
const prepareOnly = process.argv.includes("--prepare-only");
const env = {
  ...process.env,
  DESKTOP_BUILD: "1",
  DATABASE_URL: process.env.DATABASE_URL || "postgres://build:build@127.0.0.1:5432/build",
};

function run(command) {
  console.log(`\n> ${command}`);
  const result = spawnSync(command, { cwd: root, stdio: "inherit", shell: true, env });
  if (result.status !== 0) throw new Error(`فشل الأمر: ${command}`);
}

function resolvePackage(name, fromDir) {
  let dir = fromDir;
  for (;;) {
    const candidate = path.join(dir, "node_modules", name);
    if (fs.existsSync(path.join(candidate, "package.json"))) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

// ينسخ الحزمة وتبعياتها بنفس بنية node_modules، حتى يجد Node كل وحدة كما كانت.
const bundled = new Set();
function bundlePackage(pkgDir, { skipPaths = [] } = {}) {
  const real = fs.realpathSync(pkgDir);
  if (bundled.has(real)) return;
  bundled.add(real);
  const destination = path.join(appDir, path.relative(root, pkgDir));
  fs.cpSync(pkgDir, destination, {
    recursive: true,
    dereference: true,
    filter: src => !skipPaths.some(skip => src.endsWith(skip)),
  });
  const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8"));
  for (const dep of Object.keys(pkg.dependencies ?? {})) {
    const depDir = resolvePackage(dep, pkgDir);
    if (!depDir) throw new Error(`تبعية مفقودة: ${dep} من ${pkg.name}`);
    bundlePackage(depDir);
  }
}

// روابط .next/node_modules التي ينشئها Turbopack (اسم مُجزّأ -> حزمة) تشير إلى مسار مطلق داخل .next/standalone.
// نستبدل كل رابط بنسخة فعلية من الحزمة الهدف، لأن الرابط يفقد معناه عند النقل وعلى Windows يحتاج صلاحيات خاصة.
function materializeAliasLinks(aliasDir) {
  if (!fs.existsSync(aliasDir)) return;
  for (const entry of fs.readdirSync(aliasDir, { withFileTypes: true })) {
    if (!entry.isSymbolicLink()) continue;
    const link = path.join(aliasDir, entry.name);
    const source = fs.realpathSync(link);
    fs.rmSync(link);
    fs.cpSync(source, link, { recursive: true, dereference: true });
  }
}

// ملفات الخرائط (.map) للتشخيص فقط، ولا يحتاجها التطبيق عند التشغيل.
function removeSourceMaps(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) removeSourceMaps(full);
    else if (entry.name.endsWith(".map")) fs.rmSync(full);
  }
}

function assertNoSymlinks(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`رابط رمزي في الحزمة: ${full}`);
    if (entry.isDirectory()) assertNoSymlinks(full);
  }
}

// ملفات PostgreSQL التي يحتاجها الخادم فعلاً على Windows (محسوبة من جدول الاستيراد في postgres.exe و initdb.exe).
// أي ملف آخر في bin (pg_ctl، مكتبات wx، libecpg، أدوات العميل) لا يُستخدم، وحذفه يقلّص التثبيت بشكل كبير.
const PG_WIN_BIN_KEEP = new Set([
  "postgres.exe", "initdb.exe",
  "icudt67.dll", "icuin67.dll", "icuuc67.dll", "libcrypto-3-x64.dll", "libiconv-2.dll", "libintl-9.dll",
  "liblz4.dll", "libpq.dll", "libssl-3-x64.dll", "libxml2.dll", "libzstd.dll", "zlib1.dll",
]);

// يحذف ما لا يستخدمه التطبيق من حزمة PostgreSQL المضمّنة: رسائل الترجمة، ومعظم الإضافات، والتوثيق.
function prunePostgres(pgPackageDir, platform) {
  const native = path.join(pgPackageDir, "native");
  const rm = target => fs.rmSync(target, { recursive: true, force: true });
  rm(path.join(native, "share", "locale"));
  rm(path.join(native, "share", "doc"));
  const extensions = path.join(native, "share", "extension");
  if (fs.existsSync(extensions)) {
    for (const file of fs.readdirSync(extensions)) {
      if (!file.startsWith("plpgsql")) rm(path.join(extensions, file));
    }
  }
  const bin = path.join(native, "bin");
  if (platform === "win32" && fs.existsSync(bin)) {
    for (const file of fs.readdirSync(bin)) {
      if (!PG_WIN_BIN_KEEP.has(file)) rm(path.join(bin, file));
    }
  }
}

// sharp (تحسين الصور) غير مستخدم في التطبيق المكتبي، وnext.config يعطّل تحسين الصور لهذا البناء.
// حزمته وثنائيات @img (نحو 40 ميغابايت لـ Windows) تُحذف من الحزمة.
function removeSharp(serverNodeModules) {
  fs.rmSync(path.join(serverNodeModules, "sharp"), { recursive: true, force: true });
  fs.rmSync(path.join(serverNodeModules, "@img"), { recursive: true, force: true });
}

function prepare() {
  fs.rmSync(outDir, { recursive: true, force: true });
  const standalone = path.join(root, ".next", "standalone");
  if (!fs.existsSync(path.join(standalone, "server.js"))) throw new Error("مخرجات standalone غير موجودة. تأكد من بناء Next بـ DESKTOP_BUILD=1");

  // 1) خادم Next.js. نحوّل الروابط الرمزية إلى ملفات حقيقية: روابط Turbopack مطلقة وتشير إلى .next/standalone
  //    (فتنكسر عند نقل المجلد أو حذف البناء)، وعلى Windows تحتاج الروابط صلاحيات خاصة.
  fs.cpSync(standalone, serverDir, { recursive: true, dereference: true });
  materializeAliasLinks(path.join(serverDir, ".next", "node_modules"));
  fs.cpSync(path.join(root, ".next", "static"), path.join(serverDir, ".next", "static"), { recursive: true });
  if (fs.existsSync(path.join(root, "public"))) fs.cpSync(path.join(root, "public"), path.join(serverDir, "public"), { recursive: true });
  fs.cpSync(path.join(root, "drizzle"), path.join(serverDir, "drizzle"), { recursive: true });

  removeSharp(path.join(serverDir, "node_modules"));
  removeSourceMaps(serverDir);
  assertNoSymlinks(serverDir);

  // 2) تطبيق Electron
  fs.mkdirSync(appDir, { recursive: true });
  for (const file of ["main.cjs", "runtime.cjs", "preload.cjs", "update-core.cjs"]) fs.copyFileSync(path.join(root, "desktop", file), path.join(appDir, file));
  fs.mkdirSync(path.join(appDir, "assets"), { recursive: true });
  fs.copyFileSync(path.join(root, "desktop", "assets", "icon.png"), path.join(appDir, "assets", "icon.png"));
  const rootPkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({
    name: "cash-you-desktop",
    productName: "PRO SALES",
    version: rootPkg.version ?? "1.0.0",
    description: "PRO SALES - نقطة بيع وإدارة مخزون",
    main: "main.cjs",
    private: true,
    // التبعيات الوحيدة التي يحتاجها تطبيق سطح المكتب. electron-builder يجمع التبعيات من هذا الملف؛
    // بدونه يعود إلى package.json الجذر ويضم كل تبعيات الويب (next وplaywright وexceljs...) إلى الحزمة.
    dependencies: { "embedded-postgres": rootPkg.dependencies["embedded-postgres"] },
  }, null, 2));

  // 3) PostgreSQL المضمّن لهذه المنصة فقط (لا نضم ثنائيات المنصات الأخرى)
  const platformPackage = process.platform === "win32" ? "windows-x64" : `${process.platform}-${process.arch}`;
  const embedded = resolvePackage("embedded-postgres", root);
  const binaries = resolvePackage(`@embedded-postgres/${platformPackage}`, root);
  if (!embedded || !binaries) throw new Error(`حزمة PostgreSQL للمنصة ${platformPackage} غير مثبتة`);
  bundlePackage(embedded);
  bundlePackage(binaries, { skipPaths: [path.join("native", "include"), path.join("native", "share", "doc")] });
  prunePostgres(path.join(appDir, path.relative(root, binaries)), process.platform);
  removeSourceMaps(appDir);
  assertNoSymlinks(appDir);
  console.log(`\nتم التجهيز في ${outDir}`);
}

run("npx next build");
prepare();
if (!prepareOnly) {
  const target = process.platform === "win32" ? "--win" : "--dir";
  run(`npx electron-builder --config desktop/electron-builder.json ${target}`);
}
