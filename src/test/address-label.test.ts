import { describe, expect, it } from "vitest";
import { addressLabel } from "@/components/site/address-label";

describe("shop address display", () => {
  it("shows Bago once when both address and township say Bago", () => {
    expect(addressLabel("Bago, Bago", "Bago")).toBe("Bago");
    expect(addressLabel("12 Market Street, Bago", "Bago")).toBe("12 Market Street, Bago");
  });

  it("does not repeat Bago after a slash-separated address", () => {
    expect(addressLabel("1 st/Nan Taw Yar/Bago", "Bago")).toBe("1 st/Nan Taw Yar/Bago");
  });
});
