import { expect, it } from "vitest";
import { validPriceRange } from "@/lib/domain/catalog-price";
import { customerChipStatuses, customerStatus, customerProgress } from "@/lib/domain/rules";
import { fullDate, shortTime, bagoDay, relativeDay } from "@/lib/domain/dates";
import { feedSearch } from "@/lib/domain/mobile-home";
it("accepts empty and valid price bounds but refuses an inverted range", () => {
  expect(validPriceRange("", "")).toBe(true);
  expect(validPriceRange("1000", "5000")).toBe(true);
  expect(validPriceRange("5000", "1000")).toBe(false);
});
it("maps customer chips to current statuses and preserves legacy compatibility", () => {
  expect(customerChipStatuses("active", "pending")).toEqual(["pending"]);
  expect(customerChipStatuses("active", "progress")).toEqual(["confirmed", "preparing", "ready", "out_for_delivery"]);
  expect(customerChipStatuses("history", "completed")).toEqual(["completed"]);
  expect(customerChipStatuses("history", "cancelled")).toEqual(["cancelled"]);
  expect(customerStatus("preparing")).toBe("confirmed");
  expect(customerProgress("preparing")).toBe(customerProgress("confirmed"));
});
it("formats full Myanmar months and Bago dates without changing timestamps", () => {
  expect(fullDate("2026-12-16T00:00:00Z", "my")).toBe("၂၀၂၆ ဒီဇင်ဘာ ၁၆");
  expect(fullDate("2026-12-16T00:00:00Z", "en")).toBe("16 December 2026");
  expect(bagoDay("2026-12-15T18:00:00Z")).toBe("2026-12-16");
  expect(shortTime("2026-12-16T00:00:00Z", "en")).toBe("06:30");
  expect(relativeDay("2026-12-15T18:00:00Z", Date.parse("2026-12-16T00:00:00Z"))).toBe("today");
  expect(relativeDay("2026-12-15T00:00:00Z", Date.parse("2026-12-16T00:00:00Z"))).toBe("yesterday");
});
it("preserves the Shops directory's own search and category in the URL", () => {
  const cat = "11111111-1111-1111-1111-111111111111";
  expect(feedSearch({ tab: "shops", q: " kettle ", cat })).toEqual({ tab: "shops", q: "kettle", cat });
});
