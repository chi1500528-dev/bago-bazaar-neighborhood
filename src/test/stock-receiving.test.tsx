import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n/dict";

const mock = vi.hoisted(() => ({
  account: "merchant-a",
  receive: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    t: (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) =>
      translate("en", key, vars),
    lang: "en",
    session: { user: { id: mock.account }, access_token: `${mock.account}-token` },
  }),
}));
vi.mock("@/lib/stock", () => ({
  stock: { receive: mock.receive, cost: async () => ({ data: null, error: null }) },
  newStockKey: () => crypto.randomUUID(),
}));
vi.mock("sonner", () => ({ toast: { error: mock.toastError, success: mock.toastSuccess } }));

import { StockActions } from "@/components/site/stock-actions";

const confirmed = { data: "4abf1dcd-1d50-4d75-bd5d-42b6b515c3fe", error: null };
const product = { id: "product-a", name: "Rice", stock: 10 };

function openReceipt(shopId = "shop-a", item = product) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const refresh = vi.spyOn(client, "invalidateQueries");
  const page = render(
    <QueryClientProvider client={client}>
      <StockActions product={item} shopId={shopId} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Receive stock" }));
  return { ...page, refresh };
}

function fill(values: string[]) {
  const fields = screen.getAllByRole("textbox");
  values.forEach((value, index) => fireEvent.change(fields[index]!, { target: { value } }));
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: /save received stock|try again/i }));
}

beforeEach(() => {
  mock.account = "merchant-a";
  mock.receive.mockReset();
  mock.toastError.mockClear();
  mock.toastSuccess.mockClear();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("replays all receipt fields after a lost success response and a reload without receiving twice", async () => {
  const accepted = new Set<string>();
  let received = 0;
  mock.receive.mockImplementation(async (_id, qty, _cost, _supplier, _reference, key: string) => {
    if (accepted.has(key)) return confirmed;
    accepted.add(key);
    received += qty;
    throw new TypeError("The stock receipt was saved but the response was lost");
  });
  const beforeReload = openReceipt();
  fill(["3", "2500", " Supplier A ", " Invoice 42 "]);
  submit();
  await waitFor(() => expect(mock.receive).toHaveBeenCalledTimes(1));
  const first = mock.receive.mock.calls[0];
  expect(first).toEqual([
    "product-a",
    3,
    2500,
    "Supplier A",
    "Invoice 42",
    expect.any(String),
    "merchant-a-token",
  ]);
  expect(localStorage.getItem(localStorage.key(0)!) ?? "").not.toContain("merchant-a-token");
  beforeReload.unmount();

  const afterReload = openReceipt("shop-a", { ...product, stock: 13 });
  expect(screen.getByRole("textbox", { name: "Quantity received" })).toBeDisabled();
  expect(screen.getByRole("textbox", { name: "Invoice / reference" })).toHaveValue("Invoice 42");
  expect(screen.getByRole("status")).toHaveTextContent("confirmation is pending");
  submit();
  await waitFor(() => expect(mock.toastSuccess).toHaveBeenCalledWith("Received stock saved"));

  expect(mock.receive.mock.calls).toEqual([first, first]);
  expect(received).toBe(3);
  expect(afterReload.refresh).toHaveBeenCalled();
  expect(localStorage.length).toBe(0);
});

it("preserves a receipt through ambiguous and pre-lookup responses", async () => {
  mock.receive
    .mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "FORBIDDEN" } })
    .mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "INVALID_COST" } })
    .mockResolvedValueOnce(confirmed);
  const beforeReload = openReceipt();
  fill(["3"]);
  submit();
  await screen.findByRole("button", { name: "Try again" });
  const first = mock.receive.mock.calls[0];
  expect(mock.toastSuccess).not.toHaveBeenCalled();
  beforeReload.unmount();

  openReceipt();
  submit();
  await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled());
  submit();
  await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled());
  submit();
  await waitFor(() => expect(mock.toastSuccess).toHaveBeenCalledTimes(1));
  expect(mock.receive.mock.calls).toEqual([first, first, first, first]);
});

it("unlocks correction and creates a new key after a definitive post-lookup cost rejection", async () => {
  mock.receive
    .mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "INVALID_COST" } })
    .mockResolvedValueOnce(confirmed);
  openReceipt();
  fill(["3", "2500"]);
  submit();
  await waitFor(() => expect(mock.toastError).toHaveBeenCalledWith("Cost is not valid"));
  expect(screen.getByRole("textbox", { name: "Unit cost (MMK)" })).toBeEnabled();
  fill(["3", "2000"]);
  submit();
  await waitFor(() => expect(mock.toastSuccess).toHaveBeenCalledTimes(1));
  expect(mock.receive.mock.calls[1]?.[2]).toBe(2000);
  expect(mock.receive.mock.calls[1]?.[5]).not.toBe(mock.receive.mock.calls[0]?.[5]);
});

it("isolates pending receipts by account, shop and product", async () => {
  mock.receive.mockResolvedValue({ data: null, error: null });
  const original = openReceipt();
  fill(["6", "0", "Supplier", "original"]);
  submit();
  await screen.findByRole("button", { name: "Try again" });
  original.unmount();

  mock.account = "merchant-b";
  const otherAccount = openReceipt();
  expect(screen.getByRole("textbox", { name: "Invoice / reference" })).toHaveValue("");
  otherAccount.unmount();
  mock.account = "merchant-a";
  const otherShop = openReceipt("shop-b");
  expect(screen.getByRole("textbox", { name: "Invoice / reference" })).toHaveValue("");
  otherShop.unmount();
  const otherProduct = openReceipt("shop-a", { ...product, id: "product-b" });
  expect(screen.getByRole("textbox", { name: "Invoice / reference" })).toHaveValue("");
  otherProduct.unmount();

  openReceipt();
  expect(screen.getByRole("textbox", { name: "Invoice / reference" })).toHaveValue("original");
  expect(mock.receive.mock.calls[0]?.[2]).toBe(0);
});

it("does not send the receipt when the retry record could not be written", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Storage is full", "QuotaExceededError");
  });
  openReceipt();
  fill(["3"]);
  submit();
  await waitFor(() => expect(mock.toastError).toHaveBeenCalled());
  expect(mock.receive).not.toHaveBeenCalled();
  expect(screen.getByRole("textbox", { name: "Quantity received" })).toHaveValue("3");
});

it("keeps the confirmed receipt recoverable if local cleanup fails", async () => {
  const remove = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
    throw new DOMException("Storage is unavailable", "SecurityError");
  });
  mock.receive.mockResolvedValue(confirmed);
  const first = openReceipt();
  fill(["3"]);
  submit();
  await waitFor(() => expect(mock.toastSuccess).toHaveBeenCalledTimes(1));
  expect(screen.getByRole("status")).toHaveTextContent("recovery is unavailable");
  expect(localStorage.length).toBe(1);
  first.unmount();

  remove.mockRestore();
  openReceipt();
  submit();
  await waitFor(() => expect(localStorage.length).toBe(0));
  expect(mock.receive.mock.calls[1]).toEqual(mock.receive.mock.calls[0]);
});
