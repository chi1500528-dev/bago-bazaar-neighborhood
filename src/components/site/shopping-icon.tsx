import { Heart, LayoutGrid } from "lucide-react";

// Fixed 24-unit silhouettes. Only the foreground color changes on selection.
const paths = {
  home: "M10 3.2a3.2 3.2 0 0 1 4 0l6.3 5.1a3.3 3.3 0 0 1 1.2 2.6v7.3a3 3 0 0 1-3 3H15a1 1 0 0 1-1-1V16a2 2 0 0 0-4 0v4.2a1 1 0 0 1-1 1H5.5a3 3 0 0 1-3-3v-7.3a3.3 3.3 0 0 1 1.2-2.6Z",
  orders:
    "M4 4a1.5 1.5 0 0 1 2.3-1.3L8 3.8l3-1.5a2.2 2.2 0 0 1 2 0l3 1.5 1.7-1.1A1.5 1.5 0 0 1 20 4v16a1.5 1.5 0 0 1-2.3 1.3L16 20.2l-3 1.5a2.2 2.2 0 0 1-2 0l-3-1.5-1.7 1.1A1.5 1.5 0 0 1 4 20ZM8 8a1 1 0 1 0 0 2h8a1 1 0 1 0 0-2Zm0 5a1 1 0 1 0 0 2h5a1 1 0 1 0 0-2Z",
  cart: "M2 2h2a2 2 0 0 1 2 1.6L6.3 5h14a1.7 1.7 0 0 1 1.6 2.1l-1.8 7a2.6 2.6 0 0 1-2.5 2H9a3 3 0 0 1-3-2.4L3.9 4.3H2A1.15 1.15 0 1 1 2 2ZM9 18a2 2 0 1 0 .01 0Zm9 0a2 2 0 1 0 .01 0Z",
  chat: "M7 3h10a5.5 5.5 0 0 1 5.5 5.5v4A5.5 5.5 0 0 1 17 18h-6.7l-5.1 3.3a1 1 0 0 1-1.6-.9v-3.6A5.5 5.5 0 0 1 1.5 12.5v-4A5.5 5.5 0 0 1 7 3Zm.5 6.2a1.3 1.3 0 1 0 .01 0Zm4.5 0a1.3 1.3 0 1 0 .01 0Zm4.5 0a1.3 1.3 0 1 0 .01 0Z",
  account: "M12 2a4.9 4.9 0 1 0 .01 0ZM3 19.5c0-4 4-6 9-6s9 2 9 6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z",
  workspace:
    "M8.5 1.5h7a1 1 0 1 1 0 2h-7a1 1 0 1 1 0-2ZM6 5h12a1 1 0 1 1 0 2H6a1 1 0 1 1 0-2Zm-1 3.5h14a3 3 0 0 1 3 3V18a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-6.5a3 3 0 0 1 3-3Z",
  shop: "M5 3h14a2 2 0 0 1 1.9 1.4L23 10a3.1 3.1 0 0 1-5.5 1 3.5 3.5 0 0 1-5.5 0 3.5 3.5 0 0 1-5.5 0A3.1 3.1 0 0 1 1 10l2.1-5.6A2 2 0 0 1 5 3Zm-2 11h2.5v4.5H11V14h6v4.5h1.5V14H21v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z",
};
export function ShoppingIcon({
  name,
  className,
}: {
  className?: string | undefined;
  name: keyof typeof paths | "categories" | "saved";
}) {
  const props = {
    "aria-hidden": true,
    className,
    width: name === "shop" ? 17 : 21,
    height: name === "shop" ? 17 : 21,
    fill: "currentColor",
  } as const;
  if (name === "categories") return <LayoutGrid {...props} strokeWidth={1} />;
  if (name === "saved") return <Heart {...props} strokeWidth={1} />;
  return (
    <svg
      {...props}
      viewBox="0 0 24 24"
      // Phones: the stack is drawn wider and higher than the Account figure, so only the glyph
      // is eased down and in; the button box and desktop stay as they are.
      className={name === "workspace" ? "max-md:translate-y-[0.5px] max-md:scale-90" : className}
    >
      <path fillRule="evenodd" d={paths[name]} />
    </svg>
  );
}

export function ShopGlyph({ className }: { className?: string }) {
  return <ShoppingIcon name="shop" className={className} />;
}
export function ChatGlyph({ className }: { className?: string }) {
  return <ShoppingIcon name="chat" className={className} />;
}
