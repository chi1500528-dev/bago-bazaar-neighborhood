import { createFileRoute } from "@tanstack/react-router";
import { AddressBook } from "@/components/site/address-book";
import { RequireAuth } from "@/components/site/shell";

export const Route = createFileRoute("/addresses")({
  // `edit` opens the separate Add / Edit view: "new" or a saved address id.
  validateSearch: (search: Record<string, unknown>): { edit?: string } => {
    const edit = search["edit"];
    return typeof edit === "string" && /^(new|[0-9a-f-]{36})$/i.test(edit) ? { edit } : {};
  },
  head: () => ({
    meta: [
      { title: "Shipping addresses · Bago Market" },
      {
        name: "description",
        content: "Save delivery addresses for faster checkout on Bago Market.",
      },
      { property: "og:title", content: "Shipping addresses · Bago Market" },
      { property: "og:description", content: "Your saved delivery addresses." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Addresses,
});

function Addresses() {
  const { edit } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RequireAuth>
      <AddressBook
        edit={edit}
        // Opening the form is its own step, so Back returns to the list without saving.
        onEdit={(id) => void navigate({ to: ".", search: { edit: id } })}
        onClose={() => void navigate({ to: ".", search: {}, replace: true })}
      />
    </RequireAuth>
  );
}
