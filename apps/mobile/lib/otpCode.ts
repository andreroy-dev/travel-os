export const OTP_LENGTH = 6;

/**
 * The digits a code box should hold after its text changed from `prev` to `next`.
 * Typing gives at most one new digit. A paste (keyboard suggestion, paste menu, autofill) can arrive appended
 * to digits already typed, or wrapped in words ("Your code is 123 456"): keep the pasted code's first six digits.
 */
export function otpDigits(prev: string, next: string, length = OTP_LENGTH): string {
  const digits = next.replace(/\D/g, '');
  if (digits.length <= length) return digits;
  const pasted = prev && digits.startsWith(prev) ? digits.slice(prev.length) : digits;
  return pasted.slice(0, length);
}
