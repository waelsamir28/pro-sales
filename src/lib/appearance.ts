// خيارات الخط والمظهر لشاشة الإعدادات والواجهة. القيم تُحفظ في الإعدادات وتُتحقق منها في الخادم.
export const fontOptions = [
  { id: "cairo", label: "Cairo (الافتراضي)", stack: "'Cairo', Arial, sans-serif" },
  { id: "noto-kufi", label: "Noto Kufi Arabic", stack: "'Noto Kufi Arabic', Arial, sans-serif" },
  { id: "tajawal", label: "Tajawal", stack: "'Tajawal', Arial, sans-serif" },
  { id: "almarai", label: "Almarai", stack: "'Almarai', Arial, sans-serif" },
];
export const fontIds = fontOptions.map(f => f.id);
export function fontStack(id?: string) { return (fontOptions.find(f => f.id === id) ?? fontOptions[0]).stack; }
