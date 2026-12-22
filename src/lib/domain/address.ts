/**
 * Saved-address rules shared by the Address Book and Checkout. The database keeps one address
 * text; the form's street, ward and delivery note are lines of that text, and are only split
 * apart again when putting them back together gives exactly the saved text.
 */
export const ADDRESS_TYPES = ["home", "work", "family", "other"] as const;
export type AddressType = (typeof ADDRESS_TYPES)[number];

/** The word saved in `label` for the three fixed types; anything else is the customer's own label. */
const SAVED: Record<Exclude<AddressType, "other">, string> = {
  home: "Home",
  work: "Work",
  family: "Family",
};
const WORDS: Record<Exclude<AddressType, "other">, readonly string[]> = {
  home: ["home", "အိမ်"],
  work: ["work", "office", "အလုပ်", "ရုံး"],
  family: ["family", "မိဘအိမ်"],
};

export function addressType(label: string | null | undefined): AddressType {
  const word = (label ?? "").trim().toLowerCase();
  for (const type of ["home", "work", "family"] as const)
    if (WORDS[type].includes(word)) return type;
  return "other";
}

/** What to store in `label`: the fixed word, or the customer's own text for Other (null if empty). */
export function addressLabelFor(type: AddressType, custom: string) {
  return type === "other" ? custom.trim() || null : SAVED[type];
}

type TypeKey = "addr.type_home" | "addr.type_work" | "addr.type_family";
/** A fixed type in the reader's language; a custom label exactly as the customer wrote it. */
export function addressTypeLabel(label: string | null | undefined, t: (key: TypeKey) => string) {
  const type = addressType(label);
  return type === "other" ? (label ?? "").trim() : t(`addr.type_${type}`);
}

export type AddressParts = { street: string; ward: string; note: string };

export function composeAddress(parts: AddressParts) {
  const lines = [parts.street.trim()];
  if (parts.ward.trim()) lines.push(parts.ward.trim());
  if (parts.note.trim()) lines.push(`(${parts.note.trim()})`);
  return lines.join("\n");
}

/**
 * Street, ward and note of a saved address. Text that was not written by the form (every older
 * address) is returned whole as the street, so opening and saving it never changes it.
 */
export function splitAddress(text: string): AddressParts {
  const whole = { street: text, ward: "", note: "" };
  const lines = text.split("\n");
  if (lines.length < 2 || lines.length > 3) return whole;
  const last = lines[lines.length - 1] ?? "";
  const noted = /^\(.+\)$/.test(last);
  if (lines.length === 3 && !noted) return whole;
  const parts: AddressParts = {
    street: lines[0] ?? "",
    ward: noted ? (lines.length === 3 ? (lines[1] ?? "") : "") : (lines[1] ?? ""),
    note: noted ? last.slice(1, -1) : "",
  };
  return composeAddress(parts) === text ? parts : whole;
}

/** One readable line for lists: street and ward together, the delivery note kept apart. */
export function addressSummary(text: string) {
  const { street, ward, note } = splitAddress(text);
  return { line: [street, ward].filter(Boolean).join(", "), note };
}
