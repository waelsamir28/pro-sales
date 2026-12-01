// معرّف التثبيت: يُنشأ مرة واحدة لكل متصفح/جهاز ويُستخدم في كود التفعيل. آمن للاستخدام في المتصفح.
export const INSTALLATION_KEY = "cy-installation";

export function getInstallationId(): string {
  let value = localStorage.getItem(INSTALLATION_KEY);
  if (!value) { value = crypto.randomUUID().slice(0, 19).toUpperCase(); localStorage.setItem(INSTALLATION_KEY, value); }
  return value;
}
