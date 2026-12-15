import { House, LayoutGrid, ShoppingCart } from "lucide-react";

// Share the same 24-unit silhouettes across the header and bottom bar.
export function ShoppingIcon({
  name,
  active = false,
}: {
  name: "home" | "categories" | "orders" | "cart" | "account";
  active?: boolean;
}) {
  const props = {
    "aria-hidden": true,
    width: 24,
    height: 24,
    strokeWidth: 1.8,
    fill: active ? "currentColor" : "none",
  } as const;
  if (name === "home") return <House {...props} />;
  if (name === "categories") return <LayoutGrid {...props} />;
  if (name === "cart") return <ShoppingCart {...props} />;
  return (
    <svg
      {...props}
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === "orders" ? (
        <>
          <path d="M5 21V4a1 1 0 0 1 1.5-.87L9 4.5 12 3l3 1.5 2.5-1.37A1 1 0 0 1 19 4v17l-3.5-1.5L12 21l-3.5-1.5Z" />
          <path d="M9 9h6m-6 4h4" stroke={active ? "var(--card)" : "currentColor"} />
        </>
      ) : (
        <>
          <circle cx="12" cy="7.5" r="4" />
          <path d="M4 21c0-4.1 3.1-6.5 8-6.5s8 2.4 8 6.5" />
        </>
      )}
    </svg>
  );
}
