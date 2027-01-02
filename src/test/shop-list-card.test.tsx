import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { ShopListCard } from "@/components/site/shop-list-card";
import { translate } from "@/lib/i18n/dict";
import type { Shop } from "@/lib/queries";
vi.mock("@/lib/app-state", () => ({ useApp: () => ({ lang: "en", t: (k: Parameters<typeof translate>[1], a?: Parameters<typeof translate>[2]) => translate("en", k, a), pick: (_m: string,e:string) => e }) }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, params, children, ...props }: { to: string; params: Record<string,string>; children: ReactNode; "aria-label"?: string; className?: string }) => <a {...props} href={to.replace("$slug", params["slug"] ?? "").replace("$id", params["id"] ?? "")}>{children}</a> }));
vi.mock("@/components/site/cards", () => ({ useTownshipName: () => () => "Bago" }));
vi.mock("@/components/site/bits", () => ({ MediaImg: ({ alt }: {alt:string}) => <span aria-label={alt} />, ErrorBox: () => <span>Error</span> }));
vi.mock("@/lib/queries", () => ({ categoriesQuery: { queryKey: ["categories"], queryFn: async () => [] } }));
vi.mock("@/lib/shop-directory", () => ({ shopPreviewQuery: (id:string) => ({queryKey:["shop-preview",id],queryFn:async () => ({products:[],count:0})}) }));
afterEach(cleanup);
const shop = { id:"shop-a", slug:"shop-a", name:"Shop A", logo_url:null, township_id:"bago",category_id:null,offers_delivery:true,offers_pickup:true } as Shop;
function show(count=5) {
 const qc=new QueryClient();qc.setQueryData(["shop-preview","shop-a"], {count,products:[1,2,3].slice(0, count).map(n => ({id:`p${n}`,shop_id:"shop-a",name:`Product ${n}`,images:[],price:1000*n,sale_price:null,stock:1}))});
 render(<QueryClientProvider client={qc}><ShopListCard shop={shop} /></QueryClientProvider>);
}
it.each([[0, "0 products"], [1, "1 product"], [5, "5 products"]] as const)(
  "shows the correct English label for %i products",
  (count, label) => {
    show(count);
    expect(screen.getByText(new RegExp(label + "$"))).toHaveTextContent(label);
  },
);
it("one product has one real preview and no overflow link", () => {
  show(1);
  expect(screen.getAllByRole("link", { name: /^Product / })).toHaveLength(1);
  expect(screen.queryByRole("link", { name: /more/i })).toBeNull();
});
it.each(["feed.products_n", "inv.count"] as const)("formats %s consistently", (key) => {
  expect(translate("en", key, { n: 1 })).toBe("1 product");
  expect(translate("en", key, { n: 2 })).toBe("2 products");
});
it("listing cards omit Follow, Chat and shop-category shortcuts", () => {show();expect(screen.queryByRole("button", {name:/follow|chat/i})).toBeNull();expect(screen.queryByRole("group",{name:"Shop categories"})).toBeNull();});
it("all three mini previews open their own product", () => {show();for(let n=1;n<=3;n++)expect(screen.getByRole("link",{name:`Product ${n}`})).toHaveAttribute("href",`/p/p${n}`);});
it("Visit shop and the genuine remaining-product count point at this shop", () => {show();expect(screen.getByRole("link",{name:"Visit shop"})).toHaveAttribute("href","/shops/shop-a");expect(screen.getByRole("link",{name:"+2 more"})).toHaveAttribute("href","/shops/shop-a");});
it("there is no more-products count when only three products exist", () => {show(3);expect(screen.queryByRole("link",{name:/more/i})).toBeNull();});
