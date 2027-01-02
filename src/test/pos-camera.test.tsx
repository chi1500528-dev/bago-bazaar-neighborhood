import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";

const fixture = vi.hoisted(() => ({
  checkout: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  inView: null as string | null,
}));

vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    session: { user: { id: "cashier-a" } },
    lang: "en",
    t: (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) =>
      translate("en", key, vars),
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: fixture.from,
    rpc: fixture.rpc,
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: "cashier-a" }, access_token: "token" } },
      }),
    },
  },
}));
vi.mock("@/lib/pos", () => ({
  pos: { day: async () => ({ data: null, error: null }), checkout: fixture.checkout },
  notInstalled: () => false,
}));
vi.mock("@/components/site/bits", () => ({ MediaImg: () => null, EmptyState: () => null }));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  useBlocker: () => ({ status: "idle" }),
}));
vi.mock("@/lib/barcode-decode", async (original) => ({
  ...(await original<typeof import("@/lib/barcode-decode")>()),
  createFrameReader: async () => async () => fixture.inView,
}));

import { PosSell } from "@/components/site/pos";

const en = (key: Parameters<typeof translate>[1]) => translate("en", key);
// Hidden online (is_active false) is not part of the POS lookup, so such a product still sells at the counter.
const product = {
  id: "test-product",
  name: "Test item",
  sku: "PRODUCT",
  barcode: "00123",
  price: 7500,
  sale_price: null,
  stock: 4,
  images: [],
};
const lookups: { shop: string; barcode?: string; sku?: string }[] = [];

beforeEach(() => {
  fixture.rpc.mockReset().mockResolvedValue({data:null,error:null});
  fixture.inView = null;
  lookups.length = 0;
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => {} }] }) },
  });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  // Exact barcode lookup: .eq(shop).eq(barcode).order().limit(); SKU fallback: .eq(shop).ilike(sku).order().limit()
  fixture.from.mockImplementation(() => ({
    select: () => ({
      eq: (_column: string, shop: string) => ({
        eq: (_c: string, barcode: string) => ({
          data: _c==="id" ? [{...product,has_choices:true}]:[],error:null,
          order: () => ({
            limit: async () => {
              lookups.push({ shop, barcode });
              return { data: barcode === product.barcode ? [product] : [], error: null };
            },
          }),
        }),
        ilike: (_c: string, sku: string) => ({
          order: () => ({
            limit: async () => {
              lookups.push({ shop, sku });
              return { data: [], error: null };
            },
          }),
        }),
      }),
    }),
  }));
});

const clients: QueryClient[] = [];
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  window.localStorage.clear();
  vi.restoreAllMocks();
  fixture.from.mockReset();
  fixture.checkout.mockReset();
});

function mount(shopId = "shop-a") {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  clients.push(client);
  client.setQueryData(["pos-products", shopId], []);
  client.setQueryData(["pos-day", shopId], { data: null, error: null });
  return render(
    <QueryClientProvider client={client}>
      <PosSell shopId={shopId} />
    </QueryClientProvider>,
  );
}

describe("POS camera scanning", () => {
  it("adds one unit per intentional scan while the label stays in view: 0 → 1 → 2", async () => {
    fixture.inView = product.barcode;
    mount();
    expect(screen.queryByText(/\d+ items/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: en("scan.button") }));

    expect(await screen.findByText(translate("en", "scan.added", { name: product.name }))).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 600)); // label held in front of the camera
    expect(lookups).toEqual([{ shop: "shop-a", barcode: "00123" }]);

    fireEvent.click(screen.getByRole("button", { name: en("scan.next") }));
    await waitFor(() => expect(lookups).toHaveLength(2));
    await screen.findByText(translate("en", "scan.added", { name: product.name }));
    await new Promise((r) => setTimeout(r, 400));
    expect(lookups).toHaveLength(2);

    fireEvent.click(screen.getAllByRole("button", { name: en("scan.close") })[0]!);
    await waitFor(() => expect(screen.getAllByText(/2 items/).length).toBeGreaterThan(0));
    expect(fixture.checkout).not.toHaveBeenCalled();
  });

  it("resolves a variant barcode within the current shop before adding the configured line",async()=>{
    fixture.inView="VSCAN"
    fixture.rpc.mockResolvedValueOnce({data:{product:product.id,variant:"blue"},error:null})
      .mockResolvedValueOnce({data:{revision:1,version:1,groups:[],addons:[],variants:[{id:"blue",attrs:{Color:"Blue"},stock:2,price:9500}]},error:null})
    mount()
    fireEvent.click(screen.getByRole("button",{name:en("scan.button")}))
    expect(await screen.findByRole("button",{name:/Blue/})).toHaveAttribute("aria-pressed","true")
    expect(fixture.rpc).toHaveBeenCalledWith("product_choices_v1",{op:"scan",pid:"shop-a",args:{code:"VSCAN"}})
    fireEvent.click(screen.getByRole("button",{name:/Add to sale/}))
    await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull())
    expect(fixture.checkout).not.toHaveBeenCalled()
  })

  it("adds nothing for an unknown barcode and keeps typed search text", async () => {
    fixture.inView = "99999";
    mount();
    const search = screen.getByPlaceholderText(en("pos.search"));
    fireEvent.change(search, { target: { value: "soap" } });
    fireEvent.click(screen.getByRole("button", { name: en("scan.button") }));

    expect(await screen.findByText(en("pos.not_found"))).toBeInTheDocument();
    expect(lookups).toEqual([
      { shop: "shop-a", barcode: "99999" },
      { shop: "shop-a", sku: "99999" },
    ]);
    fireEvent.click(screen.getAllByRole("button", { name: en("scan.close") })[0]!);
    expect(search).toHaveValue("soap");
    expect(screen.queryByText(/\d+ items/)).toBeNull();
    expect(fixture.checkout).not.toHaveBeenCalled();
  });
});
