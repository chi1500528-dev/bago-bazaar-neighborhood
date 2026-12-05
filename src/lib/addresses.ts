import { supabase } from "@/integrations/supabase/client";

export type Address = {
  id: string;
  label: string | null;
  recipient_name: string;
  phone: string;
  township_id: string | null;
  address: string;
  is_default: boolean;
};

type AddressFields = Omit<Address, "id" | "is_default">;
export type AddressDefaultAction = "keep" | "select" | "clear" | "first";
type AddressRpcResult<T> = { data: T | null; error: { message: string } | null };
type AddressRpcRequest<T> = PromiseLike<AddressRpcResult<T>> & {
  setHeader(name: string, value: string): AddressRpcRequest<T>;
};
// These RPCs are pending database approval and are absent from the generated types.
function addressRpc<T>(name: string, args: Record<string, unknown>, accessToken: string) {
  const rpc = supabase.rpc.bind(supabase) as unknown as (
    name: string,
    args: Record<string, unknown>,
  ) => AddressRpcRequest<T>;
  return rpc(name, args).setHeader("Authorization", `Bearer ${accessToken}`);
}

export function setDefaultAddress(id: string, accessToken: string) {
  return addressRpc<null>("set_default_address", { p_address_id: id }, accessToken);
}

export function saveAddress(
  id: string | null,
  fields: AddressFields,
  defaultAction: AddressDefaultAction,
  accessToken: string,
) {
  return addressRpc<string>(
    "save_customer_address",
    {
      p_address_id: id,
      p_label: fields.label,
      p_recipient_name: fields.recipient_name,
      p_phone: fields.phone,
      p_township_id: fields.township_id,
      p_address: fields.address,
      p_default_action: defaultAction,
    },
    accessToken,
  );
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const addressesTable = () => (supabase.from as any)("addresses");
export const addressesQueryKey = (uid?: string) => ["addresses", uid];
export async function fetchAddresses(): Promise<Address[]> {
  const { data, error } = await addressesTable()
    .select("id,label,recipient_name,phone,township_id,address,is_default")
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) throw error;
  return data ?? [];
}
