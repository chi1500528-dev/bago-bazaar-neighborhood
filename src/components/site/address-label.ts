/** Presentation only: don't rewrite the merchant's saved address. */
export function addressLabel(address: string | null, township: string) {
  const parts = [...(address ?? "").split(","), township]
    .map((part) => part.trim())
    .filter(Boolean);
  return parts
    .filter(
      (part, index) =>
        parts.findIndex(
          (candidate) => candidate.toLocaleLowerCase() === part.toLocaleLowerCase(),
        ) === index,
    )
    .join(", ");
}
