const months = ["ဇန်နဝါရီ", "ဖေဖော်ဝါရီ", "မတ်", "ဧပြီ", "မေ", "ဇွန်", "ဇူလိုင်", "ဩဂုတ်", "စက်တင်ဘာ", "အောက်တိုဘာ", "နိုဝင်ဘာ", "ဒီဇင်ဘာ"];
export const BAGO_TIME_ZONE = "Asia/Yangon";
const digits = (value: string) => value.replace(/\d/g, n => "၀၁၂၃၄၅၆၇၈၉"[Number(n)] ?? n);
export function bagoDay(value: string | number | Date) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: BAGO_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
export function fullDate(value: string | number | Date, lang: string) {
  const date = new Date(value); if (!Number.isFinite(date.getTime())) return "";
  if (lang !== "my") return new Intl.DateTimeFormat("en-GB", { timeZone: BAGO_TIME_ZONE, day: "numeric", month: "long", year: "numeric" }).format(date);
  const [year, month, day] = bagoDay(date).split("-");
  return `${digits(year ?? "")} ${months[Number(month) - 1] ?? ""} ${digits(String(Number(day)))}`;
}
export function shortTime(value: string | number | Date, lang: string) {
  return new Intl.DateTimeFormat(lang === "my" ? "my-MM" : "en-GB", { timeZone: BAGO_TIME_ZONE, hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}
export function fullDateTime(value: string | number | Date, lang: string) { return `${fullDate(value, lang)} · ${shortTime(value, lang)}`; }
export function relativeDay(value: string | number | Date, now = Date.now()) { const day = bagoDay(value); return day === bagoDay(now) ? "today" : day === bagoDay(now - 86_400_000) ? "yesterday" : undefined; }
