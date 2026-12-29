// ---- 假資料庫 (localStorage 模擬後端) ----
const STORAGE_KEY = "warehouse_demo_db_v10";

const DEFAULT_DB = {
  users: [
    { id: "u6", name: "震浤倉管理員", email: "zh@wms.com", password: "zh123", role: "admin", clientId: "c5" },
  ],
  // 客戶公司，一個客戶可以有多個倉庫
  clients: [
    { id: "c5", name: "震浤倉(ZH)", logoUrl: "data:image/webp;base64,UklGRngMAABXRUJQVlA4TGsMAAAvv0AMEP/mKpJsV+lHkAB/KMF/oemFs0sS4SCSbCdqggVs4ACvaLx874eFHEmSJMV3930D+msFqtBd1Vlwa9turBzpPf1Jv8G7kJSIlBZogBaoxLXgG6AGQvKBzHvvpZFBatu2Ydwmp9wBmqmEOBBikxRdmiiaIooqoqmiiiiiqE00sYiiCmnGpgIhFrGpTRTVJIvYxKIWtWqyTRVVVFMN3pk2/v+YFa5NbeiWMx49Vu3xU3WKM7l8ViI8B4svOe94rGnQQx8t3vGxuPllufnk7FyXt3vuf9t4ux0/FQIHgYWDQKFQCBQOCoVCfz/AQiBwEAgsFPo98EsoBOavB4VAoTAQ6N+DsLC/v2Bg0Py+g4WFhUBe9y/zy/n6qLXteQ6nZ6nDYCoL2FiWy2R6EPfNTE9NnX8MXtNnNBXE0VRWj38Qxx0zOZXFqSE9k50ej+9he4dUSJ96/GM6cpJueVroGJCQEREREREQ0CHiC1/IiPjDHwI6BHhkZEREJEREBBQkRHhEdEjIKCj4f1yf9ft5v+YIBJLz1x4iIqLg1G1tW9ZGD05ccHfq7u5ygN5CG4YMzEAEMnAD8QRtg3uE9GC+9P0gq8PviP5PAHVr266k1nN6WpSaqKiU0sa9oUY2KVDE3QNqKof8wSfOudb/iP5PAA2426yW9n78+PGzVGsd0tDdya8DSKZSOHmz0BmqupkEtgr1fSLqtcu5TQBIpNvDUzGF3RYxdwprABK5o+Gol8FGnXj39tYAbLT+j7I7mWMm/AsOd7BzQP08yABIVvtwjlIO06nPfwbp7KrtQKI/eDtLuVxUkgyycb0dpKnfpSSQqPBzmXI+odA/yuiknkKkDZbkKExyOd9d4ARSytWy2CEienb/9fnzF249eMFE9RSQqPH69pPXpC+ZiyusuKwjiOKfyaco9jeu2Rt7FL0PTcbGBTb+pio2DoieXbBZzCazyea8ePsFC9WTQKrNR7ZH4nJlSnKY4+VmXJ2x42IA4PR+9+8driXbRE8cxhmlQjGlMphtrivPWKgIYLPH9taTdMiebC4GqC45L6WHkfPeJ1UA2LvcGBfsFEVRZnQURcm4ok/OXPGcWgEFoic21Yx8bEw2MaPUmWzOq89YKA0gz+YydS0B2cmtQr7mpecSAPIJKHqkGUqplMzzwiitg9RGj546NCMykUQsG52YVmiNVueVlyz7q0CyzeMznzgm84lVKQAKqQFwfkY5iG5KiL7JRlp3PdEmRz3xkNYeykRXDFNSgUAoFIklstFJhd569h4L/QSQ5mEeerGHHgm9J6pKUniUCUlndx3spi1IZXRd1xec6bq+g2iQCq66tUn02DItFQoEAqFYIh+bUmiMVtfVlyy9NSDR4RExNhJMikZS+LFqHYHINAuAQrYR2zUbMWEURVGZrEZRdAaAAHKxLm0kX62LEtFr04yMYXJWbbA4Lj1koQKAPA8kColJLyRXj4gvk5W4ZJWyriD+S6XVHtE5w4RYJBQIBGKpfHRyRqU328/eZeoCWGcpaYWzG3sWuq6o7zUtI+BhSrKjueKCnLvJqZT0fy6TJXrpUo/JJUKhSCSQyMdOOnOLibYBtBkAnOzYk26aaNliDbKa5/zqTDHmqKqqITyr6kN5w/fdFeqWZVku+WVZzvc5re0m0UunbnZMJhaJJWKhfHxq9oTXbAUARZajkXaYgMMJiq7r+jNp6ZIxYluYAsjY5J/flG77zRalnX1Km0T08oxJOTkqkUhlcqlofFqhNljsZ2+xNQFkWRSmvU9K1skyUgw8gQ0A4Yj8SmU2IY3yOznuiTY5DtM5yBIRXbRoZiakspGR0bFRybRSZ7Q6Lt1hO0oAuzw6RqqhxG055oerHYo3F9VIcsF1AUAw8pTLznOS9FQEK+oQLTJCup0y56bdqJqRj46PT0xOT8lVerPNefkxG20AOyx35A2U/KWQ76/uAKjkANGGi1+5wKFPPq3p3wMIMojJNroxh+rHlqRTDwF88EM4b2kh5VaXc99t0avGJ6enp2dmlcpJg9V+5toLHjvANkuBjGDx0r3Uec0GEDikgjdSh3yT7JLqK9lFfDAjSVswNxR/EFsnswBeyEpa+8R9cdVhMUwrFAqFUq3RG9RW1+VbxDMD7LCUyAM049JQqsPVAeiSA4Q+vVAuu+L8gVTDn3eI943JiqIp9MjNwKMd97vmANh7nAVp/fbBJYdFrdNptTq9wWSxWdw3nvPJAbssDVJPt5QQrdkGHkn/iDrZROYzkxR8kU95UkUm2BdfPpaM9bQTxDzbZ7hJ6JAPeCF1XPvWJYfJbDIaTWaL1e68dPEh8c0DeZYB07YS+txmUSNZBhyuDnD5HSZ0yXkYAzQobr+ePdpIrANSZ59eaU0nSCoVj4+L3OPjYrFYrPzm5a3LDrvdZrPZ7E73peuPiHcOKLM4/GMYxpQ0jOcl/RfDMIamYRha3N2W76huyFegSLaBMvmWcDtjGQmnDef9ygFwZUQZVCg+IDmPmBfc+BwAJI9OInpw49JZt8vlPnvp2s1nxD8LdBgyZB1AiwSgbjg54MHf9pE8JZW7LTkEMOE2A2DE7X0cojaSMK4j9hrokTQh2dvAUoCD0CIAVH5HL+7fvH7t2rUbrx5SP3exQYwGtycJVDb02mvOSklV0gS0zSgAbsj3012x1iXtBDEpwNXCxooke4ckagDzEQ6+c3YZuC9fUr+3kWMIPU4Rlyk+dq3iguRSOyQcfVIBkAtehhOXsrU0ki8J/YTfJ5fkiKRXDxIoB3jinMg8gGSXbYBraDE0yUpodIYzxuM0oOiOW3sA9z5NxPaZuLBHbY/z8O84m+YPOQGiprUm6RZQ9Ei6WkJvE1EfB/MRAPnT0cU2Mba3swAeRW/yVrkBcNvxSW6qEG/cQlx1OR281os3OwBo0s3+HXBIUgOOc5KzxwDAaURyuoujdhLhEAeeOJDqnooKKiy4KQLvVrueP0AyeGjZFcSHiN9nILtvhZC8Mc17ua7ZkniiP60CQGE1LgeIL7nfeyQXAV+EE/EB+PtUZDeJ9w7/hyFkwz1ks4AnBgChcMS7VD8NazV+//O9/+IxL4Bo8P1cHOv7g6vt0rD56S+/973fF4jAuwLsDC7dHTqolcJiAABinhiQHVSzQkNoLYlQEABinhiQG1CVeP5G4i6MwnTOJwDRMb1zJB7lgmiXyvl4JaokEAwDQMyzAqR7g+gSX5OirjGfjm8DoJWeS9GSU6in4lvXokoCgTAAxDxRYKszAP4FTWtsN7l/paQN2NYe/hOomkQwBABxXxhI/Tw9QDClDo1tZ1YHmrN5O8C4N/CmkVzT9YYn1Oy661YQtOd/nu0TAOhUgdKP935E2J3P2oHC/pfXwcl++VwMAmRHnvMYE77N5r09DsPFpPsZ2U1g3GKixiqCQXBD/jjwb+30dNkHNNpVZx1q7DZpwOXbG1vCyrZtWmhy+LL6hsHPmjfHIwePS0ZJN2ur5o3R4WuLDYVebcxcxKU+Yilwl8aYNaHD7ttmjD5fXujDnuGWdTZqb2LRz0HUuxQGtkpHp6PGr1AoocVotC2prg3XRcihsOj1erTgusAb7w3mYBLjdYi2zBMb6pi7+R8gv1f4hjLLEQd4oF5kA8Hij7CaAgOe5zYw9aEz98wzDzpMY9kbA3fOGwWQSpf337wdVG49P0HIw2A02ViWNYA7BWgKNgBa8KbAI4sGM+gRHyvgVeaFX5ZlHVefQACFT1CpRWzhjnqZFcBx4Fshh8Abb/wpMPZxWLd/puBfSsW8S8ByeCUemFsC92u6UG609w/p8F1/DnPWFUU5J3R4G3YrcK2LJuu73df612AktFi7dWUqrOPZwNcyk123FOpJCvUsJ2Fh24dvwVlkfh0vsNb5wsoH3pespUDdNDwfQ8vgLvp8oZXoPLjRoO/bh/4ojO0lZOar+UZN43bOzbaGhJPLzbdMMN3O+IrCartZKpfghRu6Z6Gw5GZdwv2SS8cHVK73aRB92Y5+D58AYDnw3u+f9/v9wWihR/3dqbHKWT0gq4bYl6sZ4CEHqPcAinkAag7YlapZIKuGUFQoRTXzxqOQUY9AoNbuAZy1yhE7NYOjeg7VW+zUDHBTK4VAMQccKtoZyKsPv5M5kOEQaTd2w3OLJyEUBnetsE9/1DqnnYWDf7TLUW89wNsPC6kR7e/9MzcfAbAYALCerfXoT/s4nHSif2X3Yo5f9ngdabjywudfX778qrc6RzTMAgA=" }, // 本公司
  ],
  // 預設沒有倉庫，由管理員自行建立（或匯入備份）
  warehouses: [],
  // 預設沒有料號
  products: [],
  // 庫存以「逐台序號」追蹤：每一台在庫的實體都是一筆記錄，序號全域唯一
  serialUnits: [],
  // 異動紀錄：每一筆入庫/出庫都是單一序號的異動，並記錄時間
  movements: [],
  // 財務會計（僅震浤管理員可用）：發票、多帳戶流水帳、銀行帳戶、貸款，與庫存各自獨立
  finance: { invoices: [], ledger: [], accounts: [], loans: [], vendors: [] },
  // 人事管理（僅震浤管理員可用）：員工、請假、例假日／補休、工安證照
  hr: { employees: [], leaves: [], compDays: [], certs: [] },
};

// 補齊人事欄位（舊資料沒有 hr）。可重複執行。
function ensureHrData(d) {
  if (!d.hr || typeof d.hr !== "object") d.hr = {};
  ["employees", "leaves", "compDays", "certs"].forEach(k => { if (!Array.isArray(d.hr[k])) d.hr[k] = []; });
  return d;
}

// 補齊財務欄位，並把舊版（收款獨立存放、收支帳沒有帳戶）升級成「多帳戶流水帳」。可重複執行。
function ensureFinanceData(d) {
  ensureHrData(d);
  if (!d.finance || typeof d.finance !== "object") d.finance = {};
  const f = d.finance;
  ["invoices", "ledger", "accounts", "loans"].forEach(k => { if (!Array.isArray(f[k])) f[k] = []; });
  // 廠商記憶：第一次升級時從既有進項發票帶入；之後獨立保存，刪除發票不會忘記廠商
  if (!Array.isArray(f.vendors)) {
    const names = [...new Set(f.invoices.filter(i => i.kind === "purchase" && i.vendor).map(i => i.vendor))];
    f.vendors = names.map(name => ({ name, lastUsed: 0 }));
  }
  // 付款編號已併入支出單號
  f.invoices.forEach(i => {
    if (i.payNo && !i.expenseNo) i.expenseNo = i.payNo;
    delete i.payNo;
  });
  // 舊資料有沒指定帳戶的流水時，才需要一個帳戶來放
  const needsAccount = Array.isArray(f.payments) || f.ledger.some(e => !e.accountId);
  if (!f.accounts.length && needsAccount) f.accounts.push({ id: "acc-bank", name: "銀行帳戶", type: "bank", openingBalance: 0 });
  const defaultAccountId = f.accounts[0]?.id;
  // 舊版的收款（payments）併入流水帳：一筆收款就是一筆「客戶入帳」
  if (Array.isArray(f.payments)) {
    f.payments.forEach(p => {
      const allocations = p.invoiceId ? [{ invoiceId: p.invoiceId, amount: p.amount }] : [];
      const e = f.ledger.find(x => x.paymentId === p.id || (p.ledgerId && x.id === p.ledgerId));
      if (e) { e.clientId = p.clientId; e.allocations = allocations; }
      else f.ledger.push({ id: p.ledgerId || ("led-" + p.id), date: p.date, type: "income", category: "營業收入", amount: p.amount, counterparty: "", note: p.note || "", clientId: p.clientId, allocations });
    });
    delete f.payments;
  }
  f.ledger.forEach(e => {
    delete e.paymentId;
    if (!e.accountId) e.accountId = defaultAccountId;
    if (!Array.isArray(e.allocations)) e.allocations = [];
  });
  // 不再使用現金帳戶：沒有任何紀錄的直接移除；已有流水或貸款的先留著，避免帳目遺失
  f.accounts = f.accounts.filter(a => a.type !== "cash" || f.ledger.some(e => e.accountId === a.id) || f.loans.some(l => l.accountId === a.id));
  assignFinanceNumbers(f);
  return d;
}

// ---- 匯款自動判定 ----
const FIN_TRANSFER_LABEL = "帳戶間轉帳";
const FIN_BANK_CODE_GUESS = [[/第一/, "007"], [/富邦/, "012"], [/合作金庫|合庫/, "006"], [/[台臺]中商銀/, "053"], [/中國信託|中信/, "822"], [/國泰/, "013"]];

// 從文字（銀行摘要、收款方）找出對方帳號，判定這筆匯款：
//   transfer：帳號後五碼是公司其他帳戶 → 內部轉帳；same：同行免手續費；cross：跨行，收該帳戶的跨行手續費；none：判定不出來
function judgeBankTransfer(text, type, account, accounts) {
  const m = String(text || "").match(/(?<!\d)\d{10,19}(?!\d)/);
  if (!m || !account) return { kind: "none", fee: 0 };
  const digits = m[0];
  const target = accounts.find(a => a.id !== account.id && a.accountNo && digits.endsWith(a.accountNo));
  if (target) return { kind: "transfer", fee: 0, target };
  // 只有 19 碼（3 碼銀行代碼＋16 碼帳號）才看得出銀行；較短的多半是繳費單號（例如健保），不判定
  if (type !== "expense" || !account.bankCode || digits.length !== 19) return { kind: "none", fee: 0 };
  if (digits.slice(0, 3) === account.bankCode) return { kind: "same", fee: 0 };
  return { kind: "cross", fee: Number(account.crossBankFee) || 0 };
}

// 匯入的對帳單流水只判定一次（autoJudged），之後使用者手動改的內容不會被蓋掉。
// 對帳單的扣款金額已含手續費，所以拆成「金額＋手續費」，兩者相加不變，帳戶餘額也不變。
function autoJudgeImported(f) {
  const fresh = new Set();
  f.ledger.forEach(e => {
    if (e.source !== "import") return;
    const account = f.accounts.find(a => a.id === e.accountId);
    if (!account) return;
    const linked = (e.allocations || []).reduce((s, a) => s + a.amount, 0) + (e.splits || []).reduce((s, x) => s + x.amount, 0);
    if (e.autoJudged) {
      // 匯入之後才建立對方的銀行帳戶：還沒整理過（沒類別、沒核對）的流水再判定一次是不是轉帳
      if (e.category || e.transferGroup || e.noMatch || e.notTransfer || linked || e.loanId) return;
    } else fresh.add(e.id);
    const first = !e.autoJudged;
    e.autoJudged = true;
    const j = judgeBankTransfer(`${e.ref || ""} ${e.counterparty || ""}`, e.type, account, f.accounts);
    if (j.kind === "transfer" && !linked && !e.loanId) {
      e.category = FIN_TRANSFER_LABEL;
      e.noMatch = true;
      e.transferGroup = "tg-" + e.id;
      e.autoTransfer = true;
      if (!e.counterparty) e.counterparty = `${e.type === "income" ? "轉自" : "轉入"} ${j.target.name}`;
    } else if (first && j.kind === "cross" && j.fee > 0 && !e.fee && e.amount - j.fee >= Math.max(linked, 1)) {
      e.amount -= j.fee;
      e.fee = j.fee;
    }
  });
  return fresh;
}

// ---- 帳戶間轉帳：兩邊帳戶的餘額都要動 ----
// 帳戶的簡稱：「台北富邦」「富邦銀行」都是「富邦」，「合庫」就是「合作金庫」
function bankAlias(name) {
  return String(name || "").replace(/[\s　]|[(（].*$/g, "").replace(/合庫/g, "合作金庫").replace(/^[台臺]北(?=富邦)/, "").replace(/(商業)?銀行$|商銀$/, "");
}
// 收款方寫的剛好是自己的帳戶（可省略「台北」「銀行」）。整個名稱要相同，所以「富邦產物」不會被當成富邦銀行
function accountByBankName(text, accounts, excludeId) {
  const key = bankAlias(String(text || "").trim().replace(/^(轉入|轉自|轉出至|轉至|匯入|匯至|轉到)\s*/, ""));
  const hits = key ? accounts.filter(a => a.id !== excludeId && bankAlias(a.name) === key) : [];
  return hits.length === 1 ? hits[0] : null;
}
function transferTarget(e, f) {
  const account = f.accounts.find(a => a.id === e.accountId);
  const j = judgeBankTransfer(`${e.ref || ""} ${e.counterparty || ""}`, e.type, account, f.accounts);
  return j.kind === "transfer" ? j.target : accountByBankName(e.counterparty, f.accounts, e.accountId);
}
// 自己帳戶互轉的手續費：由轉出帳戶付；同一家銀行不收，跨行用轉出帳戶設定的跨行手續費
function transferFee(from, to) {
  if (!from || !to || (from.bankCode && from.bankCode === to.bankCode)) return 0;
  return Number(from.crossBankFee) || 0;
}
// 只有一邊的轉帳（例如只匯入了轉出那家銀行的對帳單）：
//   1. 對方帳戶已經有同金額、日期相差 3 天內的那一筆 → 配成一組
//   2. 沒有 → 在對方帳戶自動補一筆（autoMirror），對方餘額才會跟著增減
// 補的那筆跟著原本那筆走（改金額、刪除都會同步），不編流水編號；之後匯入對方的對帳單時由真正的那筆取代，不會重複計算
function syncTransferPairs(f, freshIds) {
  const isTransfer = e => e.category === FIN_TRANSFER_LABEL || !!e.transferGroup;
  const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
  const near = (a, b) => days(a.date, b.date) <= 3;
  const free = e => !(e.allocations || []).length && !(e.splits || []).length && !e.loanId;
  const blank = e => e.source === "import" && !e.category && !e.noMatch && !e.notTransfer && free(e);
  const nearest = (e, list) => list.sort((a, b) => (a.amount !== e.amount) - (b.amount !== e.amount) || days(a.date, e.date) - days(b.date, e.date))[0];
  // 轉出那邊對帳單的扣款可能已含跨行手續費（例如扣 10,010、對方收到 10,000），差額是 30 元以內的手續費也算同一筆（富邦 15 元、第一 10 元，各銀行不同）
  const feeGap = (a, b) => {
    const [out, inn] = a.type === "expense" ? [a, b] : [b, a];
    const fee = out.amount + (Number(out.fee) || 0) - inn.amount;
    return fee > 0 && fee <= 30 && out.source === "import" && out.amount !== inn.amount ? { out, fee } : null;
  };
  const join = (x, group) => {
    if (!isTransfer(x)) x.autoTransfer = true;
    Object.assign(x, { transferGroup: group, category: FIN_TRANSFER_LABEL, noMatch: true });
  };
  const groups = {};
  const real = f.ledger.filter(e => !e.autoMirror);
  real.forEach(e => {
    if (!isTransfer(e)) return;
    if (!e.transferGroup) e.transferGroup = "tg-" + e.id;
    (groups[e.transferGroup] = groups[e.transferGroup] || []).push(e);
  });
  const single = e => isTransfer(e) && groups[e.transferGroup].length === 1;
  const removed = new Set();

  // 對帳單的扣款含手續費（10,015），手動登錄的是金額 10,000（手續費另外記或漏記）：也是同一筆
  const sameBankLine = (m, x) => m.amount === x.amount || (x.type === "expense" && !!feeGap(x, { type: "income", amount: m.amount }));
  // 剛匯入的那筆，之前已經手動登錄過同一筆轉帳：用對帳單的取代手動的，避免扣（加）兩次
  real.filter(x => freshIds.has(x.id) && (single(x) || blank(x))).forEach(x => {
    const target = transferTarget(x, f);
    const m = nearest(x, real.filter(m => m.source === "manual" && !m.importBatch && !removed.has(m.id) && isTransfer(m) && groups[m.transferGroup].length === 2
      && m.accountId === x.accountId && m.type === x.type && sameBankLine(m, x) && near(m, x)
      && (!target || groups[m.transferGroup].some(o => o.accountId === target.id))));
    if (!m) return;
    const group = groups[m.transferGroup];
    if (x.amount !== m.amount) { x.fee = x.amount + (Number(x.fee) || 0) - m.amount; x.amount = m.amount; }
    if (x.transferGroup) delete groups[x.transferGroup];
    join(x, m.transferGroup);
    group[group.indexOf(m)] = x;
    ["no", "content", "note"].forEach(k => { if (!x[k] && m[k]) x[k] = m[k]; });
    if (!x.counterparty) x.counterparty = m.counterparty;
    removed.add(m.id);
  });

  real.filter(e => !removed.has(e.id) && isTransfer(e)).sort((a, b) => a.date.localeCompare(b.date) || (a.seq || 0) - (b.seq || 0)).forEach(e => {
    if (!single(e)) return;
    const target = transferTarget(e, f);
    const cands = real.filter(c => {
      if (c === e || removed.has(c.id) || c.type === e.type || c.accountId === e.accountId || !near(c, e)) return false;
      if (target && c.accountId !== target.id) return false;
      const back = transferTarget(c, f);
      if (back && back.id !== e.accountId) return false;
      if (!(single(c) || (target && blank(c)))) return false;
      return c.amount === e.amount || !!feeGap(c, e);
    });
    const c = target ? nearest(e, cands) : cands.length === 1 ? cands[0] : null;
    if (!c) return;
    const gap = c.amount !== e.amount && feeGap(c, e);
    if (gap) { gap.out.amount -= gap.fee; gap.out.fee = gap.fee; }
    if (c.transferGroup) delete groups[c.transferGroup];
    join(c, e.transferGroup);
    groups[e.transferGroup].push(c);
  });

  // 對帳單的轉出金額含手續費、對方還沒配到：扣掉手續費剛好是整百的（10,015 → 10,000＋15）就先拆開，總扣款不變。
  // 看不出來的不拆，可以在流水帳那一列按「手續費」自己填（feeSet：填過就不再自動改）
  real.forEach(e => {
    if (removed.has(e.id) || !single(e) || e.type !== "expense" || e.source !== "import" || e.fee || e.feeSet || e.amount % 100 === 0) return;
    const own = Number(f.accounts.find(a => a.id === e.accountId)?.crossBankFee) || 0;
    const fee = [own, 15, 10].find(x => x > 0 && e.amount > x && (e.amount - x) % 100 === 0);
    if (fee) { e.amount -= fee; e.fee = fee; }
  });
  // 以下兩種情況對方的餘額已經包含這筆，再補就會重複計算：
  //   1. 對方帳戶已匯入的對帳單涵蓋到那一天（對帳單上有的都已經在流水裡，更早的已算在期初餘額）
  const covered = {};
  real.forEach(e => { if (!removed.has(e.id) && e.balance != null && e.balance !== "" && e.date > (covered[e.accountId] || "")) covered[e.accountId] = e.date; });
  //   2. 對方帳戶已經有同一筆，只是被歸到別的類別（例如「業外收入」），所以沒有配成一組。一筆只抵一次
  const usedTwin = new Set();
  const hasTwin = (e, accountId) => {
    const t = nearest(e, real.filter(c => c !== e && !removed.has(c.id) && !usedTwin.has(c.id) && c.accountId === accountId && c.type !== e.type && near(c, e)
      && !(isTransfer(c) && groups[c.transferGroup]?.length === 2) && (c.amount === e.amount || !!feeGap(c, e))));
    if (t) usedTwin.add(t.id);
    return !!t;
  };
  // 補上、更新或移除對方帳戶的那一筆
  const mirrors = {};
  f.ledger.forEach(e => { if (e.autoMirror) mirrors[e.transferGroup] = e; });
  let seq = f.ledger.reduce((m, e) => Math.max(m, e.seq || 0), 0);
  const keep = new Set(), added = [];
  real.forEach(e => {
    if (removed.has(e.id) || !single(e)) return;
    const old = mirrors[e.transferGroup];
    const target = transferTarget(e, f) || (old && f.accounts.find(a => a.id === old.accountId && a.id !== e.accountId));
    if (!target) return;   // 看不出是轉到哪個帳戶，不亂補
    if (e.date <= (covered[target.id] || "") || hasTwin(e, target.id)) return;
    const from = f.accounts.find(a => a.id === e.accountId);
    const m = old || { id: "mir-" + e.id, seq: ++seq, content: "", note: "", source: "auto", autoMirror: true, transferGroup: e.transferGroup, category: FIN_TRANSFER_LABEL, noMatch: true, allocations: [], fee: 0 };
    Object.assign(m, { accountId: target.id, date: e.date, type: e.type === "income" ? "expense" : "income", amount: e.amount, mirrorOf: e.id,
      counterparty: `${e.type === "income" ? "轉入" : "轉自"} ${from ? from.name : ""}`.trim() });
    // 補的是轉出那一邊：手續費用轉出帳戶的設定，或在那一列按「手續費」填的
    m.fee = m.type === "expense" ? Number(e.mirrorFee ?? transferFee(target, from)) || 0 : 0;
    keep.add(m.id);
    if (!old) added.push(m);
  });
  f.ledger = f.ledger.filter(e => !removed.has(e.id) && (!e.autoMirror || keep.has(e.id))).concat(added);
}

// 銀行帳戶代碼：第一銀行 T1、台北富邦 T2，其他銀行帳戶從 T3 往下編（可在銀行帳戶頁修改）
function assignAccountCodes(f) {
  // 銀行代碼和跨行手續費：第一銀行、台北富邦每筆 10 元，其他帳戶到銀行帳戶頁設定
  f.accounts.filter(a => a.type === "bank").forEach(a => {
    const label = `${a.name || ""} ${a.bankName || ""}`;
    if (a.bankCode === undefined) a.bankCode = (FIN_BANK_CODE_GUESS.find(([re]) => re.test(label)) || [])[1] || "";
    if (a.crossBankFee === undefined) a.crossBankFee = /第一|富邦/.test(label) ? 10 : 0;
  });
  const used = new Set(f.accounts.map(a => a.code).filter(Boolean));
  f.accounts.filter(a => a.type === "bank" && !a.code).forEach(a => {
    const label = `${a.name || ""} ${a.bankName || ""}`;
    let code = /第一/.test(label) ? "T1" : /富邦/.test(label) ? "T2" : "";
    if (!code || used.has(code)) {
      let n = 3;
      while (used.has("T" + n)) n++;
      code = "T" + n;
    }
    a.code = code;
    used.add(code);
  });
}

// 流水編號：代碼 + 兩位數月份 + 當月流水號，例如 T1 + 09 + 01 = T10901。
// 流水號依「帳戶代碼＋年月」各自累計（超過 99 筆時會變成三位數）。
// 編號一旦編上就固定不變：改帳戶、改日期、改帳戶代碼、刪除其他筆都不會重編；
// 刪掉的號碼也不會再發給新的流水（noCounters 記住每個代碼＋年月發到第幾號）。
function assignFinanceNumbers(f) {
  assignAccountCodes(f);
  syncTransferPairs(f, autoJudgeImported(f));
  const codes = Object.fromEntries(f.accounts.filter(a => a.code).map(a => [a.id, a.code]));
  const pending = f.ledger.filter(e => !e.no && !e.autoMirror && codes[e.accountId] && e.date);
  // 每次存檔都先記下目前發到第幾號，之後刪掉最後一筆也不會被新流水拿去用
  const counters = f.noCounters = f.noCounters || {};
  const key = (code, date) => `${code}|${date.slice(0, 7)}`;
  const used = new Set();
  f.ledger.forEach(e => {
    if (!e.no) return;
    used.add(e.no);
    const code = codes[e.accountId];
    if (!code || !e.date || !e.no.startsWith(code + e.date.slice(5, 7))) return;   // 換過帳戶或月份的舊編號不算進累計
    const seq = Number(e.no.slice(code.length + 2)) || 0;
    const k = key(code, e.date);
    counters[k] = Math.max(counters[k] || 0, seq);
  });
  if (!pending.length) return syncInvoicePayments(f);
  pending.sort((a, b) => a.date.localeCompare(b.date) || (a.seq || 0) - (b.seq || 0)).forEach(e => {
    const code = codes[e.accountId], k = key(code, e.date);
    let seq = counters[k] || 0, no;
    do { seq++; no = code + e.date.slice(5, 7) + String(seq).padStart(2, "0"); } while (used.has(no));
    counters[k] = seq;
    used.add(no);
    e.no = no;
  });
  syncInvoicePayments(f);
}

// 發票的支出單號、付款方式跟著連結的流水走（支出單號就是流水編號，以流水所在月份編碼）。
// 第一次連結時先記下原本的內容（prePay），全部取消連結時還原。付不足額（例如先付訂金）時，付款方式顯示「部分總額」。
// 發票日期和付款日期由使用者自己填，不會被流水改掉。
function syncInvoicePayments(f) {
  syncSplitLinks(f);
  autoLinkByExpenseNo(f);
  autoLinkAutoDebit(f);
  const pays = {};
  finLedgerLinks(f).forEach(l => { (pays[l.invoiceId] = pays[l.invoiceId] || []).push(l); });
  syncLinkedVendorsAndCategories(f);
  syncLinkedContent(f);
  f.invoices.forEach(inv => {
    const list = pays[inv.id];
    if (!list) {
      // 全部取消連結：還原連結前的內容；但使用者手動改過的付款方式保留
      if (inv.prePay) { Object.assign(inv, inv.prePay, inv.payMethodManual ? { payMethod: inv.payMethod } : {}); delete inv.prePay; }
      delete inv.payMethodManual;
      return;
    }
    if (!inv.prePay) inv.prePay = { expenseNo: inv.expenseNo || "", payMethod: inv.payMethod || "" };
    list.sort((a, b) => a.date.localeCompare(b.date));
    // 舊版會把付款日期改成流水日期；還原成連結前填的（只做一次）
    if ("payDate" in inv.prePay) {
      if (inv.payDate === list[list.length - 1].date) inv.payDate = inv.prePay.payDate;
      delete inv.prePay.payDate;
    }
    inv.expenseNo = [...new Set(list.map(p => p.no).filter(Boolean))].join("、");
    if (inv.kind !== "purchase" || inv.payMethodManual) return;   // 使用者手動改過付款方式，就不自動改
    const paid = list.reduce((s, p) => s + p.amount, 0);
    const before = inv.prePay.payMethod;
    inv.payMethod = paid < inv.total ? "部分總額" : (!before || before === "未付" || before === "部分總額" ? "轉帳" : before);
  });
}

// 流水核對到發票時，流水的「內容」帶入發票的品項（多張發票用「、」接起來）。
// contentFromInv 記住上次帶入的文字：內容空白或還是上次帶入的那段才更新；使用者自己改過內容就不動。
// 全部取消核對時，內容如果還是帶入的那段就清掉。
function syncLinkedContent(f) {
  const invById = Object.fromEntries(f.invoices.map(i => [i.id, i]));
  f.ledger.forEach(e => {
    if (e.transferGroup) return;
    const names = [];
    (e.allocations || []).forEach(a => {
      const inv = invById[a.invoiceId];
      if (!inv) return;
      const items = (inv.items || []).map(it => String(it.name || "").trim()).filter(Boolean);
      (items.length ? items : [inv.category || inv.number || ""].filter(Boolean)).forEach(n => { if (!names.includes(n)) names.push(n); });
    });
    let text = names.join("、");
    if (text.length > 80) text = text.slice(0, 79) + "…";
    const cur = e.content || "";
    const untouched = !cur || cur === e.contentFromInv;
    if (!untouched) return;
    if (text) { e.content = text; e.contentFromInv = text; }
    else if (e.contentFromInv !== undefined) { if (cur === e.contentFromInv) e.content = ""; delete e.contentFromInv; }
  });
}

// 拆分明細：
// 1. 明細編號 = 流水編號-序號（例如 T10932-1），編上就固定，刪掉中間一筆也不會重編、不會再發出去（splitSeq 記到第幾號）
// 2. 明細有填發票號碼，而且發票明細剛好有一張同號碼的（支出對進項、收入對銷項）就自動對應；
//    號碼改了或發票刪了就解除，之後登錄了同號碼的發票也會自動對上
function finNormInvNo(s) { return String(s || "").toUpperCase().replace(/[\s-]/g, ""); }
// 統一發票號碼的寫法：兩個英文字＋8 碼數字一律存成大寫、中間不加「-」（AB-12345678 → AB12345678）；其他寫法（收據號碼等）照原樣
function finFmtInvNo(s) { const v = String(s || "").trim(); return /^[A-Za-z]{2}[\s-]?\d{8}$/.test(v) ? v.replace(/[\s-]/g, "").toUpperCase() : v; }
function syncSplitLinks(f) {
  // 一次性整理：已存的統一發票號碼和拆分明細號碼去掉中間的「-」
  if (!f.invNoFmtV1) {
    f.invoices.forEach(i => { if (i.number) i.number = finFmtInvNo(i.number); });
    f.ledger.forEach(e => (e.splits || []).forEach(x => { if (x.number) x.number = finFmtInvNo(x.number); }));
    f.invNoFmtV1 = true;
  }
  const invById = Object.fromEntries(f.invoices.map(i => [i.id, i]));
  const byNo = {};
  f.invoices.forEach(i => { const k = finNormInvNo(i.number); if (k) (byNo[`${i.kind}|${k}`] = byNo[`${i.kind}|${k}`] || []).push(i); });
  f.ledger.forEach(e => {
    const splits = e.splits || [];
    if (!splits.length) return;
    if (e.no) {
      const seqOf = x => x.no && x.no.startsWith(e.no + "-") ? Number(x.no.slice(e.no.length + 1)) || 0 : 0;
      let max = splits.reduce((m, x) => Math.max(m, seqOf(x)), e.splitSeq || 0);
      splits.forEach(x => { if (!seqOf(x)) x.no = `${e.no}-${++max}`; });
      e.splitSeq = max;
    }
    const kind = e.type === "income" ? "sales" : "purchase";
    // 一次性補正：之前在發票明細改了類別，對應的拆分明細沒跟著改；以發票的類別、廠商、日期為準補一次
    if (!f.splitSyncedV1) splits.forEach(x => {
      const inv = x.invoiceId && invById[x.invoiceId];
      if (!inv) return;
      if (inv.category) x.category = inv.category;
      if (inv.vendor && !x.vendor) x.vendor = inv.vendor;
      if (inv.date && !x.date) x.date = inv.date;
    });
    splits.forEach(x => {
      const k = finNormInvNo(x.number);
      const cur = x.invoiceId && invById[x.invoiceId];
      if (cur && k && cur.kind === kind && finNormInvNo(cur.number) === k) {
        if (cur.number && x.number !== cur.number) x.number = cur.number;   // 號碼寫法跟發票明細一致（例如去掉中間的 -）
        return;
      }
      delete x.invoiceId;
      const cands = k && !e.transferGroup ? byNo[`${kind}|${k}`] || [] : [];
      if (cands.length === 1) { x.invoiceId = cands[0].id; if (cands[0].number) x.number = cands[0].number; }
    });
  });
  f.splitSyncedV1 = true;
}
// 發票的「支出單號」填了流水編號（例如 T10955），就自動連到那筆流水，不用手動核對。
// 一筆匯款付很多張發票時，明細都記在發票明細，流水帳只要一筆。
// - 只處理還沒連結任何流水的發票；支出對進項、收入對銷項；內部轉帳、不支出的不連
// - 分配金額 = 發票金額和流水還沒交代的金額取小的；流水已經分配滿就先不連
// - 使用者把自動連上的取消掉（autoLinkedEntry 還在但連結不見了），就記住不再自動連（autoLinkSkip），
//   之後支出單號改成別的編號才會再自動連
function autoLinkByExpenseNo(f) {
  const byNo = {};
  f.ledger.forEach(e => { if (e.no) byNo[e.no.toUpperCase()] = e; });
  const linked = new Set();
  f.ledger.forEach(e => (e.allocations || []).forEach(a => linked.add(`${a.invoiceId}|${e.id}`)));
  const anyLink = new Set(finLedgerLinks(f).map(l => l.invoiceId));
  f.invoices.forEach(inv => {
    if (inv.autoLinkedEntry && !linked.has(`${inv.id}|${inv.autoLinkedEntry}`)) {
      const prev = f.ledger.find(e => e.id === inv.autoLinkedEntry);
      inv.autoLinkSkip = prev && prev.no ? prev.no.toUpperCase() : String(inv.expenseNo || "").trim().toUpperCase();
      delete inv.autoLinkedEntry;
    }
  });
  f.invoices.forEach(inv => {
    if (anyLink.has(inv.id) || inv.payMethod === "不支出") return;
    // 連結過流水的發票，支出單號是系統帶入的流水編號；使用者自己填的記在 prePay，以那個為準
    const key = String((inv.prePay ? inv.prePay.expenseNo : inv.expenseNo) || "").trim().toUpperCase();
    if (!key) return;
    if (inv.autoLinkSkip && inv.autoLinkSkip !== key) delete inv.autoLinkSkip;
    if (inv.autoLinkSkip === key) return;
    const e = byNo[key];
    if (!e || e.transferGroup || e.noMatch || e.loanId) return;
    if ((e.type === "income" ? "sales" : "purchase") !== inv.kind) return;
    if (inv.kind === "sales" && e.clientId && e.clientId !== inv.clientId) return;   // 一筆入帳只對同一個客戶
    const room = e.amount + (e.type === "income" ? (Number(e.fee) || 0) : 0) - (e.allocations || []).reduce((s, a) => s + a.amount, 0) - (e.splits || []).reduce((s, x) => s + x.amount, 0);
    const amount = Math.min(room, inv.total);
    if (amount <= 0) return;
    e.allocations = [...(e.allocations || []), { invoiceId: inv.id, amount, auto: true, byNo: true }];
    if (inv.kind === "sales" && !e.clientId) e.clientId = inv.clientId;
    inv.autoLinkedEntry = e.id;
    anyLink.add(inv.id);
  });
}
// 付款方式「自動扣款」的進項發票：銀行會自己扣款，流水帳裡會有一筆同金額的支出。
// 找得到唯一一筆就自動連上，發票明細的「流水編號」就會顯示那筆流水的編號。
// 條件：還沒連結的發票；流水是支出、還沒核對任何發票、沒拆分、金額等於發票含稅總額、
// 扣款日期在發票日期前 10 天到後 60 天內；有好幾筆時，再用廠商名稱（收款方／內容／銀行摘要）挑，還是不只一筆就不連。
// 使用者把自動連上的取消掉，就記住那筆流水（autoDebitSkip），之後不會再自動連回去。
function autoLinkAutoDebit(f) {
  const day = iso => { const [y, m, d] = String(iso || "").split("-").map(Number); return y ? Date.UTC(y, m - 1, d) / 86400000 : NaN; };
  const shortName = s => String(s || "").replace(/[\d\s()（）\-]/g, "").replace(/股份有限公司|有限公司|公司/g, "").slice(0, 4);
  const linked = new Set();
  f.ledger.forEach(e => (e.allocations || []).forEach(a => linked.add(`${a.invoiceId}|${e.id}`)));
  // 先處理被取消的自動連結
  f.invoices.forEach(inv => {
    if (inv.autoDebitEntry && !linked.has(`${inv.id}|${inv.autoDebitEntry}`)) {
      inv.autoDebitSkip = [...new Set([...(inv.autoDebitSkip || []), inv.autoDebitEntry])];
      delete inv.autoDebitEntry;
    }
  });
  const anyLink = new Set(finLedgerLinks(f).map(l => l.invoiceId));
  const used = new Set();
  const open = f.ledger.filter(e => e.type === "expense" && !e.transferGroup && !e.noMatch && !e.loanId && !(e.allocations || []).length && !(e.splits || []).length);
  f.invoices
    .filter(inv => inv.kind === "purchase" && inv.payMethod === "自動扣款" && !anyLink.has(inv.id) && inv.total > 0)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .forEach(inv => {
      const d0 = day(inv.date);
      let cands = open.filter(e => !used.has(e.id) && e.amount === inv.total && !(inv.autoDebitSkip || []).includes(e.id)
        && (isNaN(d0) || (day(e.date) >= d0 - 10 && day(e.date) <= d0 + 60)));
      if (cands.length > 1) {
        const key = shortName(inv.vendor);
        const byName = key ? cands.filter(e => `${e.counterparty || ""} ${e.content || ""} ${e.ref || ""}`.includes(key)) : [];
        if (byName.length) cands = byName;
      }
      if (cands.length !== 1) return;
      const e = cands[0];
      e.allocations = [{ invoiceId: inv.id, amount: inv.total, auto: true, byAutoDebit: true }];
      inv.autoDebitEntry = e.id;
      used.add(e.id);
      anyLink.add(inv.id);
    });
}
// 流水連到發票的每一筆：整筆核對（allocations）和拆分明細對應的發票（拆分的用明細編號）
function finLedgerLinks(f) {
  const out = [];
  f.ledger.forEach(e => {
    (e.allocations || []).forEach(a => out.push({ invoiceId: a.invoiceId, entryId: e.id, no: e.no || "", accountId: e.accountId, date: e.date, amount: a.amount, auto: !!a.auto }));
    (e.splits || []).forEach(x => { if (x.invoiceId) out.push({ invoiceId: x.invoiceId, entryId: e.id, splitId: x.id || "", no: x.no || e.no || "", accountId: e.accountId, date: e.date, amount: x.amount, auto: true }); });
  });
  return out;
}

// 已對到帳的支出流水和進項發票：廠商（流水的收款方 ↔ 發票的開立公司）和類別，一方空白就帶入另一方。
// 兩邊都有但不同時不在這裡改：廠商維持原樣，類別由畫面跳出提示讓使用者選。
function syncLinkedVendorsAndCategories(f) {
  const invById = Object.fromEntries(f.invoices.map(i => [i.id, i]));
  f.ledger.forEach(e => {
    if (e.type !== "expense" || e.category === FIN_TRANSFER_LABEL || e.transferGroup) return;
    const invs = (e.allocations || []).map(a => invById[a.invoiceId]).filter(i => i && i.kind === "purchase");
    if (!invs.length) return;
    const only = (key) => { const v = [...new Set(invs.map(i => i[key]).filter(Boolean))]; return v.length === 1 ? v[0] : ""; };
    // 一筆流水付多張不同廠商的發票（例如員工代墊一次報帳）時，流水的收款方不一定是廠商，所以只在單一廠商時帶入
    if (!e.counterparty && only("vendor")) e.counterparty = only("vendor");
    if (invs.length === 1 && !invs[0].vendor && e.counterparty) invs[0].vendor = e.counterparty;
    if (!e.category && only("category")) e.category = only("category");
    if (e.category) invs.forEach(i => { if (!i.category) i.category = e.category; });
  });
  // 應收帳款 ↔ 流水帳：收入流水核對上銷項發票時，一律以應收帳款的客戶名稱（去掉統編）為準，覆蓋流水的收款方。
  // 只有發票還沒填客戶時，才反過來用流水的收款方帶入發票。一筆流水連到多個不同客戶時，流水本身的收款方不動（避免帶錯）
  const stripTaxId = name => String(name || "").replace(/[\s(（]*\d{8}[)）]?/g, " ").replace(/\s+/g, " ").trim();
  const custOf = i => i && i.kind === "sales" ? stripTaxId(i.customer || (i.clientId && typeof clientName === "function" ? clientName(i.clientId) : "")) : "";
  f.ledger.forEach(e => {
    if (e.type !== "income") return;
    const allocInvs = (e.allocations || []).map(a => invById[a.invoiceId]).filter(i => i && i.kind === "sales");
    allocInvs.forEach(i => { if (!custOf(i) && stripTaxId(e.counterparty)) i.customer = stripTaxId(e.counterparty); });
    const names = [...new Set(allocInvs.map(custOf).filter(Boolean))];
    if (names.length === 1) e.counterparty = names[0];
    (e.splits || []).forEach(x => {
      const i = x.invoiceId && invById[x.invoiceId];
      if (!i || i.kind !== "sales") return;
      const own = stripTaxId(x.payee || x.vendor || e.counterparty);
      if (!custOf(i) && own) i.customer = own;
      if (custOf(i)) x.payee = custOf(i);
    });
  });
  // 拆分明細對應的發票：發票空白的廠商、類別、專案由明細帶入
  f.ledger.forEach(e => (e.splits || []).forEach(x => {
    const inv = x.invoiceId && invById[x.invoiceId];
    if (!inv) return;
    const category = x.category || (e.transferGroup ? "" : e.category);
    if (!inv.vendor && x.vendor) inv.vendor = x.vendor;
    if (!inv.category && category && category !== FIN_TRANSFER_LABEL) inv.category = category;
    if (!inv.project && x.project) inv.project = x.project;
  }));
}

function loadDB() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    const fresh = ensureFinanceData(JSON.parse(JSON.stringify(DEFAULT_DB)));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    return fresh;
  }
  const parsed = JSON.parse(raw);
  if (!parsed.serialUnits) parsed.serialUnits = [];
  ensureFinanceData(parsed);
  // 補上新增的預設料號（依 Material 料號比對，不覆蓋既有資料），並補上舊料號缺少的所屬客戶
  DEFAULT_DB.products.forEach(defaultProduct => {
    const existing = parsed.products.find(p => p.sku === defaultProduct.sku);
    if (!existing) {
      parsed.products.push({ ...defaultProduct });
    } else if (!existing.clientId && defaultProduct.clientId) {
      existing.clientId = defaultProduct.clientId;
    }
  });
  // 補上預設的客戶 LOGO（只在客戶尚未自行設定 LOGO 時才補，不會覆蓋使用者已上傳的 LOGO）
  DEFAULT_DB.clients.forEach(defaultClient => {
    const existing = parsed.clients.find(c => c.id === defaultClient.id);
    if (existing && !existing.logoUrl && defaultClient.logoUrl) {
      existing.logoUrl = defaultClient.logoUrl;
    }
  });
  return parsed;
}

function saveDB(db) {
  if (db.finance) assignFinanceNumbers(db.finance);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function resetDB() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_DB));
}
