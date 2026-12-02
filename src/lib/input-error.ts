// خطأ إدخال يُعاد للعميل برسالة واضحة وكود الحالة المناسب
export class InputError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
