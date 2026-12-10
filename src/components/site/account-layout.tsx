import type { ReactNode } from "react";

/** Shared spacing for signed-in customer pages; Account itself holds the navigation links. */
export function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-w-0 py-6">
      <main className="min-w-0">{children}</main>
    </div>
  );
}
