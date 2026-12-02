// اقتراح 2: سياسة قوة كلمة المرور — حد أدنى 8 أحروف مع حرف ورقم
export const MIN_PASSWORD_LENGTH = 8;
const COMMON = new Set(["12345678", "password", "123456789", "qwerty123", "1234567890", "11111111", "00000000", "admin123", "cashyou123"]);

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) return `كلمة المرور يجب أن تكون ${MIN_PASSWORD_LENGTH} أحرف على الأقل`;
  if (!/[A-Za-z]/.test(password)) return "كلمة المرور يجب أن تحتوي على حرف إنجليزي واحد على الأقل";
  if (!/[0-9]/.test(password)) return "كلمة المرور يجب أن تحتوي على رقم واحد على الأقل";
  if (COMMON.has(password.toLowerCase())) return "كلمة المرور ضعيفة وشائعة. اختر كلمة مرور أقوى";
  return null;
}

export function validatePin(pin: string): string | null {
  if (typeof pin !== "string" || !/^\d{4,6}$/.test(pin)) return "الرقم السري يجب أن يكون من 4 إلى 6 أرقام";
  return null;
}
