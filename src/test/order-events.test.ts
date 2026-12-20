import {expect,it} from "vitest";
import {orderBaseline,orderTime} from "@/lib/order-events"
it("keeps Yangon dates around midnight",()=>{expect(orderTime("2026-12-13T16:31Z","en")).toContain("23:01");expect(orderTime("2026-12-13T17:31Z","en")).toMatch(/14 Dec.*00:01/)})
it("baselines each owner and shop, ignores re-entry and repeats",()=>{
const r=(id:string,n:number,shop_id="a")=>({id,shop_id,created_at:new Date(n).toISOString(),recipient_name:"same"})
const poll=orderBaseline(),old=r("1",1),recent=r("2",2),added=[r("3",3),r("4",3)]
expect(poll("me",["a"],[recent] ).size).toBe(0)
expect(poll("me",["a"],[]).size).toBe(0)
expect(poll("me",["a","b"],[old,recent,r("5",9,"b")]).size).toBe(0)
expect([...poll("me",["a"],added)]).toEqual(["3","4"])
for(const fn of [poll,orderBaseline()]) expect(fn("me",["a"],added).size).toBe(0)
expect(poll("other",["a"],added).size).toBe(0)
})