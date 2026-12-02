/** Presentation only: don't rewrite the merchant's saved address. */
export function addressLabel(address: string | null, township: string) {
  const street = (address ?? "").trim();
  const tail =
    street
      .split(/[/,\s]+/)
      .filter(Boolean)
      .pop() ?? "";
  if (
    tail &&
    tail.toLocaleLowerCase() === township.trim().toLocaleLowerCase() &&
    !street.includes(",")
  )
    return street;
  const parts = [...street.split(","), township].map((part) => part.trim()).filter(Boolean);
  return parts
    .filter(
      (part, index) =>
        parts.findIndex(
          (candidate) => candidate.toLocaleLowerCase() === part.toLocaleLowerCase(),
        ) === index,
    )
    .join(", ");
}
