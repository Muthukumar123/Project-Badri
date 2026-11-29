import { useSyncExternalStore } from "react";

// Tamil wording is a first draft. A native Tamil speaker from the trade must review it before go-live.
const ta = {
  appName: "நாணயம்", signIn: "உள்ளே வாருங்கள்", phone: "போன் நம்பர்", pin: "ரகசிய எண் (PIN)", enter: "உள்ளே", wrongLogin: "போன் நம்பர் அல்லது PIN தவறு", locked: "பல முறை தவறு. 15 நிமிடம் கழித்து முயலுங்கள்",
  chooseBusiness: "எந்த கடை?", signOut: "வெளியேறு", today: "இன்று", shops: "கடைகள்", dues: "பாக்கி", handover: "ஒப்படைப்பு", approvals: "ஒப்புதல்", staff: "ஊழியர்கள்", day: "கணக்கு",
  noShops: "இன்று கடைகள் இல்லை", bill: "பில்", collect: "பணம் வாங்கு", closed: "கடை மூடியது", call: "அழை", owes: "பாக்கி", collected: "வசூல்", billed: "பில்",
  amount: "எவ்வளவு?", howPaid: "எப்படி கொடுத்தார்?", cash: "ரொக்கம்", upi: "UPI", cheque: "செக்", bank: "வங்கி", next: "அடுத்து", back: "பின்னால்", confirm: "சரி, பதிவு செய்", no: "இல்லை",
  checkIt: "சரிபார்க்கவும்", saved: "பதிவானது ✔", saveFailed: "பதிவாகவில்லை. மீண்டும் முயலுங்கள்", utr: "UTR எண்", chequeNo: "செக் எண் (6 இலக்கம்)", chequeBank: "வங்கி பெயர்", chequeDate: "செக் தேதி",
  paysBills: "இந்த பில்களுக்கு", advance: "முன்பணம்", listen: "கேள்",
  toHandOver: "ஒப்படைக்க வேண்டியது", countNotes: "நோட்டுகளை எண்ணுங்கள்", coins: "சில்லறை", counted: "எண்ணியது", expected: "வர வேண்டியது", difference: "வித்தியாசம்", short: "குறைவு", extra: "கூடுதல்", match: "சரியாக உள்ளது",
  whyDifferent: "ஏன் வித்தியாசம்?", r_change: "மாற்றுப் பணம் கொடுத்தேன்", r_expense: "செலவு செய்தேன்", r_unknown: "தெரியவில்லை", submit: "ஒப்படை", noCash: "ஒப்படைக்க பணம் இல்லை",
  approve: "ஒப்புக்கொள்", reject: "நிராகரி", recount: "மீண்டும் எண்ணு", recoverLater: "பின்னர் வசூலிக்க", writeOff: "தள்ளுபடி (நஷ்டம்)", waive: "விட்டுவிடு", note: "குறிப்பு", needNote: "காரணம் எழுதுங்கள்",
  pendingUpi: "UPI சரிபார்க்க", verify: "சரி", fail: "தோல்வி", nothingPending: "எதுவும் நிலுவையில் இல்லை", handoverWaiting: "பண ஒப்படைப்பு", receivedNotCleared: "வந்தது, சேரவில்லை",
  addStaff: "புதிய ஊழியர்", name: "பெயர்", role: "பணி", tempPin: "தற்காலிக PIN (ஒரு முறை மட்டும்)", resetPin: "PIN மாற்று", disable: "நிறுத்து", enable: "இயக்கு",
  roleSalesman: "விற்பனையாளர்", roleDelivery: "டெலிவரி", rolePacker: "பேக்கர்", roleWarehouse: "கிடங்கு", rolePurchase: "கொள்முதல்", roleAccounts: "கணக்கர்", roleCashier: "காசாளர்", roleManager: "மேலாளர்", roleSupervisor: "மேற்பார்வை", roleAuditor: "தணிக்கையாளர்", roleOwner: "உரிமையாளர்",
  overdue: "தாமதம்", days: "நாள்", search: "தேடு", addShop: "புதிய கடை", code: "குறியீடு", village: "ஊர்", save: "சேமி", cancel: "ரத்து", loading: "சற்று காத்திருங்கள்…", retry: "மீண்டும் முயல்",
  qty: "எண்ணிக்கை", rate: "விலை", addProduct: "பொருள் சேர்", total: "மொத்தம்", createBill: "பில் போடு", billDone: "பில் தயார்", pieces: "எண்", noProducts: "பொருள் இல்லை", creditWarn: "கடன் வரம்பு தாண்டியது",
  moreThanOwed: "கடையின் பாக்கியை விட அதிகம்! தொகையை சரிபார்க்கவும்", language: "மொழி", mode: "முறை", shortBag: "பையில் குறைவு", day_total: "மொத்த வசூல்", shopsVisited: "கடைகள்", clearedHere: "கணக்கில் சேர்ந்தது",
  tagline: "வசூல் · விநியோகம் · கணக்கு — எல்லாம் ஒரே இடத்தில்", todayRoute: "இன்றைய பயணம்", shopsDone: "கடைகள் முடிந்தது", stillOwed: "இன்னும் பாக்கி", offline: "இணைய இணைப்பு இல்லை. இப்போது பதிவு செய்ய முடியாது", trial: "இலவச சோதனை", left: "மீதம்", trialOver: "இலவச சோதனை முடிந்தது", pickDate: "தேதி",
  manage: "நிர்வாகம்", upiId: "UPI ID", upiIdHelp: "கடைகள் பணம் செலுத்தும் உங்கள் UPI ID", saveUpi: "UPI ID சேமி", scanToPay: "இந்த QR-ஐ ஸ்கேன் செய்து செலுத்தச் சொல்லுங்கள்", sendLink: "WhatsApp-ல் லிங்க் அனுப்பு", noUpiId: "UPI ID இன்னும் சேர்க்கவில்லை. உரிமையாளரிடம் சொல்லுங்கள்", payWithUpi: "UPI-ல் செலுத்து", iPaid: "நான் செலுத்தினேன்", paidThanks: "நன்றி! உங்கள் பணம் பதிவானது", linkUsed: "இந்த லிங்க் ஏற்கனவே பயன்படுத்தப்பட்டது", linkExpired: "லிங்க் காலாவதியானது. புதிய லிங்க் கேளுங்கள்", afterPay: "செலுத்திய பிறகு UTR எண்ணை இங்கே எழுதுங்கள்", amountToPay: "செலுத்த வேண்டியது", addExpense: "செலவு சேர்", exp_fuel: "பெட்ரோல்", exp_load: "ஏற்றுக்கூலி", exp_food: "டீ / சாப்பாடு", exp_other: "மற்றவை", expenses: "செலவுகள்", returned: "பொருள் திரும்பியது", ret_Return: "திரும்பியது", ret_Damage: "சேதம்", ret_PriceDifference: "விலை வித்தியாசம்", ret_Other: "மற்றவை", requestSent: "கோரிக்கை அனுப்பப்பட்டது", creditRequests: "பொருள் திரும்பல் கோரிக்கைகள்", send: "அனுப்பு", importShops: "கடைகள், பாக்கி இறக்குமதி", importHelp: "முதல் வரி: name,name_ta,phone,village,beat,opening_balance", preview: "பார்வை", importSave: "சேமி", willAdd: "சேர்க்கப்படும்", skipped: "தவிர்த்தது", errorsFound: "பிழைகள்", openingTotal: "மொத்த பாக்கி", messages: "செய்திகள்", emailAddr: "மின்னஞ்சல்", langLabel: "மொழி", langTa: "தமிழ்", langEn: "English", langBoth: "இரண்டும்", whatsappOk: "WhatsApp செய்தி அனுப்பலாம்", emailOk: "மின்னஞ்சல் அனுப்பலாம்", saveContact: "சேமி", receiptsToShop: "கடைக்கு செய்தி", sendTest: "சோதனை செய்தி அனுப்பு", channelOn: "இயங்குகிறது", channelOff: "இன்னும் இயங்கவில்லை", msgSent: "அனுப்பப்பட்டது", msgQueued: "காத்திருக்கிறது", msgFailed: "தோல்வி", msgSkipped: "அனுப்பவில்லை", noMessages: "இன்னும் செய்தி இல்லை", queuedTest: "சோதனை செய்தி வரிசையில் உள்ளது", shopAgreed: "கடை ஒப்புக்கொண்டால் மட்டும் டிக் செய்யுங்கள்",
} as const;

const en: Record<keyof typeof ta, string> = {
  appName: "Naanayam", signIn: "Sign in", phone: "Phone number", pin: "PIN", enter: "Enter", wrongLogin: "Phone or PIN is wrong", locked: "Too many wrong tries. Try after 15 minutes",
  chooseBusiness: "Which business?", signOut: "Sign out", today: "Today", shops: "Shops", dues: "Dues", handover: "Handover", approvals: "Approvals", staff: "Staff", day: "Day book",
  noShops: "No shops today", bill: "Bill", collect: "Collect money", closed: "Shop closed", call: "Call", owes: "Owes", collected: "Collected", billed: "Billed",
  amount: "How much?", howPaid: "How did they pay?", cash: "Cash", upi: "UPI", cheque: "Cheque", bank: "Bank", next: "Next", back: "Back", confirm: "Yes, save it", no: "No",
  checkIt: "Please check", saved: "Saved ✔", saveFailed: "Not saved. Try again", utr: "UTR number", chequeNo: "Cheque no. (6 digits)", chequeBank: "Bank name", chequeDate: "Cheque date",
  paysBills: "Pays these bills", advance: "Advance", listen: "Listen",
  toHandOver: "To hand over", countNotes: "Count the notes", coins: "Coins", counted: "Counted", expected: "Expected", difference: "Difference", short: "Short", extra: "Extra", match: "Matches",
  whyDifferent: "Why the difference?", r_change: "Gave change", r_expense: "Spent on expense", r_unknown: "Don't know", submit: "Hand over", noCash: "No cash to hand over",
  approve: "Approve", reject: "Reject", recount: "Count again", recoverLater: "Recover later", writeOff: "Write off", waive: "Waive", note: "Note", needNote: "Write a reason",
  pendingUpi: "UPI to verify", verify: "Verified", fail: "Failed", nothingPending: "Nothing waiting", handoverWaiting: "Cash handovers", receivedNotCleared: "Received, not yet in the books",
  addStaff: "Add staff", name: "Name", role: "Role", tempPin: "Temporary PIN (shown once)", resetPin: "Reset PIN", disable: "Disable", enable: "Enable",
  roleSalesman: "Salesman", roleDelivery: "Delivery", rolePacker: "Packer", roleWarehouse: "Warehouse", rolePurchase: "Purchase", roleAccounts: "Accounts", roleCashier: "Cashier", roleManager: "Manager", roleSupervisor: "Supervisor", roleAuditor: "Auditor", roleOwner: "Owner",
  overdue: "Overdue", days: "days", search: "Search", addShop: "Add shop", code: "Code", village: "Village", save: "Save", cancel: "Cancel", loading: "Please wait…", retry: "Try again",
  qty: "Qty", rate: "Rate", addProduct: "Add item", total: "Total", createBill: "Make bill", billDone: "Bill ready", pieces: "pcs", noProducts: "No items", creditWarn: "Over credit limit",
  moreThanOwed: "More than the shop owes! Check the amount", language: "Language", mode: "Mode", shortBag: "Bag is short", day_total: "Total collected", shopsVisited: "Shops", clearedHere: "In the books",
  tagline: "Collections · Delivery · Accounts — all in one place", todayRoute: "Today's route", shopsDone: "shops done", stillOwed: "Still owed", offline: "No internet. Cannot save right now", trial: "Free trial", left: "left", trialOver: "Free trial has ended", pickDate: "Date",
  manage: "Manage", upiId: "UPI ID", upiIdHelp: "The UPI ID shops pay into", saveUpi: "Save UPI ID", scanToPay: "Ask the shop to scan this QR and pay", sendLink: "Send link on WhatsApp", noUpiId: "No UPI ID yet. Ask the owner", payWithUpi: "Pay with UPI", iPaid: "I have paid", paidThanks: "Thank you! Your payment is noted", linkUsed: "This link was already used", linkExpired: "This link has expired. Ask for a new one", afterPay: "After paying, write the UTR number here", amountToPay: "Amount to pay", addExpense: "Add expense", exp_fuel: "Fuel", exp_load: "Loading", exp_food: "Tea / food", exp_other: "Other", expenses: "Expenses", returned: "Goods returned", ret_Return: "Returned", ret_Damage: "Damaged", ret_PriceDifference: "Price difference", ret_Other: "Other", requestSent: "Request sent", creditRequests: "Goods-returned requests", send: "Send", importShops: "Import shops and balances", importHelp: "First line: name,name_ta,phone,village,beat,opening_balance", preview: "Preview", importSave: "Save", willAdd: "Will add", skipped: "Skipped", errorsFound: "Errors", openingTotal: "Total owed", messages: "Messages", emailAddr: "Email", langLabel: "Language", langTa: "தமிழ்", langEn: "English", langBoth: "Both", whatsappOk: "Send WhatsApp messages", emailOk: "Send email", saveContact: "Save", receiptsToShop: "Messages to this shop", sendTest: "Send a test message", channelOn: "Working", channelOff: "Not switched on yet", msgSent: "Sent", msgQueued: "Waiting", msgFailed: "Failed", msgSkipped: "Not sent", noMessages: "No messages yet", queuedTest: "Test message is on its way", shopAgreed: "Tick only if the shop agreed",
};

export type Key = keyof typeof ta;
type Lang = "ta" | "en";
let lang: Lang = (localStorage.getItem("lang") as Lang) || "ta";
const subs = new Set<() => void>();
export function setLang(l: Lang) { lang = l; try { localStorage.setItem("lang", l); } catch { /* ignore */ } document.documentElement.lang = l; subs.forEach((f) => f()); }
export function useLang(): [Lang, (k: Key) => string] {
  const l = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => lang);
  return [l, (k: Key) => (l === "ta" ? ta[k] : en[k])];
}
export const useT = () => useLang()[1];
