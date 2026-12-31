import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { ChatInbox, ChatThread, ChatWithShop } from "@/components/site/chat";
import { translate } from "@/lib/i18n/dict";

type Row = Record<string, string | number | null>;
const api = vi.hoisted(() => ({
  user: "customer",
  navigate: vi.fn(),
  fetch: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
  context: vi.fn(),
  staff: vi.fn(),
  rpcError: vi.fn(),
}));
vi.mock("@/lib/app-state", () => ({
  useApp: () => ({
    session: { user: { id: api.user }, access_token: "fixture-" + api.user },
    t: (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) =>
      translate("en", key, vars),
    lang: "en",
  }),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => api.navigate,
  useRouterState: () => "/shops/shop-a",
  Link: ({ children }: { children: ReactNode }) => <a href="/fixture">{children}</a>,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (name: string, args: { op: string }) =>
      name === "staff_workspace_v1"
        ? api.staff(args)
        : {
            abortSignal: async () => ({
              data: api.context(args) ?? (args.op === "state" ? { items: {}, blocked: false } : {}),
              error: api.rpcError(name) ?? null,
            }),
          },
    from: (table: string) => {
      const filters: [string, string, string | null][] = [];
      const orders: [string, boolean][] = [];
      let orFilter = "";
      let max = Infinity;
      let mode = "read";
      let values: unknown;
      let authorization = "";
      let singleton = false;
      const add = (key: string, op: string, value: string | null) => {
        filters.push([key, op, value]);
        return chain;
      };
      const execute = async () => {
        const result = await (mode === "update"
          ? api.update(table, values, filters, authorization)
          : mode === "insert"
            ? api.insert(table, values, authorization)
            : api.fetch(table, filters, orders, max, orFilter, authorization));
        return singleton && Array.isArray(result.data)
          ? { ...result, data: result.data[0] ?? null }
          : result;
      };
      const chain = {
        select: () => chain,
        update: (patch: unknown) => {
          mode = "update";
          values = patch;
          return chain;
        },
        insert: (row: unknown) => {
          mode = "insert";
          values = row;
          return chain;
        },
        eq: (key: string, value: string) => add(key, "eq", value),
        lt: (key: string, value: string) => add(key, "lt", value),
        gte: (key: string, value: string) => add(key, "gte", value),
        not: (key: string, _op: string, value: null) => add(key, "not", value),
        or: (expression: string) => {
          orFilter = expression;
          return chain;
        },
        order: (key: string, { ascending = true } = {}) => {
          orders.push([key, ascending]);
          return chain;
        },
        limit: (n: number) => {
          max = n;
          return chain;
        },
        setHeader: (_name: string, value: string) => {
          authorization = value;
          return chain;
        },
        abortSignal: () => chain,
        maybeSingle: () => {
          singleton = true;
          return chain;
        },
        single: () => {
          singleton = true;
          return chain;
        },
        then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) =>
          execute().then(resolve, reject),
      };
      return chain;
    },
  },
}));

const timestamp = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 1000).toISOString();
const id = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const messages: Row[] = [];
const conversations: Row[] = [];

function valuesFor(
  table: string,
  filters: [string, string, string | null][],
  orders: [string, boolean][],
  max: number,
  orFilter: string,
) {
  const matches = (row: Row, [key, op, value]: [string, string, string | null]) => {
    if (op === "eq") return row[key] === value;
    if (op === "lt") return String(row[key]) < String(value);
    if (op === "gte") return String(row[key]) >= String(value);
    if (op === "gt") return String(row[key]) > String(value);
    return row[key] !== value;
  };
  const split = (clause: string) => {
    const [key, op, ...parts] = clause.split(".");
    return [key!, op!, parts.join(".")] as [string, string, string];
  };
  const matchCursor = (row: Row) => {
    if (!orFilter) return true;
    const [first, second] = orFilter.split(",and(");
    return (
      matches(row, split(first!)) ||
      second!
        .slice(0, -1)
        .split(",")
        .every((part) => matches(row, split(part)))
    );
  };
  const rows = (table === "messages" ? messages : conversations)
    .filter((row) => filters.every((filter) => matches(row, filter)) && matchCursor(row))
    .sort((a, b) => {
      for (const [key, asc] of orders) {
        const l = String(a[key]),
          r = String(b[key]);
        if (l !== r) return (l < r ? -1 : 1) * (asc ? 1 : -1);
      }
      return 0;
    });
  return { data: rows.slice(0, max), error: null };
}

function show(element: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = (value: ReactNode) => (
    <QueryClientProvider client={client}>{value}</QueryClientProvider>
  );
  const rendered = render(view(element));
  return { ...rendered, replace: (value: ReactNode) => rendered.rerender(view(value)), client };
}

beforeEach(() => {
  api.user = "customer";
  api.fetch.mockImplementation(valuesFor);
  api.update.mockResolvedValue({ error: null, data: null });
  conversations.splice(
    0,
    conversations.length,
    ...Array.from({ length: 101 }, (_, i) => ({
      id: id(i + 1),
      shop_id: "shop-a",
      customer_id: "customer",
      customer_name: `Customer ${i + 1}`,
      last_message: `Conversation ${i + 1}`,
      last_message_at: timestamp(i + 1),
      customer_last_read: timestamp(0),
      shop_last_read: timestamp(0),
    })),
  );
  messages.splice(
    0,
    messages.length,
    ...Array.from({ length: 501 }, (_, i) => ({
      id: id(i + 1),
      conversation_id: id(101),
      created_at: timestamp(i === 476 ? i : i + 1),
      body: `Message ${i + 1}`,
      sender_id: "owner",
      product_id: null,
    })),
  );
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it.each(["staff", "owner"])("shows only the %s sender's own delivery states", async (actor) => {
  api.user = actor;
  messages.splice(0, 498);
  messages[0]!["sender_id"] = actor;
  messages[1]!["sender_id"] = "customer";
  messages[2]!["sender_id"] = actor;
  api.context.mockImplementation(({ op }) =>
    op === "state" ? { items: {}, read_ids: [id(499)] } : undefined,
  );
  const recheck = vi.fn();
  api.staff.mockImplementation(({ op }) => ({
    data: op === "messages" ? [...messages].reverse() : true,
    error: null,
  }));
  const props =
    actor === "staff"
      ? {
          staff: {
            account: actor,
            recheck,
            shop: {
              shop: "shop-a",
              slug: "my-shop",
              name: "Fixture",
              membership: id(200),
              tools: ["chat" as const],
              orders: false,
            },
          },
        }
      : {};
  show(<ChatThread conversationId={id(101)} side="shop" shopId="shop-a" {...props} />);
  expect(await screen.findByRole("img", { name: "Read" })).toBeVisible();
  expect(screen.getByRole("img", { name: "Sent" })).toBeVisible();
  expect(api.context).toHaveBeenCalledWith(expect.objectContaining({ viewer: actor, c: id(101) }));
  expect(recheck).not.toHaveBeenCalled();
  if (actor === "staff") {
    expect(api.update).not.toHaveBeenCalled();
    expect(api.staff).toHaveBeenCalledWith(
      expect.objectContaining({ op: "flag", p_member: id(200) }),
    );
  }
});
it("falls back to existing state only when the receipt endpoint isn't installed", async () => {
  api.rpcError.mockImplementation((name) =>
    name === "chat_receipts_v1" ? { code: "PGRST202" } : null,
  );
  show(<ChatThread conversationId={id(101)} side="customer" shopId="shop-a" />);
  expect(await screen.findByText("Message 501")).toBeVisible();
  expect(api.rpcError).toHaveBeenCalledWith("chat_context_v1");
});
it("never falls back on denied access", async () => {
  api.rpcError.mockReturnValue({ code: "42501" });
  show(<ChatThread conversationId={id(101)} side="customer" shopId="shop-a" />);
  await waitFor(() => expect(api.rpcError).toHaveBeenCalledWith("chat_receipts_v1"));
  expect(api.rpcError).not.toHaveBeenCalledWith("chat_context_v1");
  expect(screen.queryByText("Message 501")).toBeNull();
});

it("keeps receipts separate from mutable inbox markers for every type of outgoing message", async () => {
  messages.splice(0, 496);
  const mine = [498, 499, 500, 501];
  for (const n of mine) messages[n - 497]!["sender_id"] = "customer";
  const items = Object.fromEntries(
    ["image/jpeg", "audio/mp4", "video/mp4"].map((mime, n) => [id(n + 499), { mime }]),
  );
  let read_ids: string[] = [];
  api.context.mockImplementation(({ op }) => (op === "state" ? { items, read_ids } : undefined));
  const { client, container } = show(
    <ChatThread conversationId={id(101)} side="customer" shopId="shop-a" />,
  );
  await waitFor(() => expect(screen.getAllByRole("img", { name: "Sent" })).toHaveLength(4));
  expect(screen.queryByRole("img", { name: "Read" })).toBeNull();
  read_ids = [...mine, 497].map(id);
  await act(async () => {
    await client.invalidateQueries({ queryKey: ["chat-controls"] });
  });
  await waitFor(() => expect(screen.getAllByRole("img", { name: "Read" })).toHaveLength(4));
  expect(
    container.querySelector('[data-chat-message="' + id(497) + '"] [aria-label="Read"]'),
  ).toBeNull();
});

it("shows pending before the server confirms the exact message", async () => {
  let confirm!: (r: unknown) => void;
  api.insert.mockImplementationOnce(
    (_table: string, row: Row) =>
      new Promise((resolve) => {
        confirm = () => resolve({ data: { ...row, created_at: timestamp(502) }, error: null });
      }),
  );
  show(<ChatThread conversationId={id(101)} side="customer" shopId="shop-a" />);
  await screen.findByText("Message 501");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Pending fixture" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText("Sending…")).toBeVisible();
  expect(screen.queryByRole("img", { name: "Sent" })).toBeNull();
  await waitFor(() => expect(confirm).toBeDefined());
  await act(async () => confirm(null));
  expect(await screen.findByRole("img", { name: "Sent" })).toBeVisible();
});

it("opens an over-500-message thread at its newest page", async () => {
  show(<ChatThread conversationId={id(101)} side="customer" shopId="shop-a" />);
  expect(await screen.findByText("Message 501")).toBeVisible();
  expect(screen.queryByText("Message 1")).toBeNull();
});

it("provides a route to conversations beyond the old inbox cap", async () => {
  const { container } = show(<ChatInbox side="customer" />);
  expect(await screen.findByText("Conversation 101")).toBeVisible();
  for (let page = 0; page < 4; page++) {
    const more = container.querySelector("ul > li:last-child > button")!;
    expect(more).toHaveTextContent("Load more conversations");
    fireEvent.click(more);
    await waitFor(() =>
      expect(screen.getByText(`Conversation ${76 - page * 25}`)).toBeInTheDocument(),
    );
  }
  expect(screen.getByText("Conversation 1")).toBeInTheDocument();
});

it("loads older rows at a timestamp tie, keeps chronological order, and reads only through the newest message", async () => {
  const { container } = show(
    <ChatThread conversationId={id(101)} side="customer" shopId="shop-a" />,
  );
  expect(await screen.findByText("Message 477")).toBeInTheDocument();
  expect(screen.queryByText("Message 476")).toBeNull();
  await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "Load older messages" }));
  expect(await screen.findByText("Message 476")).toBeInTheDocument();
  const nodes = [...container.querySelectorAll("[data-chat-message]")];
  const earlier = nodes.findIndex((node) => node.getAttribute("data-chat-message") === id(476));
  expect(nodes[earlier + 1]).toHaveAttribute("data-chat-message", id(477));
  expect(new Set(nodes.map((node) => node.getAttribute("data-chat-message"))).size).toBe(
    nodes.length,
  );
  expect(api.update).toHaveBeenCalledExactlyOnceWith(
    "conversations",
    { customer_last_read: timestamp(501) },
    [
      ["id", "eq", id(101)],
      ["shop_id", "eq", "shop-a"],
      ["customer_last_read", "lt", timestamp(501)],
      ["customer_id", "eq", "customer"],
    ],
    "Bearer fixture-customer",
  );
});

it("keeps the visible window and fills a burst of incoming messages without holes or duplicates", async () => {
  const { client, container } = show(
    <ChatThread conversationId={id(101)} side="customer" shopId="shop-a" />,
  );
  expect(await screen.findByText("Message 501")).toBeInTheDocument();
  for (let n = 502; n <= 576; n++)
    messages.push({
      id: id(n),
      conversation_id: id(101),
      created_at: timestamp(n),
      body: `Message ${n}`,
      sender_id: "owner",
      product_id: null,
    });
  const scroller = container.querySelector("[data-chat-message]")!.parentElement!;
  Object.defineProperties(scroller, {
    scrollHeight: { value: 1200 },
    clientHeight: { value: 300 },
  });
  scroller.scrollTop = 100;
  fireEvent.scroll(scroller);
  await act(async () => {
    await client.invalidateQueries({ queryKey: ["chat-thread", "customer"] });
  });
  expect(await screen.findByText("Message 576")).toBeInTheDocument();
  expect(screen.getAllByText("Message 502")).toHaveLength(1);
  expect(container.querySelectorAll("[data-chat-message]")).toHaveLength(100);
  expect(api.update).not.toHaveBeenCalledWith(
    "conversations",
    { customer_last_read: timestamp(576) },
    expect.anything(),
    expect.anything(),
  );
  scroller.scrollTop = 900;
  fireEvent.scroll(scroller);
  await waitFor(() =>
    expect(api.update).toHaveBeenLastCalledWith(
      "conversations",
      { customer_last_read: timestamp(576) },
      expect.anything(),
      "Bearer fixture-customer",
    ),
  );
});

it("retains an uncertain send across reload, isolates the draft by account and retries the same ID", async () => {
  const element = () => <ChatThread conversationId={id(101)} side="customer" shopId="shop-a" />;
  api.insert.mockResolvedValueOnce({ data: null, error: { message: "Disconnected" } });
  api.insert.mockImplementationOnce((_table: string, row: Row) => {
    const saved = { ...row, created_at: timestamp(502) };
    messages.push(saved);
    return { data: [saved], error: null };
  });
  const initial = show(element());
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "A saved draft" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByRole("button", { name: "Check and retry send" })).toBeVisible();
  const first = api.insert.mock.calls[0]?.[1];
  initial.unmount();
  api.user = "another-account";
  const other = show(element());
  expect(screen.getByRole("textbox")).toHaveValue("");
  expect(screen.queryByRole("button", { name: "Check and retry send" })).toBeNull();
  other.unmount();
  api.user = "customer";
  show(element());
  expect(screen.getByRole("textbox")).toHaveValue("A saved draft");
  fireEvent.click(screen.getByRole("button", { name: "Check and retry send" }));
  expect(await screen.findByText("Message sent")).toBeVisible();
  expect(await screen.findByText("A saved draft")).toBeInTheDocument();
  expect(api.insert).toHaveBeenCalledTimes(2);
  expect(api.insert.mock.calls[1]?.[1]).toEqual(first);
});

it("recognizes a message recorded before the response was lost without sending it again", async () => {
  api.insert.mockImplementationOnce((_table: string, row: Row) => {
    messages.push({ ...row, created_at: timestamp(502) });
    return { data: null, error: { message: "Disconnected" } };
  });
  show(<ChatThread conversationId={id(101)} side="customer" shopId="shop-a" />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Already recorded" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText("Message sent")).toBeVisible();
  expect(api.insert).toHaveBeenCalledTimes(1);
  expect(screen.getAllByText("Already recorded")).toHaveLength(1);
});

it("keeps the draft editable after an explicit server rejection", async () => {
  api.insert.mockResolvedValueOnce({
    data: null,
    error: { code: "P0001", message: "invalid message" },
  });
  show(<ChatThread conversationId={id(101)} side="customer" shopId="shop-a" />);
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "Unsaved message" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText("Message could not be sent. Edit it or try again.")).toBeVisible();
  expect(input).toHaveValue("Unsaved message");
  expect(input).not.toHaveAttribute("readonly");
  expect(sessionStorage.length).toBe(0);
});

it("resets a merchant's selected thread on shop switch and exposes retry and empty states", async () => {
  api.user = "merchant";
  const { replace } = show(<ChatInbox side="shop" shopId="shop-a" />);
  fireEvent.click((await screen.findByText("Conversation 101")).closest("button")!);
  expect(await screen.findByText("Message 501")).toBeInTheDocument();
  const filter = [
    ["id", "eq", id(101)],
    ["shop_id", "eq", "shop-a"],
    ["shop_last_read", "lt", timestamp(501)],
  ];
  await waitFor(() =>
    expect(api.update).toHaveBeenCalledWith(
      "conversations",
      { shop_last_read: timestamp(501) },
      filter,
      "Bearer fixture-merchant",
    ),
  );
  api.fetch.mockResolvedValueOnce({ data: null, error: { message: "Network interrupted" } });
  replace(<ChatInbox side="shop" shopId="shop-b" />);
  expect(screen.queryByText("Message 501")).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No conversations yet.")).toBeVisible();
});

it("shows a thread request error separately from an empty conversation", async () => {
  api.fetch.mockResolvedValueOnce({ data: null, error: { message: "Network interrupted" } });
  show(<ChatThread conversationId={id(110)} side="customer" shopId="shop-a" />);
  expect(screen.queryByText("Ask the shop anything about their products.")).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Ask the shop anything about their products.")).toBeVisible();
  expect(api.update).not.toHaveBeenCalled();
});

it.each(["shop", "product", "order"])(
  "opens the existing customer conversation from %s",
  async (source) => {
    api.navigate.mockClear();
    api.insert.mockClear();
    const context =
      source === "order"
        ? { orderNumber: 42 }
        : source === "product"
          ? { product: { id: id(32), name: "Tea" } }
          : {};
    show(<ChatWithShop shopId="shop-a" shopName="A" {...context} />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(api.navigate).toHaveBeenCalledTimes(1));
    const dest = api.navigate.mock.calls[0]![0];
    expect(dest.to).toBe("/messages");
    expect(dest.state.entry.row.id).toBe(id(1));
    expect(dest.state.entry.product?.id).toBe(source === "product" ? id(32) : undefined);
    if (source === "order") expect(dest.state.entry.draft).toContain("42");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.insert).not.toHaveBeenCalled();
  },
);

it("keeps a shared pin separate from inbox ordering and hides inaccessible quotes", async () => {
  const original = { id: id(499), text: "Message 499", mime: null };
  api.context.mockImplementation(({ op }) =>
    op === "state"
      ? { items: {}, pin: original, quotes: { [id(501)]: null, [id(500)]: original } }
      : true,
  );
  const view = show(<ChatThread conversationId={id(101)} side="customer" shopId="shop-a" />);
  expect(await screen.findByText("Original message unavailable")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Pinned Message 499/ }));
  await waitFor(() =>
    expect(document.activeElement).toBe(
      view.container.querySelector('[data-chat-message="' + id(499) + '"]'),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Unpin message" }));
  await waitFor(() =>
    expect(api.context).toHaveBeenCalledWith(
      expect.objectContaining({ op: "unpin", m: id(499), c: id(101) }),
    ),
  );
  expect(api.update).not.toHaveBeenCalledWith("conversation_states", expect.anything());
});
it("cancels the quote or sends one scoped reply without duplicating the text path", async () => {
  api.context.mockImplementation(({ op, txt, m }) =>
    op === "reply"
      ? {
          id: m,
          sender_id: "customer",
          body: txt,
          created_at: new Date().toISOString(),
          product_id: null,
        }
      : undefined,
  );
  show(<ChatThread conversationId={id(101)} side="customer" shopId="shop-a" />);
  await screen.findByText("Message 501");
  const start = async () => {
    const button = screen.getAllByRole("button", { name: "Message actions" }).at(-1)!;
    fireEvent.keyDown(button, { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "Pin message" })).toBeVisible();
    expect(screen.queryByText("Forward")).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: "Reply" }));
    expect(await screen.findByText("Replying to")).toBeVisible();
  };
  await start();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByText("Replying to")).toBeNull();
  await start();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Sample reply" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() =>
    expect(api.context).toHaveBeenCalledWith(
      expect.objectContaining({ op: "reply", c: id(101), target: id(501), txt: "Sample reply" }),
    ),
  );
  expect(api.insert).not.toHaveBeenCalled();
  expect(await screen.findByText("Sample reply")).toBeVisible();
});
