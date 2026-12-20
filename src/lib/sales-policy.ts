// Illustrative demo assumptions, not statutory rates.
export function costLines(price: number) {
  const parking = 200000;
  const paise = Math.round(price * 100);
  const gst = Math.round((paise + parking * 100) * 5 / 100);
  const stamp = Math.round(paise * 6 / 100);
  const registration = Math.min(Math.round(paise / 100), 3000000);
  const total = paise + parking * 100 + gst + stamp + registration;
  return [
    ["Parking", parking], ["GST (5% incl. parking)", gst / 100],
    ["Stamp duty (6%)", stamp / 100], ["Registration (1%, capped at INR 30,000)", registration / 100],
    ["Estimated total including charges", total / 100],
  ] as const;
}

export function normalizePhone(value: unknown) {
  if (typeof value !== "string") return null;
  const phone = value.replace(/[ ()-]/g, "");
  if (/^[6-9]\d{9}$/.test(phone)) return "+91" + phone;
  return /^\+[1-9]\d{7,14}$/.test(phone) && (!phone.startsWith("+91") || /^\+91[6-9]\d{9}$/.test(phone)) ? phone : null;
}
