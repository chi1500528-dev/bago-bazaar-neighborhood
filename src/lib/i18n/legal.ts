// Bilingual Terms and Privacy copy. DRAFTS awaiting owner approval: each page shows
// a draft notice, and "pending" paragraphs mark business decisions not yet made.
// Describe only what the app does today; never promise unimplemented behaviour.

export type LegalSection = {
  id?: string;
  heading: string;
  body: string[];
  /** Owner decision still open; shown with a marker. */
  pending?: string;
  /** Show the support email link under this section. */
  email?: boolean;
};
export type LegalCopy = { title: string; sections: LegalSection[] };

export const terms: Record<"my" | "en", LegalCopy> = {
  en: {
    title: "Terms of use",
    sections: [
      {
        heading: "1. About Bago Market",
        body: [
          "Bago Market is an online marketplace that connects shoppers with local shops in Bago City. Shops are reviewed and approved before they appear on Bago Market.",
        ],
      },
      {
        heading: "2. Who sells the goods",
        body: [
          "Every product is sold by the shop that lists it, not by Bago Market. The shop sets its own prices, stock and product information, and is responsible for the goods and for delivering them or handing them over at pickup.",
        ],
      },
      {
        heading: "3. Your account",
        body: [
          "You need an account to place an order, chat with a shop or save items and addresses. Keep your sign-in details private and give a correct name and phone number so the shop can reach you about your order.",
        ],
      },
      {
        heading: "4. Ordering",
        body: [
          "A cart holds items from one shop at a time. Prices and stock are checked again when you place the order. After you order, the shop reviews and confirms it.",
        ],
      },
      {
        heading: "5. Delivery and pickup",
        body: [
          "Each shop decides whether it delivers, offers pickup at the shop, or both. Delivery areas vary by shop, so confirm your delivery destination with the shop. Delivery is arranged by the shop itself.",
        ],
      },
      {
        heading: "6. Payment",
        body: [
          "At present you pay the shop on delivery or at pickup. Bago Market does not take online payments and does not hold your money.",
        ],
      },
      {
        heading: "7. Cancelling an order",
        body: [
          "While an order is still waiting for the shop to confirm it, you can cancel it yourself from the order page. After the shop has confirmed, ask the shop. A cancellation after confirmation is not always possible.",
        ],
      },
      {
        heading: "8. Wrong, damaged or missing items",
        body: [
          "Contact the shop first, using shop chat or the shop phone number on your order. If the problem is not resolved, email Bago Market Support and include your order number.",
        ],
        pending:
          "Not yet decided: a return or refund period, which items are eligible, and who pays refund costs. No automatic refund is promised.",
        email: true,
      },
      {
        heading: "9. Shops on Bago Market",
        body: [
          "Shops must give accurate product, price and stock information and honour the orders they confirm. Bago Market may hide products or suspend a shop that breaks these terms.",
        ],
      },
      {
        heading: "10. Fair use",
        body: [
          "Do not place fake orders, misuse shop chat, or try to access other people's accounts or data.",
        ],
      },
      {
        heading: "11. Changes and contact",
        body: [
          "These terms may be updated as Bago Market grows; the current version is always on this page. Questions about these terms can be sent to Bago Market Support.",
        ],
        email: true,
      },
    ],
  },
  my: {
    title: "စည်းမျဉ်းများ",
    sections: [
      {
        heading: "၁။ ပဲခူးဈေးအကြောင်း",
        body: [
          "ပဲခူးဈေးသည် ပဲခူးမြို့ရှိ ဒေသခံဆိုင်များနှင့် ဝယ်သူများကို ချိတ်ဆက်ပေးသော အွန်လိုင်းဈေးကွက်ဖြစ်ပါသည်။ ဆိုင်များကို စစ်ဆေးအတည်ပြုပြီးမှ ပဲခူးဈေးတွင် ပြသပါသည်။",
        ],
      },
      {
        heading: "၂။ ပစ္စည်းရောင်းချသူ",
        body: [
          "ပစ္စည်းတိုင်းကို ၎င်းကို တင်ထားသောဆိုင်က ရောင်းချခြင်းဖြစ်ပြီး ပဲခူးဈေးက ရောင်းချခြင်း မဟုတ်ပါ။ ဈေးနှုန်း၊ လက်ကျန်နှင့် ပစ္စည်းအချက်အလက်များကို ဆိုင်က သတ်မှတ်ပြီး ပစ္စည်းနှင့် ပို့ဆောင်ခြင်း သို့မဟုတ် ဆိုင်တွင် လက်ခံစေခြင်းအတွက် ဆိုင်က တာဝန်ယူပါသည်။",
        ],
      },
      {
        heading: "၃။ သင့်အကောင့်",
        body: [
          "အော်ဒါတင်ရန်၊ ဆိုင်နှင့် စကားပြောရန်၊ ပစ္စည်းနှင့် လိပ်စာများ သိမ်းဆည်းရန် အကောင့်လိုအပ်ပါသည်။ အကောင့်ဝင်ရန် အချက်အလက်များကို လျှို့ဝှက်ထားပါ။ ဆိုင်က သင့်အော်ဒါအတွက် ဆက်သွယ်နိုင်ရန် အမည်နှင့် ဖုန်းနံပါတ် အမှန်ကို ဖြည့်ပါ။",
        ],
      },
      {
        heading: "၄။ အော်ဒါတင်ခြင်း",
        body: [
          "ခြင်းတစ်ခုတွင် ဆိုင်တစ်ဆိုင်တည်းမှ ပစ္စည်းများသာ ထည့်နိုင်ပါသည်။ အော်ဒါတင်ချိန်တွင် ဈေးနှုန်းနှင့် လက်ကျန်ကို ထပ်မံစစ်ဆေးပါသည်။ အော်ဒါတင်ပြီးနောက် ဆိုင်က စစ်ဆေးပြီး အတည်ပြုပါမည်။",
        ],
      },
      {
        heading: "၅။ ပို့ဆောင်ခြင်းနှင့် ဆိုင်တွင်လာယူခြင်း",
        body: [
          "ပို့ဆောင်ပေးမည်၊ ဆိုင်တွင် လာယူနိုင်မည် သို့မဟုတ် နှစ်မျိုးလုံးကို ဆိုင်တစ်ဆိုင်ချင်းစီက ဆုံးဖြတ်ပါသည်။ ပို့ဆောင်နိုင်သော နေရာများသည် ဆိုင်အလိုက် ကွာခြားသဖြင့် ပို့ဆောင်မည့်နေရာကို ဆိုင်နှင့် အတည်ပြုပါ။ ပို့ဆောင်မှုကို ဆိုင်ကိုယ်တိုင် စီစဉ်ပါသည်။",
        ],
      },
      {
        heading: "၆။ ငွေပေးချေမှု",
        body: [
          "လက်ရှိတွင် ပစ္စည်းလက်ခံချိန် သို့မဟုတ် ဆိုင်တွင်လာယူချိန်၌ ဆိုင်ကို တိုက်ရိုက်ပေးချေရပါသည်။ ပဲခူးဈေးသည် အွန်လိုင်းငွေပေးချေမှု လက်မခံပါ၊ သင့်ငွေကိုလည်း ထိန်းသိမ်းမထားပါ။",
        ],
      },
      {
        heading: "၇။ အော်ဒါပယ်ဖျက်ခြင်း",
        body: [
          "ဆိုင်က အတည်မပြုရသေးသော အော်ဒါကို အော်ဒါစာမျက်နှာမှ သင်ကိုယ်တိုင် ပယ်ဖျက်နိုင်ပါသည်။ ဆိုင်က အတည်ပြုပြီးနောက် ပယ်ဖျက်လိုပါက ဆိုင်ကို မေးမြန်းပါ။ အတည်ပြုပြီးနောက် ပယ်ဖျက်ခြင်းသည် အမြဲတမ်း မဖြစ်နိုင်ပါ။",
        ],
      },
      {
        heading: "၈။ ပစ္စည်းမှား၊ ပျက်စီး သို့မဟုတ် လိုနေခြင်း",
        body: [
          "ဦးစွာ ဆိုင်ကို ဆိုင်နှင့်စကားပြောခြင်း သို့မဟုတ် အော်ဒါတွင် ပြထားသော ဆိုင်ဖုန်းနံပါတ်ဖြင့် ဆက်သွယ်ပါ။ မဖြေရှင်းနိုင်ပါက အော်ဒါနံပါတ်ထည့်၍ ပဲခူးဈေး အကူအညီသို့ အီးမေးလ်ပို့ပါ။",
        ],
        pending:
          "မဆုံးဖြတ်ရသေးပါ — ပြန်လဲ/ငွေပြန်အမ်း ကာလ၊ အကျုံးဝင်သော ပစ္စည်းများနှင့် ငွေပြန်အမ်းစရိတ် တာဝန်ယူသူ။ အလိုအလျောက် ငွေပြန်အမ်းမည်ဟု ကတိမပေးပါ။",
        email: true,
      },
      {
        heading: "၉။ ပဲခူးဈေးရှိ ဆိုင်များ",
        body: [
          "ဆိုင်များသည် ပစ္စည်း၊ ဈေးနှုန်းနှင့် လက်ကျန်အချက်အလက် အမှန်ကို ဖော်ပြရမည်ဖြစ်ပြီး အတည်ပြုထားသော အော်ဒါများကို တာဝန်ယူရပါမည်။ ဤစည်းမျဉ်းများကို ချိုးဖောက်ပါက ပဲခူးဈေးက ပစ္စည်းများကို ဖျောက်ထားခြင်း သို့မဟုတ် ဆိုင်ကို ယာယီရပ်ဆိုင်းခြင်း ပြုလုပ်နိုင်ပါသည်။",
        ],
      },
      {
        heading: "၁၀။ မှန်ကန်စွာ အသုံးပြုခြင်း",
        body: [
          "အော်ဒါအတု မတင်ပါနှင့်။ ဆိုင်နှင့်စကားပြောခြင်းကို အလွဲသုံးစား မလုပ်ပါနှင့်။ အခြားသူများ၏ အကောင့် သို့မဟုတ် အချက်အလက်များကို ဝင်ရောက်ရန် မကြိုးစားပါနှင့်။",
        ],
      },
      {
        heading: "၁၁။ ပြောင်းလဲမှုများနှင့် ဆက်သွယ်ရန်",
        body: [
          "ပဲခူးဈေး တိုးတက်လာသည်နှင့်အမျှ ဤစည်းမျဉ်းများကို ပြင်ဆင်နိုင်ပါသည်။ လက်ရှိမူကို ဤစာမျက်နှာတွင် အမြဲဖော်ပြထားပါမည်။ စည်းမျဉ်းများနှင့် ပတ်သက်၍ မေးလိုပါက ပဲခူးဈေး အကူအညီသို့ ဆက်သွယ်ပါ။",
        ],
        email: true,
      },
    ],
  },
};

export const privacy: Record<"my" | "en", LegalCopy> = {
  en: {
    title: "Privacy",
    sections: [
      {
        heading: "1. Information we handle",
        body: [
          "Account: your email address, and the name and phone number you add. If you sign in with Google, we receive your name and email address from Google.",
          "Orders: the recipient name, phone number, delivery address, note, items and totals of each order, and addresses you choose to save.",
          "Chat and saved items: messages you exchange with shops, and your wishlist.",
          "Shop owners: shop details, photos, products and sales records.",
          "On your device: your cart, language, appearance choice and sign-in session are kept in your browser's storage. We do not use advertising cookies.",
        ],
      },
      {
        heading: "2. Why we use it",
        body: [
          "To run your account, pass your order to the shop so it can deliver or prepare it, let you and the shop talk, and keep order records for shops.",
        ],
      },
      {
        heading: "3. Who receives it",
        body: [
          "The shop you order from sees the order's recipient name, phone number, delivery address, note and items. A shop you chat with sees your messages and your name, or your email address if you have not added a name.",
          "Service providers: Supabase stores the database, sign-in and photos; the website runs on a Google Cloud server; Google is involved only if you choose Google sign-in. We do not sell personal information.",
        ],
      },
      {
        heading: "4. How long it is kept",
        body: ["Information is kept while your account is open."],
        pending:
          "Not yet decided: fixed retention periods, including how long order contact details are kept after an order is finished.",
      },
      {
        id: "delete-account",
        heading: "5. Delete your account",
        body: [
          "In the app: sign in, open Account and choose ‘Delete my account’.",
          "What this removes today: your Bago Market sign-in, your profile (name and phone number) and your roles. A shop you own is closed and removed from the market. Your Google account is not affected.",
          "What is not removed automatically yet: saved addresses, wishlist, chat messages and the contact details on past orders. To have these removed, or if you cannot sign in, email Bago Market Support from your account's email address with the subject ‘Delete my account’.",
          "Shops may keep order records without your contact details (order number, date, items, quantities, totals and status) for their sales records.",
        ],
        pending:
          "Planned, not yet active: automatic removal of saved addresses, wishlist, chats and order contact details when an account is deleted.",
        email: true,
      },
      {
        heading: "6. Contact",
        body: ["Questions about your information can be sent to Bago Market Support."],
        email: true,
      },
    ],
  },
  my: {
    title: "ကိုယ်ရေးအချက်အလက်မူဝါဒ",
    sections: [
      {
        heading: "၁။ ကျွန်ုပ်တို့ ကိုင်တွယ်သော အချက်အလက်များ",
        body: [
          "အကောင့် — သင့်အီးမေးလ်လိပ်စာနှင့် သင်ဖြည့်သွင်းသော အမည်၊ ဖုန်းနံပါတ်။ Google ဖြင့် အကောင့်ဝင်ပါက Google ထံမှ သင့်အမည်နှင့် အီးမေးလ်လိပ်စာကို ရရှိပါသည်။",
          "အော်ဒါများ — အော်ဒါတစ်ခုစီ၏ လက်ခံသူအမည်၊ ဖုန်းနံပါတ်၊ ပို့ဆောင်ရမည့်လိပ်စာ၊ မှတ်ချက်၊ ပစ္စည်းများနှင့် စုစုပေါင်းငွေ၊ သင်သိမ်းဆည်းထားသော လိပ်စာများ။",
          "စကားပြောခြင်းနှင့် သိမ်းထားသောပစ္စည်းများ — ဆိုင်များနှင့် ပြောဆိုထားသော မက်ဆေ့ချ်များနှင့် သင်နှစ်သက်၍ သိမ်းထားသော ပစ္စည်းများ။",
          "ဆိုင်ပိုင်ရှင်များ — ဆိုင်အချက်အလက်၊ ဓာတ်ပုံများ၊ ပစ္စည်းများနှင့် အရောင်းမှတ်တမ်းများ။",
          "သင့်ဖုန်း/ကွန်ပျူတာတွင် — ခြင်း၊ ဘာသာစကား၊ အသွင်အပြင်ရွေးချယ်မှုနှင့် အကောင့်ဝင်ထားမှုကို ဘရောက်ဇာ၏ သိုလှောင်မှုတွင် သိမ်းထားပါသည်။ ကြော်ငြာ cookie များ မသုံးပါ။",
        ],
      },
      {
        heading: "၂။ အသုံးပြုရသည့် ရည်ရွယ်ချက်",
        body: [
          "သင့်အကောင့်ကို ဆောင်ရွက်ပေးရန်၊ ဆိုင်က ပို့ဆောင်ရန် သို့မဟုတ် ပြင်ဆင်နိုင်ရန် သင့်အော်ဒါကို ဆိုင်ထံ ပေးပို့ရန်၊ သင်နှင့် ဆိုင် ဆက်သွယ်နိုင်ရန်နှင့် ဆိုင်များအတွက် အော်ဒါမှတ်တမ်း ထားရှိရန်။",
        ],
      },
      {
        heading: "၃။ အချက်အလက် လက်ခံရရှိသူများ",
        body: [
          "သင်မှာယူသောဆိုင်သည် အော်ဒါ၏ လက်ခံသူအမည်၊ ဖုန်းနံပါတ်၊ ပို့ဆောင်ရမည့်လိပ်စာ၊ မှတ်ချက်နှင့် ပစ္စည်းများကို မြင်ရပါသည်။ သင်စကားပြောသောဆိုင်သည် သင့်မက်ဆေ့ချ်များနှင့် သင့်အမည်ကို မြင်ရပြီး အမည်မဖြည့်ထားပါက သင့်အီးမေးလ်လိပ်စာကို မြင်ရပါသည်။",
          "ဝန်ဆောင်မှုပေးသူများ — Supabase တွင် ဒေတာ၊ အကောင့်ဝင်ခြင်းနှင့် ဓာတ်ပုံများကို သိမ်းဆည်းပါသည်။ ဝက်ဘ်ဆိုက်ကို Google Cloud ဆာဗာတွင် လည်ပတ်ပါသည်။ Google ဖြင့် အကောင့်ဝင်ရန် ရွေးချယ်မှသာ Google ပါဝင်ပါသည်။ ကိုယ်ရေးအချက်အလက်များကို မရောင်းချပါ။",
        ],
      },
      {
        heading: "၄။ သိမ်းထားမည့်ကာလ",
        body: ["သင့်အကောင့် ဖွင့်ထားသမျှ အချက်အလက်များကို သိမ်းထားပါသည်။"],
        pending:
          "မဆုံးဖြတ်ရသေးပါ — အော်ဒါပြီးဆုံးပြီးနောက် ဆက်သွယ်ရန်အချက်အလက်များ သိမ်းထားမည့်ကာလ အပါအဝင် သတ်မှတ်ထားသော သိမ်းဆည်းကာလများ။",
      },
      {
        id: "delete-account",
        heading: "၅။ အကောင့်ဖျက်ခြင်း",
        body: [
          "အက်ပ်အတွင်း — အကောင့်ဝင်ပြီး ‘အကောင့်’ ကိုဖွင့်ကာ ‘အကောင့်ဖျက်မည်’ ကို ရွေးပါ။",
          "လက်ရှိ ဖျက်ပေးသည်များ — သင့် ပဲခူးဈေး အကောင့်ဝင်ခွင့်၊ ပရိုဖိုင် (အမည်နှင့် ဖုန်းနံပါတ်) နှင့် အခန်းကဏ္ဍများ။ သင်ပိုင်သောဆိုင်ကို ပိတ်ပြီး ဈေးကွက်မှ ဖယ်ရှားပါမည်။ သင့် Google အကောင့်ကို မထိခိုက်ပါ။",
          "အလိုအလျောက် မဖျက်ရသေးသည်များ — သိမ်းထားသောလိပ်စာများ၊ နှစ်သက်၍သိမ်းထားသောပစ္စည်းများ၊ စကားပြောမက်ဆေ့ချ်များနှင့် ယခင်အော်ဒါများရှိ ဆက်သွယ်ရန်အချက်အလက်များ။ ၎င်းတို့ကို ဖျက်လိုပါက သို့မဟုတ် အကောင့်ဝင်၍ မရပါက သင့်အကောင့်၏ အီးမေးလ်လိပ်စာမှ ‘Delete my account’ ခေါင်းစဉ်ဖြင့် ပဲခူးဈေး အကူအညီသို့ အီးမေးလ်ပို့ပါ။",
          "ဆိုင်များသည် အရောင်းမှတ်တမ်းအတွက် သင့်ဆက်သွယ်ရန်အချက်အလက် မပါသော အော်ဒါမှတ်တမ်းများ (အော်ဒါနံပါတ်၊ ရက်စွဲ၊ ပစ္စည်း၊ အရေအတွက်၊ စုစုပေါင်းနှင့် အခြေအနေ) ကို ဆက်လက်ထားရှိနိုင်ပါသည်။",
        ],
        pending:
          "စီစဉ်ထားဆဲ၊ မစတင်ရသေးပါ — အကောင့်ဖျက်သည့်အခါ သိမ်းထားသောလိပ်စာ၊ နှစ်သက်သောပစ္စည်း၊ စကားပြောမှုနှင့် အော်ဒါဆက်သွယ်ရန်အချက်အလက်များကို အလိုအလျောက် ဖယ်ရှားခြင်း။",
        email: true,
      },
      {
        heading: "၆။ ဆက်သွယ်ရန်",
        body: ["သင့်အချက်အလက်များနှင့် ပတ်သက်၍ မေးလိုပါက ပဲခူးဈေး အကူအညီသို့ ဆက်သွယ်ပါ။"],
        email: true,
      },
    ],
  },
};
