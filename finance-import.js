// ============================================================
// 發票匯入（發票明細＝進項、應收帳款＝銷項）：從 Excel／CSV 檔案或直接貼上表格
// 流程：讀入表格 → 自動對應欄位（可手動調整）→ 預覽並檢查 → 勾選匯入 → 可復原這次匯入
// 讀檔、日期、金額解析沿用 finance-bank.js 的 finReadImportFile、finParseCSVText、finParseDateCell、finParseAmountCell
// ============================================================

// 欄位順序也是自動對應的順序：先對應比較特定的（例如「付款日期」「憑證類別」），通用的關鍵字（日期、類別）才不會對錯欄
const FIN_INV_IMPORT_FIELDS = {
  purchase: [
    { key: "voucher", label: "憑證類別", kw: ["憑證類別", "憑證"] },
    { key: "payDate", label: "付款日期", kw: ["付款日期", "付款日"] },
    { key: "expenseNo", label: "支出單號", kw: ["支出單號", "單號", "匯款編號"] },
    { key: "date", label: "發票日期", required: true, kw: ["發票日期", "開立日期", "日期", "date"] },
    { key: "number", label: "發票/收據號碼", kw: ["發票/收據號碼", "發票號碼", "收據號碼", "號碼"] },
    { key: "vendor", label: "開立公司（廠商）", kw: ["開立公司", "廠商", "賣方", "公司"] },
    { key: "category", label: "類別", kw: ["支出項目", "支出類別", "類別"] },
    { key: "item", label: "品項", kw: ["品項", "品名", "明細"] },
    { key: "amount", label: "未稅額", kw: ["未稅", "銷售額", "金額"] },
    { key: "tax", label: "稅額", kw: ["稅額", "營業稅"] },
    { key: "total", label: "含稅額", kw: ["含稅", "總計", "總額", "合計"] },
    { key: "payMethod", label: "付款方式", kw: ["付款方式"] },
    { key: "payee", label: "收款方", kw: ["收款方", "收款人"] },
    { key: "project", label: "專案/工程", kw: ["專案", "工程"] },
    { key: "note", label: "備註", kw: ["備註", "說明"] },
  ],
  sales: [
    { key: "voucher", label: "憑證類別", kw: ["憑證類別", "憑證"] },
    { key: "date", label: "發票日期", required: true, kw: ["發票日期", "開立日期", "日期", "date"] },
    { key: "number", label: "發票號碼", required: true, kw: ["發票號碼", "號碼"] },
    { key: "client", label: "客戶", required: true, kw: ["客戶", "買方", "買受人", "公司"] },
    { key: "item", label: "品項", kw: ["品項", "品名", "明細"] },
    { key: "amount", label: "未稅額", kw: ["未稅", "銷售額", "金額"] },
    { key: "tax", label: "稅額", kw: ["稅額", "營業稅"] },
    { key: "total", label: "含稅額", kw: ["含稅", "總計", "總額", "合計"] },
    { key: "note", label: "備註", kw: ["備註", "說明"] },
  ],
};
const FIN_INV_IMPORT_SYNONYMS = {
  voucher: { "三聯式": "三聯式發票", "二聯式": "二聯式發票", "電子": "電子發票", "統一": "統一發票" },
  payMethod: { "匯款": "轉帳", "ATM": "轉帳", "付現": "現金", "扣款": "自動扣款" },
};

function finInvImportNewState() {
  return { open: false, rows: [], headerRow: 0, map: {}, include: {}, fileName: "", error: "", loading: false, paste: "", done: "", lastBatch: null };
}
const finInvImportStates = { purchase: finInvImportNewState(), sales: finInvImportNewState() };

function finInvImportGuessHeader(rows, mode) {
  const words = FIN_INV_IMPORT_FIELDS[mode].flatMap(f => f.kw);
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const hits = rows[i].filter(c => { const t = String(c).trim().toLowerCase(); return t && words.some(w => t.includes(w.toLowerCase())); }).length;
    if (hits >= 2) return i;
  }
  return 0;
}
// 先找標題完全相同的，再找包含關鍵字的；已對應過的欄不再重複使用
function finInvImportGuessMap(headers, mode) {
  const map = {}, used = new Set();
  const norm = s => String(s || "").replace(/\s+/g, "").toLowerCase();
  const hs = headers.map(norm);
  FIN_INV_IMPORT_FIELDS[mode].forEach(f => {
    const kws = f.kw.map(norm);
    let idx = hs.findIndex((h, i) => !used.has(i) && kws.includes(h));
    if (idx < 0) idx = hs.findIndex((h, i) => !used.has(i) && h && kws.some(k => h.includes(k)));
    if (idx >= 0) { map[f.key] = idx; used.add(idx); }
  });
  return map;
}
function finInvNormNo(s) { return String(s || "").toUpperCase().replace(/[\s-]/g, ""); }

// 把每一列轉成發票資料，並標出錯誤／警告／重複
function finInvImportParse(st, mode) {
  const rows = st.rows.slice(st.headerRow + 1);
  const get = (r, key) => (st.map[key] === undefined || st.map[key] < 0 ? "" : r[st.map[key]] ?? "");
  const txt = (r, key) => String(get(r, key) ?? "").trim();
  const existing = new Set(db.finance.invoices.filter(i => i.kind === mode && i.number).map(i => `${finInvNormNo(i.number)}|${mode === "purchase" ? i.vendor || "" : ""}`));
  const seen = {};
  return rows.map((r, idx) => {
    const errors = [], warns = [];
    const date = finParseDateCell(get(r, "date"));
    if (!date) errors.push("發票日期無法辨識");
    let amount = finParseAmountCell(get(r, "amount")), tax = finParseAmountCell(get(r, "tax")), total = finParseAmountCell(get(r, "total"));
    if (amount === null && total !== null) {
      if (tax !== null) amount = total - tax;
      else { amount = total; tax = 0; warns.push("只有含稅額，視為未稅額、稅額 0"); }
    }
    if (amount !== null && tax === null) {
      if (total !== null) tax = total - amount;
      else { tax = Math.round(amount * FIN_TAX_RATE); warns.push("稅額依 5% 自動計算"); }
    }
    if (amount === null) errors.push("缺少金額");
    else {
      if ([amount, tax].some(n => !Number.isInteger(n))) { amount = Math.round(amount); tax = Math.round(tax); warns.push("金額有小數，已四捨五入"); }
      if (amount <= 0) errors.push("未稅額要大於 0");
      if (tax < 0) errors.push("稅額不能是負數");
      if (total !== null && Math.round(total) !== amount + tax) errors.push(`未稅 ${finMoney(amount)}＋稅額 ${finMoney(tax)} 不等於含稅 ${finMoney(total)}`);
    }
    const number = txt(r, "number");
    let voucher = txt(r, "voucher");
    voucher = FIN_INV_IMPORT_SYNONYMS.voucher[voucher] || voucher || FIN_VOUCHER_TYPES[0];
    const p = { idx, date, number, voucher, amount, tax, total: amount !== null ? amount + tax : null, item: txt(r, "item"), note: txt(r, "note"), errors, warns };
    if (mode === "purchase") {
      p.vendor = finCanonicalVendor(txt(r, "vendor"));
      p.category = txt(r, "category");
      p.project = txt(r, "project");
      p.payee = txt(r, "payee");
      p.expenseNo = txt(r, "expenseNo");
      let pm = txt(r, "payMethod");
      pm = FIN_INV_IMPORT_SYNONYMS.payMethod[pm] || pm || FIN_PAY_UNPAID;
      p.payMethod = pm;
      const payDateRaw = get(r, "payDate");
      p.payDate = String(payDateRaw ?? "").trim() ? finParseDateCell(payDateRaw) || "" : "";
      if (String(payDateRaw ?? "").trim() && !p.payDate) warns.push("付款日期無法辨識，已留空");
      if (!number) warns.push("沒有發票號碼");
      if (!p.vendor) warns.push("沒有開立公司");
      if (p.category && !FIN_EXPENSE_CATEGORIES.includes(p.category)) warns.push(`類別「${p.category}」不在清單裡`);
      if (!FIN_PAY_METHODS.includes(pm)) warns.push(`付款方式「${pm}」不在選項裡`);
    } else {
      const name = txt(r, "client");
      const short = finShortName(name);
      const client = finClients().find(c => c.name === name) || finClients().find(c => short && (finShortName(c.name).includes(short) || short.includes(finShortName(c.name))));
      p.clientName = name;
      p.clientId = client ? client.id : "";
      if (!name) errors.push("沒有客戶");
      else if (!client) errors.push(`找不到客戶「${name}」，請先到總覽建立`);
      if (!number) errors.push("銷項發票需要發票號碼");
    }
    // 重複：系統裡已有同號碼（進項還要同廠商），或檔案裡前面已出現過
    const key = `${finInvNormNo(number)}|${mode === "purchase" ? p.vendor : ""}`;
    p.duplicate = number ? (existing.has(key) ? "系統裡已有這張發票" : seen[key] ? "檔案裡重複出現" : "") : "";
    if (number) seen[key] = true;
    p.status = errors.length ? "error" : p.duplicate ? "dup" : warns.length ? "warn" : "ok";
    return p;
  }).filter(p => st.rows[st.headerRow + 1 + p.idx].some(c => String(c).trim() !== ""));
}
function finInvImportIncluded(st, p) { return p.status !== "error" && (st.include[p.idx] !== undefined ? st.include[p.idx] : p.status !== "dup"); }

function finRenderInvImport(mode) {
  const st = finInvImportStates[mode];
  const fields = FIN_INV_IMPORT_FIELDS[mode];
  const isSales = mode === "sales";
  const headers = (st.rows[st.headerRow] || []).map(c => String(c).trim());
  const colLabel = i => `${String.fromCharCode(65 + (i % 26))}${i >= 26 ? Math.floor(i / 26) : ""}`;
  const parsed = st.rows.length ? finInvImportParse(st, mode) : [];
  const chosen = parsed.filter(p => finInvImportIncluded(st, p));
  const count = s => parsed.filter(p => p.status === s).length;
  const badge = p => ({ ok: `<span class="text-emerald-600">可匯入</span>`, warn: `<span class="text-amber-600">可匯入（有提醒）</span>`, dup: `<span class="text-slate-500">${finEsc(p.duplicate)}</span>`, error: `<span class="text-rose-600">無法匯入</span>` }[p.status]);
  const missingRequired = fields.filter(f => f.required && (st.map[f.key] === undefined || st.map[f.key] < 0));
  return `
  <div class="bg-white rounded-xl shadow-sm ${st.open ? "p-6" : "px-6 py-3"} mb-6">
    <button type="button" id="ii-toggle" class="w-full flex items-center justify-between text-left font-semibold text-sm text-slate-700 ${st.open ? "mb-3" : ""}" aria-expanded="${st.open}">
      <span>⬆ 匯入${isSales ? "銷項" : ""}發票（Excel／CSV／直接貼上）</span>
      <span class="text-xs font-normal text-slate-500">${st.open ? "▾ 收起" : "▸ 展開"}</span>
    </button>
    ${st.lastBatch ? `<div class="flex flex-wrap items-center gap-3 text-sm bg-emerald-50 text-emerald-800 rounded-lg px-3 py-2 ${st.open ? "mb-3" : "mt-2"}"><span>${finEsc(st.lastBatch.label)}</span><button id="ii-undo" class="text-xs text-rose-600 hover:underline">復原這次匯入</button></div>` : ""}
    ${st.open ? `
    <p class="text-xs text-slate-500 mb-3">第一列放標題，系統會依標題自動對應欄位（可在下方調整）。可以對應的欄位：${fields.map(f => f.required ? `<b>${f.label}</b>` : f.label).join("、")}（粗體為必填）。
      <button id="ii-template" class="text-blue-600 hover:underline ml-1">下載範本 CSV</button></p>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-3">
      <div>
        <label class="text-xs text-slate-500">選擇檔案（.xlsx、.xls、.csv）</label>
        <input id="ii-file" type="file" accept=".csv,.txt,.xlsx,.xls" class="w-full text-sm mt-1"/>
        ${st.fileName ? `<p class="text-xs text-slate-500 mt-1">目前：${finEsc(st.fileName)}</p>` : ""}
      </div>
      <div>
        <label class="text-xs text-slate-500">或從 Excel 複製（含標題列）貼在這裡</label>
        <textarea id="ii-paste" rows="3" class="w-full border rounded-lg px-3 py-2 text-xs mt-1 font-mono" placeholder="在 Excel 選取表格 → 複製 → 貼上">${finEsc(st.paste)}</textarea>
        <button id="ii-paste-btn" class="border rounded-lg px-3 py-1 text-xs hover:bg-slate-100 mt-1">讀取貼上的內容</button>
      </div>
    </div>
    ${st.loading ? `<p class="text-sm text-slate-500">讀取中…</p>` : ""}
    ${st.error ? `<p class="text-sm text-rose-600 mb-2">${finEsc(st.error)}</p>` : ""}
    ${st.done ? `<p class="text-sm text-emerald-700 mb-2">${finEsc(st.done)}</p>` : ""}
    ${st.rows.length ? `
      <div class="border rounded-lg p-3 mb-3">
        <div class="flex flex-wrap items-end gap-3 mb-2">
          <div><label class="text-xs text-slate-500">標題在第幾列</label>
            <select id="ii-header" class="block border rounded-lg px-2 py-1 text-sm mt-1">${st.rows.slice(0, 20).map((r, i) => `<option value="${i}" ${i === st.headerRow ? "selected" : ""}>第 ${i + 1} 列：${finEsc(r.filter(c => String(c).trim()).slice(0, 4).join("、").slice(0, 40))}</option>`).join("")}</select></div>
        </div>
        <p class="text-xs text-slate-500 mb-1">欄位對應</p>
        <div class="grid grid-cols-2 md:grid-cols-5 gap-2">
          ${fields.map(f => `
            <div><label class="text-[11px] ${f.required ? "text-slate-700 font-semibold" : "text-slate-500"}">${f.label}${f.required ? "＊" : ""}</label>
              <select data-ii-field="${f.key}" class="ii-map w-full border rounded px-2 py-1 text-xs mt-0.5"><option value="-1">（不使用）</option>${headers.map((h, i) => `<option value="${i}" ${st.map[f.key] === i ? "selected" : ""}>${colLabel(i)}：${finEsc(h || "（空白）")}</option>`).join("")}</select></div>`).join("")}
        </div>
      </div>
      ${missingRequired.length ? `<p class="text-sm text-rose-600 mb-2">請先對應必填欄位：${missingRequired.map(f => f.label).join("、")}</p>` : `
      <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
        <p class="text-sm text-slate-600">共 ${parsed.length} 列：可匯入 ${count("ok") + count("warn")}（其中有提醒 ${count("warn")}）、重複 ${count("dup")}、無法匯入 ${count("error")}。已勾選 <b>${chosen.length}</b> 筆，含稅合計 <b>${finMoney(chosen.reduce((s, p) => s + (p.total || 0), 0))}</b></p>
        <div class="flex gap-2">
          <button id="ii-cancel" class="border rounded-lg px-3 py-1.5 text-sm hover:bg-slate-100">清除</button>
          <button id="ii-go" class="bg-slate-800 text-white rounded-lg px-4 py-1.5 text-sm font-medium hover:bg-slate-700 ${chosen.length ? "" : "opacity-50"}" ${chosen.length ? "" : "disabled"}>匯入勾選的 ${chosen.length} 筆</button>
        </div>
      </div>
      <div class="border rounded-lg overflow-auto" style="max-height: 50vh">
        <table class="w-full text-xs">
          <thead class="text-slate-600 text-left"><tr class="whitespace-nowrap">${["", "列", "狀態", "日期", "號碼", isSales ? "客戶" : "廠商", ...(isSales ? [] : ["類別"]), "品項", "未稅", "稅額", "含稅", ...(isSales ? [] : ["付款方式"]), "說明"].map((h, i) => `<th class="px-2 py-1.5 sticky top-0 bg-slate-100 ${[8, 9, 10].includes(i + (isSales ? 1 : 0)) ? "text-right" : ""}">${h}</th>`).join("")}</tr></thead>
          <tbody>
            ${parsed.slice(0, 300).map(p => `
              <tr class="border-t ${p.status === "error" ? "bg-rose-50/60" : p.status === "dup" ? "bg-slate-50 text-slate-500" : ""}">
                <td class="px-2 py-1"><input type="checkbox" class="ii-inc" data-idx="${p.idx}" ${finInvImportIncluded(st, p) ? "checked" : ""} ${p.status === "error" ? "disabled" : ""}/></td>
                <td class="px-2 py-1 text-slate-400">${st.headerRow + 2 + p.idx}</td>
                <td class="px-2 py-1 whitespace-nowrap">${badge(p)}</td>
                <td class="px-2 py-1 whitespace-nowrap">${finEsc(p.date || "")}</td>
                <td class="px-2 py-1 font-mono whitespace-nowrap">${finEsc(p.number) || "-"}</td>
                <td class="px-2 py-1">${finEsc(isSales ? p.clientName : p.vendor) || "-"}</td>
                ${isSales ? "" : `<td class="px-2 py-1 whitespace-nowrap">${finEsc(p.category) || "-"}</td>`}
                <td class="px-2 py-1">${finEsc(p.item) || "-"}</td>
                <td class="px-2 py-1 text-right whitespace-nowrap">${p.amount !== null ? finMoney(p.amount) : "-"}</td>
                <td class="px-2 py-1 text-right whitespace-nowrap">${p.tax !== null ? finMoney(p.tax) : "-"}</td>
                <td class="px-2 py-1 text-right whitespace-nowrap font-semibold">${p.total !== null ? finMoney(p.total) : "-"}</td>
                ${isSales ? "" : `<td class="px-2 py-1 whitespace-nowrap">${finEsc(p.payMethod)}</td>`}
                <td class="px-2 py-1 ${p.errors.length ? "text-rose-600" : "text-amber-700"}">${finEsc([...p.errors, ...p.warns].join("；"))}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
      ${parsed.length > 300 ? `<p class="text-xs text-slate-400 mt-1">畫面只顯示前 300 列，其餘依同樣規則處理。</p>` : ""}`}
    ` : ""}` : ""}
  </div>`;
}

function finBindInvImport(mode) {
  const st = finInvImportStates[mode];
  const $ = id => document.getElementById(id);
  const isSales = mode === "sales";
  $("ii-toggle").onclick = () => { st.open = !st.open; finRenderKeepScroll(); };
  const load = rows => {
    st.rows = rows;
    st.error = rows.length ? "" : "沒有讀到任何資料";
    st.headerRow = finInvImportGuessHeader(rows, mode);
    st.map = rows.length ? finInvImportGuessMap(rows[st.headerRow].map(c => String(c).trim()), mode) : {};
    st.include = {};
    st.done = "";
  };
  $("ii-undo")?.addEventListener("click", () => {
    const b = st.lastBatch;
    const linkedIds = new Set(db.finance.ledger.flatMap(e => (e.allocations || []).map(a => a.invoiceId)));
    const mine = db.finance.invoices.filter(i => i.importBatch === b.id);
    const removable = mine.filter(i => !linkedIds.has(i.id));
    appConfirm(`確定要復原這次匯入，刪除 ${removable.length} 張發票嗎？${mine.length > removable.length ? `\n其中 ${mine.length - removable.length} 張已經連結流水，會保留。` : ""}`, () => {
      const ids = new Set(removable.map(i => i.id));
      db.finance.invoices = db.finance.invoices.filter(i => !ids.has(i.id));
      st.lastBatch = null;
      st.done = `已復原，刪除 ${ids.size} 張發票。`;
      finSave();
    }, { okLabel: "復原", danger: true });
  });
  if (!st.open) return;
  $("ii-template").onclick = () => {
    const fields = FIN_INV_IMPORT_FIELDS[mode];
    const sample = isSales
      ? { date: todayISO(), number: "AB12345678", client: finClients()[0]?.name || "客戶名稱", item: "工程款", amount: 100000, tax: 5000, total: 105000, voucher: "電子發票", note: "" }
      : { date: todayISO(), number: "FH65914911", vendor: "和運汽車 80542365", category: "租賃車輛租金", item: "RFK-7997 (28/36)", amount: 22762, tax: 1138, total: 23900, voucher: "電子發票", payMethod: "自動扣款", payDate: "", expenseNo: "", payee: "", project: "", note: "" };
    // 範本照一般登錄的順序排，不照自動對應的順序
    const order = isSales ? ["date", "number", "client", "item", "amount", "tax", "total", "voucher", "note"] : ["project", "date", "category", "item", "amount", "tax", "total", "voucher", "number", "payMethod", "payDate", "expenseNo", "payee", "vendor", "note"];
    const byKey = Object.fromEntries(fields.map(f => [f.key, f]));
    finDownloadCSV(isSales ? "銷項發票匯入範本" : "進項發票匯入範本", [order.map(k => byKey[k].label), order.map(k => sample[k] ?? "")]);
  };
  $("ii-file").onchange = async () => {
    const file = $("ii-file").files[0];
    if (!file) return;
    st.loading = true; st.error = ""; st.fileName = file.name; st.paste = ""; finRenderKeepScroll();
    try { load(await finReadImportFile(file)); }
    catch (err) { st.rows = []; st.error = `讀取失敗：${err.message}`; }
    st.loading = false;
    finRenderKeepScroll();
  };
  $("ii-paste").oninput = () => { st.paste = $("ii-paste").value; };
  $("ii-paste-btn").onclick = () => {
    st.paste = $("ii-paste").value;
    if (!st.paste.trim()) { st.error = "請先貼上表格內容"; return finRenderKeepScroll(); }
    st.fileName = "";
    load(finParseCSVText(st.paste));
    finRenderKeepScroll();
  };
  $("ii-header")?.addEventListener("change", () => {
    st.headerRow = Number($("ii-header").value);
    st.map = finInvImportGuessMap(st.rows[st.headerRow].map(c => String(c).trim()), mode);
    st.include = {};
    finRenderKeepScroll();
  });
  document.querySelectorAll(".ii-map").forEach(sel => {
    sel.onchange = () => {
      const v = Number(sel.value);
      // 同一欄只能對應一個欄位：選了別的欄位已在用的，原本那個改成不使用
      Object.keys(st.map).forEach(k => { if (st.map[k] === v && k !== sel.dataset.iiField) delete st.map[k]; });
      if (v < 0) delete st.map[sel.dataset.iiField]; else st.map[sel.dataset.iiField] = v;
      st.include = {};
      finRenderKeepScroll();
    };
  });
  document.querySelectorAll(".ii-inc").forEach(cb => { cb.onchange = () => { st.include[cb.dataset.idx] = cb.checked; finRenderKeepScroll(); }; });
  $("ii-cancel")?.addEventListener("click", () => { Object.assign(st, { rows: [], map: {}, include: {}, fileName: "", paste: "", error: "", done: "" }); finRenderKeepScroll(); });
  $("ii-go")?.addEventListener("click", () => {
    const chosen = finInvImportParse(st, mode).filter(p => finInvImportIncluded(st, p));
    if (!chosen.length) return;
    const batch = finId("ivb");
    chosen.forEach(p => {
      const base = {
        id: finId("inv"), kind: mode, date: p.date, number: finFmtInvNo(p.number), taxType: p.tax > 0 ? "taxable" : "zero",
        items: p.item ? [{ name: p.item, qty: 1, price: p.amount, amount: p.amount }] : [],
        amount: p.amount, tax: p.tax, total: p.amount + p.tax, note: p.note, voucherType: p.voucher, importBatch: batch,
      };
      if (isSales) Object.assign(base, { clientId: p.clientId, vendor: "", category: "", project: "", payee: "", payMethod: "", payDate: "", expenseNo: "" });
      else {
        Object.assign(base, { clientId: "", vendor: p.vendor, category: p.category, project: p.project, payee: p.payee, payMethod: p.payMethod, payDate: p.payDate, expenseNo: p.expenseNo });
        if (p.vendor) finRememberVendor(p.vendor);
      }
      db.finance.invoices.push(base);
    });
    const total = chosen.reduce((s, p) => s + p.amount + p.tax, 0);
    st.lastBatch = { id: batch, label: `已匯入 ${chosen.length} 張${isSales ? "銷項" : ""}發票，含稅合計 ${finMoney(total)}（${todayISO()}）` };
    Object.assign(st, { rows: [], map: {}, include: {}, fileName: "", paste: "", error: "", done: "" });
    finSave();
  });
}

// ============================================================
// 從公司原本的帳戶紀錄貼上（一筆匯款付很多張發票）
// ============================================================
// 每列：匯款編號、日期、類別、收款方、品項、單號、發票號碼、金額（欄位解析跟拆分頁的貼上共用 finParseSplitPaste）。
// 每一列登錄成一張進項發票，支出單號填匯款編號 → 存檔時自動連到那筆流水（data.js autoLinkByExpenseNo），不用拆分。
// 「手續費」列不登錄成發票，加到流水的手續費欄：
//   - 流水金額 = 這筆匯款全部列的合計（金額含手續費）→ 流水金額扣掉手續費，手續費另外記
//   - 流水金額 = 扣掉手續費後的合計 → 只記手續費
//   - 其他情況（流水還沒建、已經有手續費、金額對不上）→ 手續費也登錄成發票（類別「手續費」），不動流水
let finAcctPaste = { open: false, text: "", year: String(new Date().getFullYear()), rows: null, msg: "", last: null };

function finAcctPastePlan(rows) {
  const norm = s => String(s || "").toUpperCase().replace(/[\s-]/g, "");
  const groups = [];
  rows.forEach(r => {
    let g = groups.find(x => x.no === r.entryNo);
    if (!g) groups.push(g = { no: r.entryNo, rows: [] });
    g.rows.push(r);
  });
  const existingByNo = {};
  db.finance.invoices.filter(i => i.kind === "purchase" && i.number).forEach(i => { existingByNo[norm(i.number)] = i; });
  const linkedIds = new Set(finLedgerLinks(db.finance).map(l => l.invoiceId));
  groups.forEach(g => {
    g.entry = g.no ? db.finance.ledger.find(e => (e.no || "").toUpperCase() === g.no) : null;
    const amt = r => Number(r.amount) || 0;
    g.total = g.rows.reduce((s, r) => s + amt(r), 0);
    g.feeSum = g.rows.filter(r => r.isFee).reduce((s, r) => s + amt(r), 0);
    const e = g.entry;
    g.feeMode = !g.feeSum ? "" : e && !e.fee && e.type === "expense" && e.amount === g.total ? "includes"
      : e && !e.fee && e.type === "expense" && e.amount === g.total - g.feeSum ? "feeOnly" : "invoice";
    g.rows.forEach(r => {
      if (r.isFee && g.feeMode !== "invoice") { r.action = "fee"; return; }
      const same = r.number && existingByNo[norm(r.number)];
      if (same) {
        r.existing = same;
        const sameNo = g.no && String(same.expenseNo || "").toUpperCase().split(/[、,\s]+/).includes(g.no);
        r.action = sameNo ? "sameNo" : !same.expenseNo && !linkedIds.has(same.id) && g.no ? "fillNo" : "skip";
        return;
      }
      // 沒有號碼的（收據、其他）用支出單號＋日期＋品項＋金額判斷是不是已經貼過
      const dup = !r.number && g.no && db.finance.invoices.some(i => i.kind === "purchase" && (i.expenseNo || "").toUpperCase().includes(g.no) && i.total === amt(r) && i.date === r.date && ((i.items || [])[0]?.name || "") === r.item);
      r.action = dup ? "dup" : "new";
    });
  });
  return groups;
}
function finRenderAcctPaste() {
  const st = finAcctPaste;
  const plan = st.rows ? finAcctPastePlan(st.rows) : [];
  const actionLabel = { new: `<span class="text-emerald-700">登錄發票</span>`, fee: `<span class="text-sky-700">記到流水手續費</span>`, fillNo: `<span class="text-emerald-700">已登錄，補上支出單號</span>`, sameNo: `<span class="text-slate-500">已登錄（支出單號相同，一起連結）</span>`, skip: `<span class="text-slate-400">已登錄，略過</span>`, dup: `<span class="text-slate-400">可能重複，略過</span>` };
  const groupNote = g => {
    const e = g.entry;
    const head = g.no ? `<b class="font-mono">${finEsc(g.no)}</b>` : `<b>（沒有匯款編號）</b>`;
    const link = !g.no ? "只登錄發票，不連結流水" : e ? `會自動連到流水 ${finEsc(e.no)}（${finEsc(e.date)}，金額 ${finMoney(e.amount)}）` : `流水帳還沒有 ${finEsc(g.no)}，發票先登錄，之後新增或匯入這筆流水時自動連結`;
    const fee = g.feeMode === "includes" ? `；手續費 ${finMoney(g.feeSum)} 記到流水手續費欄，流水金額改為 ${finMoney(e.amount - g.feeSum)}`
      : g.feeMode === "feeOnly" ? `；手續費 ${finMoney(g.feeSum)} 記到流水手續費欄`
      : g.feeSum ? `；手續費 ${finMoney(g.feeSum)} 登錄成發票（類別「手續費」）${e && e.fee ? "，因為流水已經有手續費" : e ? "，因為流水金額對不上" : ""}` : "";
    const diff = e && g.feeMode !== "includes" ? e.amount - (g.total - (g.feeMode === "feeOnly" ? g.feeSum : 0)) : 0;
    return `<p class="text-sm mt-3 mb-1">${head}：${g.rows.length} 列，合計 ${finMoney(g.total)}。${link}${fee}${diff ? `<span class="text-amber-600">（和流水金額差 ${finMoney(diff)}）</span>` : ""}${e && g.rows[0].date && e.date !== g.rows[0].date ? `<span class="text-amber-600">（流水日期 ${finEsc(e.date)} 和紀錄日期 ${finEsc(g.rows[0].date)} 不同，請確認編號是同一筆）</span>` : ""}</p>`;
  };
  return `
  <div class="bg-white rounded-xl shadow-sm ${st.open ? "p-6" : "px-6 py-3"} mb-6">
    <button type="button" id="ap-toggle" class="w-full flex items-center justify-between text-left font-semibold text-sm text-slate-700" aria-expanded="${st.open}">
      <span>📋 從帳戶紀錄貼上（一筆匯款付很多張發票）</span>
      <span class="text-xs font-normal text-slate-500">${st.open ? "▾ 收起" : "▸ 展開"}</span>
    </button>
    ${st.last ? `<div class="flex flex-wrap items-center gap-3 text-sm bg-slate-50 text-slate-700 border rounded-lg px-3 py-2 mt-3"><span>${finEsc(st.last.label)}</span><button id="ap-undo" class="text-xs text-rose-600 hover:underline">復原這次貼上</button></div>` : ""}
    ${!st.open ? "" : `
    <p class="text-xs text-slate-500 mt-3">在 Excel 選取帳戶紀錄（匯款編號、日期、類別、收款方、品項、單號、發票號碼、金額）複製後貼上，可以一次貼很多筆匯款。
      每一列登錄成一張發票，支出單號填匯款編號，<b>自動連到那筆流水，不用拆分</b>。編號、日期、收款方空白的列沿用上一列。</p>
    <div class="flex flex-wrap items-end gap-3 mt-3">
      <label class="text-xs text-slate-500">日期年份（帳戶紀錄只寫月日時用）
        <input id="ap-year" type="number" min="2000" max="2100" value="${finEsc(st.year)}" class="block border rounded-lg px-3 py-1.5 text-sm mt-1 w-28"/>
      </label>
    </div>
    <textarea id="ap-text" rows="5" class="w-full border rounded-lg px-3 py-2 text-xs font-mono mt-3" placeholder="在這裡貼上（Ctrl+V）">${finEsc(st.text)}</textarea>
    <div class="flex items-center gap-3 mt-2">
      <button type="button" id="ap-preview" class="border rounded-lg text-sm px-3 py-1.5 hover:bg-slate-100">預覽</button>
      ${st.msg ? `<span class="text-xs text-rose-600">${finEsc(st.msg)}</span>` : ""}
    </div>
    ${plan.length ? `
    ${plan.map(g => `${groupNote(g)}
    <div class="overflow-x-auto border rounded-lg">
      <table class="grid-table w-full text-sm">
        <thead class="bg-slate-100 text-slate-600 text-left"><tr>
          <th class="px-3 py-1.5">日期</th><th class="px-3 py-1.5">類別</th><th class="px-3 py-1.5">收款方</th><th class="px-3 py-1.5">品項</th><th class="px-3 py-1.5">憑證</th><th class="px-3 py-1.5">發票號碼</th><th class="px-3 py-1.5 text-right">含稅總額</th><th class="px-3 py-1.5">備註</th><th class="px-3 py-1.5">處理方式</th>
        </tr></thead>
        <tbody>${g.rows.map((r, n) => `
          <tr class="data-row ${n % 2 ? "row-alt" : ""}">
            <td class="px-3 py-1.5 whitespace-nowrap text-slate-500">${finEsc(r.date)}</td>
            <td class="px-3 py-1.5 whitespace-nowrap">${finEsc(r.category) || `<span class="text-amber-600">未分類</span>`}</td>
            <td class="px-3 py-1.5">${finEsc(r.payee)}</td>
            <td class="px-3 py-1.5">${finEsc(r.item)}</td>
            <td class="px-3 py-1.5 whitespace-nowrap">${finEsc(r.voucherType)}</td>
            <td class="px-3 py-1.5 font-mono whitespace-nowrap">${finEsc(r.number)}</td>
            <td class="px-3 py-1.5 text-right whitespace-nowrap">${finMoney(Number(r.amount))}</td>
            <td class="px-3 py-1.5 text-slate-500">${finEsc(r.note)}</td>
            <td class="px-3 py-1.5 whitespace-nowrap">${actionLabel[r.action]}</td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>`).join("")}
    <div class="flex items-center gap-2 mt-4">
      <button type="button" id="ap-go" class="bg-slate-800 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-700">確認登錄</button>
      <button type="button" id="ap-cancel" class="border rounded-lg px-4 py-2 text-sm hover:bg-slate-100">取消</button>
    </div>` : ""}`}
  </div>`;
}
function finBindAcctPaste() {
  const st = finAcctPaste;
  const $ = id => document.getElementById(id);
  if (!$("ap-toggle")) return;
  $("ap-toggle").onclick = () => { st.open = !st.open; finRenderKeepScroll(); };
  $("ap-text")?.addEventListener("input", () => { st.text = $("ap-text").value; });
  $("ap-year")?.addEventListener("input", () => { st.year = $("ap-year").value; });
  $("ap-preview")?.addEventListener("click", () => {
    st.text = $("ap-text").value;
    const year = /^\d{4}$/.test(st.year) ? st.year : String(new Date().getFullYear());
    const { rows } = finParseSplitPaste(st.text, { year, date: "" });
    st.rows = rows.length ? rows : null;
    st.msg = rows.length ? "" : "沒有讀到含金額的明細列，請確認複製的範圍";
    finRenderKeepScroll();
  });
  $("ap-cancel")?.addEventListener("click", () => { Object.assign(st, { text: "", rows: null, msg: "" }); finRenderKeepScroll(); });
  $("ap-go")?.addEventListener("click", () => {
    const plan = finAcctPastePlan(st.rows || []);
    const batch = finId("apb");
    const undo = { batch, filled: [], fees: [] };
    let created = 0, filled = 0, feeTotal = 0;
    plan.forEach(g => {
      g.rows.forEach(r => {
        if (r.action === "fillNo") { r.existing.expenseNo = g.no; undo.filled.push(r.existing.id); filled++; return; }
        if (r.action !== "new") return;
        const net = Number(r.net) || 0, tax = Number(r.tax) || 0;
        db.finance.invoices.push({
          id: finId("inv"), kind: "purchase", date: r.date || todayISO(), number: r.number, voucherType: r.voucherType,
          taxType: tax > 0 || finSplitIsTaxed(r.voucherType) ? "taxable" : "zero",
          items: r.item ? [{ name: r.item, qty: 1, price: net, amount: net }] : [],
          amount: net, tax, total: net + tax, note: r.note, clientId: "", vendor: "", category: r.category, project: "",
          payee: r.payee, payMethod: FIN_PAY_UNPAID, payDate: "", expenseNo: g.no, importBatch: batch,
        });
        created++;
      });
      if (g.feeMode === "includes" || g.feeMode === "feeOnly") {
        undo.fees.push({ entryId: g.entry.id, amount: g.entry.amount, fee: g.entry.fee || 0 });
        if (g.feeMode === "includes") g.entry.amount -= g.feeSum;
        g.entry.fee = g.feeSum;
        feeTotal += g.feeSum;
      }
    });
    saveDB(db);   // 存檔時依支出單號自動連到流水
    const ids = new Set(db.finance.invoices.filter(i => i.importBatch === batch).map(i => i.id).concat(undo.filled));
    const linkedNow = new Set(finLedgerLinks(db.finance).filter(l => ids.has(l.invoiceId)).map(l => l.invoiceId)).size;
    st.last = { ...undo, label: `已登錄 ${created} 張發票${filled ? `、補上 ${filled} 張的支出單號` : ""}${feeTotal ? `、手續費 ${finMoney(feeTotal)} 記到流水` : ""}；其中 ${linkedNow} 張已自動連到流水（${todayISO()}）` };
    Object.assign(st, { text: "", rows: null, msg: "" });
    render();
  });
  $("ap-undo")?.addEventListener("click", () => {
    const u = st.last;
    appConfirm("確定要復原這次貼上嗎？這次登錄的發票會刪除（連同和流水的連結），補上的支出單號會清掉，手續費改回原本。", () => {
      const ids = new Set(db.finance.invoices.filter(i => i.importBatch === u.batch).map(i => i.id));
      const touched = new Set([...ids, ...u.filled]);
      db.finance.ledger.forEach(e => { if ((e.allocations || []).some(a => touched.has(a.invoiceId))) e.allocations = e.allocations.filter(a => !touched.has(a.invoiceId)); });
      db.finance.invoices = db.finance.invoices.filter(i => !ids.has(i.id));
      u.filled.forEach(id => {
        const inv = db.finance.invoices.find(i => i.id === id);
        if (!inv) return;
        inv.expenseNo = "";
        delete inv.autoLinkedEntry; delete inv.autoLinkSkip;
        if (inv.prePay) inv.prePay.expenseNo = "";
      });
      u.fees.forEach(f => { const e = db.finance.ledger.find(x => x.id === f.entryId); if (e) { e.amount = f.amount; e.fee = f.fee; } });
      st.last = null;
      finSave();
    }, { okLabel: "復原", danger: true });
  });
}

// ============================================================
// 從公司原本的帳戶紀錄整批匯入流水帳
// ============================================================
// 帳戶紀錄每列：匯款編號、匯款日期、項目類別、收款方、內容/發票號碼（三欄：內容、單號、發票號碼）、銷項、進項、互匯未實際扣、手續費、備註。
// 編號空白的列是上一筆匯款的明細（例如員工報帳一次匯一筆，裡面很多張發票）。
// - 每個匯款編號建一筆流水，沿用原本的編號（T11001…），之後系統新編的號碼會接在後面
// - 支出：金額＝明細合計（「手續費」明細不算，記到流水的手續費欄，加上手續費欄的金額）
// - 支出明細有發票號碼、收據、未打統編等憑證文字，或一筆匯款有多列明細時，每列登錄成一張進項發票，
//   支出單號填匯款編號 → 自動連到這筆流水（data.js autoLinkByExpenseNo）
// - 發票明細已經有同號碼的發票就不重建；還沒填支出單號、也還沒連結的會補上，一起連結
// - 流水帳已經有同編號的流水不重建；同帳戶、同日期、同金額的流水視為可能重複，預設不匯入
let finLedImport = { open: false, text: "", year: String(new Date().getFullYear()), accountId: "", groups: null, msg: "", last: null, onlyCat: true };

function finParseLedImport(text, year) {
  const money = v => { const m = String(v || "").replace(/[$,\s元NT]/g, ""); return /^-?\d+(\.\d+)?$/.test(m) ? Math.round(Number(m)) : 0; };
  const isEntryNo = v => /^[A-Z]+\d{4,}$/i.test(String(v || "").trim());
  const toDate = v => {
    let m = String(v || "").trim().match(/^(\d{1,2})月(\d{1,2})日$/);
    if (m) return `${year}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    m = String(v || "").trim().match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/);
    return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : "";
  };
  let rows = finParseTSV(text);
  // 欄位位置：有標題列就照標題找，沒有就用帳戶紀錄的預設位置
  let col = { no: 0, date: 1, cat: 2, payee: 3, content: 4, ref: 5, inv: 6, out: 7, in: 8, xfer: 9, fee: 10, note: 11 };
  const head = rows.findIndex(r => r.some(c => c.includes("匯款編號")));
  if (head >= 0) {
    const h = rows[head];
    const at = (word, fallback) => { const i = h.findIndex(c => c.includes(word)); return i >= 0 ? i : fallback; };
    const content = at("內容", col.content);
    col = { no: at("匯款編號", 0), date: at("日期", 1), cat: at("類別", 2), payee: at("收款方", 3), content, ref: content + 1, inv: content + 2,
      out: at("銷項", 7), in: at("進項", 8), xfer: at("互匯", 9), fee: at("手續費", 10), note: at("備註", 11) };
    rows = rows.slice(head + 1);
  }
  const groups = [];
  let g = null;
  rows.forEach(c => {
    const get = k => String(c[col[k]] ?? "").trim();
    if (isEntryNo(get("no"))) { g = { no: get("no").toUpperCase(), date: toDate(get("date")), rows: [] }; groups.push(g); }
    if (!g) return;
    let content = get("content"), ref = get("ref"), inv = get("inv");
    if (!inv && /^[A-Z]{2}-?\d{8}$/i.test(ref)) { inv = ref; ref = ""; }
    const r = { category: get("cat"), payee: get("payee"), content, ref, inv, out: money(get("out")), in: money(get("in")), xfer: money(get("xfer")), fee: money(get("fee")), note: get("note") };
    if (!r.out && !r.in && !r.xfer && !r.fee && !r.content && !r.inv) return;
    g.rows.push(r);
  });
  return groups.filter(x => x.rows.length);
}

// 把解析出來的每筆匯款整理成要建的流水和發票，並判斷重複
function finLedImportPlan(groups, defaultAccountId, onlyCat) {
  const norm = s => String(s || "").toUpperCase().replace(/[\s-]/g, "");
  const isInvNo = v => /^[A-Z]{2}-?\d{8}$/i.test(String(v || "").trim());
  const accounts = db.finance.accounts.filter(a => a.code).sort((a, b) => b.code.length - a.code.length);
  const invByNo = {};
  db.finance.invoices.filter(i => i.kind === "purchase" && i.number).forEach(i => { invByNo[norm(i.number)] = i; });
  const linkedIds = new Set(finLedgerLinks(db.finance).map(l => l.invoiceId));
  return groups.map(g => {
    const first = g.rows[0];
    const acct = accounts.find(a => g.no.startsWith(a.code) && /^\d{4,}$/.test(g.no.slice(a.code.length)));
    const accountId = acct ? acct.id : defaultAccountId;
    const income = g.rows.some(r => r.in) && !g.rows.some(r => r.out);
    const xfer = g.rows.some(r => r.xfer) && !g.rows.some(r => r.out || r.in);
    const multi = g.rows.length > 1;
    const feeRows = multi ? g.rows.filter(r => r.category === "手續費" && r.out && !r.inv) : [];
    const items = g.rows.filter(r => !feeRows.includes(r));
    const fee = g.rows.reduce((s, r) => s + r.fee, 0) + feeRows.reduce((s, r) => s + r.out, 0);
    const amount = xfer ? Math.abs(g.rows.reduce((s, r) => s + r.xfer, 0)) : income ? items.reduce((s, r) => s + r.in, 0) : items.reduce((s, r) => s + r.out, 0);
    const type = xfer ? (g.rows.reduce((s, r) => s + r.xfer, 0) < 0 ? "expense" : "income") : income ? "income" : "expense";
    const entry = {
      no: g.no, date: g.date, accountId, type, amount, fee, xfer,
      category: xfer ? FIN_TRANSFER_CATEGORY : first.category, counterparty: first.payee,
      content: multi ? "" : first.content, note: [multi ? "" : first.ref, first.note].filter(Boolean).join(" "),
    };
    // 這筆匯款在系統裡的狀態
    const sameNo = db.finance.ledger.find(e => (e.no || "").toUpperCase() === g.no);
    // 同編號而且同日期才當成同一筆（金額不同只提醒）；編號被系統編給了別天的流水就是衝突，不能匯入
    const existing = sameNo && sameNo.date === g.date ? sameNo : null;
    const conflict = sameNo && !existing ? sameNo : null;
    // 已有的流水要調整什麼：類別和紀錄不同就改成紀錄的；收款方、內容空白就帶入
    const catChange = existing && entry.category && entry.category !== (existing.category || "") && !finIsTransfer(existing) ? { from: existing.category || "", to: entry.category } : null;
    const fills = existing ? ["counterparty", "content"].filter(k => !existing[k] && entry[k]) : [];
    const amountDiff = existing && existing.amount !== amount ? existing.amount : null;
    const dup = !existing && db.finance.ledger.find(e => !e.autoMirror && e.accountId === accountId && e.date === g.date && e.amount === amount && e.type === type);
    // 要登錄的發票（只有支出）
    const invRows = type === "expense" && !xfer ? items.filter(r => r.out && (r.inv || multi)).map(r => {
      const v = r.inv;
      const same = isInvNo(v) && invByNo[norm(v)];
      let action = "new";
      if (same) action = String(same.expenseNo || "").toUpperCase().split(/[、,\s]+/).includes(g.no) ? "same" : !same.expenseNo && !linkedIds.has(same.id) ? "fill" : "skip";
      return { r, action, existing: same || null };
    }) : [];
    const canNew = !existing && !conflict && !dup && !!accountId && !!g.date && amount > 0;
    const include = existing ? !!(catChange || fills.length || (!onlyCat && invRows.some(x => x.action === "new" || x.action === "fill"))) : !onlyCat && canNew;
    return { g, entry, existing, conflict, dup, invRows, catChange, fills, amountDiff, canNew, include };
  });
}

function finRenderLedImport() {
  const st = finLedImport;
  const plan = st.groups ? finLedImportPlan(st.groups, st.accountId, st.onlyCat) : [];
  const accounts = db.finance.accounts;
  const chosen = plan.filter((p, i) => !p.conflict && ((st.include || {})[i] ?? p.include));
  const statusOf = p => p.conflict ? `<span class="text-rose-600">編號衝突：系統的 ${finEsc(p.conflict.no)} 是另一筆（${finEsc(p.conflict.date)} ${finMoney(p.conflict.amount)}）</span>`
    : p.existing ? [
        p.catChange ? `<span class="text-emerald-700">類別：${finEsc(p.catChange.from || "（空白）")} → ${finEsc(p.catChange.to)}</span>` : `<span class="text-slate-400">類別相同</span>`,
        p.fills.length ? `<span class="text-emerald-700">補${p.fills.map(k => ({ counterparty: "收款方", content: "內容" }[k])).join("、")}</span>` : "",
        p.amountDiff !== null ? `<span class="text-amber-600">金額不同（系統 ${finMoney(p.amountDiff)}）</span>` : "",
      ].filter(Boolean).join("　")
    : st.onlyCat ? `<span class="text-slate-400">流水帳沒有這筆，略過</span>`
    : !p.entry.accountId ? `<span class="text-rose-600">找不到帳戶</span>`
    : !p.g.date ? `<span class="text-rose-600">日期讀不到</span>`
    : p.dup ? `<span class="text-amber-600">可能重複（已有 ${finEsc(p.dup.no || p.dup.date)}）</span>`
    : `<span class="text-emerald-700">新增流水</span>`;
  const invSummary = p => {
    if (!p.invRows.length) return `<span class="text-slate-300">-</span>`;
    const c = k => p.invRows.filter(x => x.action === k).length;
    return [c("new") && `新登錄 ${c("new")}`, c("fill") && `補支出單號 ${c("fill")}`, c("same") && `已登錄 ${c("same")}`, c("skip") && `<span class="text-amber-600">已連別筆 ${c("skip")}</span>`].filter(Boolean).join("、");
  };
  return `
  <div class="bg-white rounded-xl shadow-sm ${st.open ? "p-6" : "px-6 py-3"} mb-4">
    <button type="button" id="li-toggle" class="w-full flex items-center justify-between text-left font-semibold text-sm text-slate-700" aria-expanded="${st.open}">
      <span>📋 從帳戶紀錄調整類別／整批匯入流水帳</span>
      <span class="text-xs font-normal text-slate-500">${st.open ? "▾ 收起" : "▸ 展開"}</span>
    </button>
    ${st.last ? `<div class="flex flex-wrap items-center gap-3 text-sm bg-slate-50 text-slate-700 border rounded-lg px-3 py-2 mt-3"><span>${finEsc(st.last.label)}</span><button id="li-undo" class="text-xs text-rose-600 hover:underline">復原這次匯入</button></div>` : ""}
    ${!st.open ? "" : `
    <p class="text-xs text-slate-500 mt-3">在 Excel 選取公司原本的帳戶紀錄（含或不含標題列都可以：匯款編號、匯款日期、項目類別、收款方、內容/發票號碼、銷項、進項、互匯未實際扣、手續費、備註）複製後貼上。
      用匯款編號對到流水帳裡同一天的那筆，<b>項目類別改成紀錄上的類別</b>，收款方、內容空白的也會帶入。</p>
    <label class="flex items-start gap-2 text-sm mt-3 cursor-pointer">
      <input type="checkbox" id="li-only-cat" class="mt-1" ${st.onlyCat ? "checked" : ""}/>
      <span>只調整流水帳已有的流水（不新增流水、不登錄發票）
        <span class="block text-xs text-slate-500">取消勾選就會整批匯入：流水帳沒有的匯款會新增一筆並沿用原本的編號，有發票號碼的明細登錄到發票明細並自動連結，「手續費」明細記到流水的手續費欄。</span></span>
    </label>
    <div class="flex flex-wrap items-end gap-3 mt-3">
      <label class="text-xs text-slate-500">日期年份
        <input id="li-year" type="number" min="2000" max="2100" value="${finEsc(st.year)}" class="block border rounded-lg px-3 py-1.5 text-sm mt-1 w-28"/>
      </label>
      <label class="text-xs text-slate-500">帳戶（編號對不到帳戶代碼時用）
        <select id="li-account" class="block border rounded-lg px-3 py-1.5 text-sm mt-1"><option value="">請選擇</option>${accounts.map(a => `<option value="${finEsc(a.id)}" ${a.id === st.accountId ? "selected" : ""}>${finEsc(a.name)}${a.code ? `（${finEsc(a.code)}）` : ""}</option>`).join("")}</select>
      </label>
    </div>
    <textarea id="li-text" rows="5" class="w-full border rounded-lg px-3 py-2 text-xs font-mono mt-3" placeholder="在這裡貼上（Ctrl+V）">${finEsc(st.text)}</textarea>
    <div class="flex items-center gap-3 mt-2">
      <button type="button" id="li-preview" class="border rounded-lg text-sm px-3 py-1.5 hover:bg-slate-100">預覽</button>
      ${st.msg ? `<span class="text-xs text-rose-600">${finEsc(st.msg)}</span>` : ""}
    </div>
    ${plan.length ? `
    <p class="text-sm mt-4 mb-2">共 ${plan.length} 筆匯款：流水帳已有 ${plan.filter(p => p.existing).length} 筆（其中 ${plan.filter(p => p.catChange).length} 筆類別要改）${st.onlyCat ? "" : `，新增 ${chosen.filter(p => !p.existing).length} 筆`}${plan.some(p => p.conflict) ? `，<span class="text-rose-600">編號衝突 ${plan.filter(p => p.conflict).length} 筆</span>` : ""}。勾選 ${chosen.length} 筆要處理。</p>
    <div class="overflow-auto border rounded-lg" style="max-height: 60vh">
      <table class="grid-table w-full text-sm">
        <thead class="bg-slate-100 text-slate-600 text-left sticky top-0 z-10"><tr>
          <th class="px-2 py-1.5"></th><th class="px-2 py-1.5">匯款編號</th><th class="px-2 py-1.5">日期</th><th class="px-2 py-1.5">帳戶</th><th class="px-2 py-1.5">類別</th><th class="px-2 py-1.5">收款方</th><th class="px-2 py-1.5">內容</th>
          <th class="px-2 py-1.5 text-right">支出</th><th class="px-2 py-1.5 text-right">收入</th><th class="px-2 py-1.5 text-right">手續費</th><th class="px-2 py-1.5">明細／發票</th><th class="px-2 py-1.5">處理</th>
        </tr></thead>
        <tbody>${plan.map((p, i) => { const on = (st.include || {})[i] ?? p.include; const e = p.entry; return `
          <tr class="data-row">
            <td class="px-2 py-1.5 text-center"><input type="checkbox" class="li-inc" data-idx="${i}" ${on ? "checked" : ""} ${p.conflict || (p.existing && !p.catChange && !p.fills.length && (st.onlyCat || !p.invRows.length)) || (!p.existing && (st.onlyCat || !p.canNew)) ? "disabled" : ""} aria-label="匯入 ${finEsc(e.no)}"/></td>
            <td class="px-2 py-1.5 font-mono whitespace-nowrap">${finEsc(e.no)}</td>
            <td class="px-2 py-1.5 whitespace-nowrap text-slate-500">${finEsc(e.date)}</td>
            <td class="px-2 py-1.5 whitespace-nowrap">${e.accountId ? finEsc(finAccountName(e.accountId)) : `<span class="text-rose-600">未選</span>`}</td>
            <td class="px-2 py-1.5 whitespace-nowrap">${finEsc(e.category) || `<span class="text-amber-600">未分類</span>`}</td>
            <td class="px-2 py-1.5">${finEsc(e.counterparty)}</td>
            <td class="px-2 py-1.5 text-slate-500">${finEsc(e.content || (p.g.rows.length > 1 ? `明細 ${p.g.rows.length} 列` : ""))}</td>
            <td class="px-2 py-1.5 text-right whitespace-nowrap text-rose-600">${e.type === "expense" ? finMoney(e.amount) : ""}</td>
            <td class="px-2 py-1.5 text-right whitespace-nowrap text-emerald-600">${e.type === "income" ? finMoney(e.amount) : ""}</td>
            <td class="px-2 py-1.5 text-right whitespace-nowrap">${e.fee ? finMoney(e.fee) : ""}</td>
            <td class="px-2 py-1.5 whitespace-nowrap text-xs">${invSummary(p)}</td>
            <td class="px-2 py-1.5 whitespace-nowrap text-xs">${statusOf(p)}</td>
          </tr>`; }).join("")}
        </tbody>
      </table>
    </div>
    <div class="flex items-center gap-2 mt-4">
      <button type="button" id="li-go" class="bg-slate-800 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-700" ${chosen.length ? "" : "disabled"}>確認處理 ${chosen.length} 筆</button>
      <button type="button" id="li-cancel" class="border rounded-lg px-4 py-2 text-sm hover:bg-slate-100">取消</button>
    </div>` : ""}`}
  </div>`;
}

function finBindLedImport() {
  const st = finLedImport;
  const $ = id => document.getElementById(id);
  if (!$("li-toggle")) return;
  $("li-toggle").onclick = () => { st.open = !st.open; finRenderKeepScroll(); };
  $("li-text")?.addEventListener("input", () => { st.text = $("li-text").value; });
  $("li-year")?.addEventListener("input", () => { st.year = $("li-year").value; });
  $("li-account")?.addEventListener("change", () => { st.accountId = $("li-account").value; if (st.groups) finRenderKeepScroll(); });
  $("li-only-cat")?.addEventListener("change", () => { st.onlyCat = $("li-only-cat").checked; st.include = {}; finRenderKeepScroll(); });
  $("li-preview")?.addEventListener("click", () => {
    st.text = $("li-text").value;
    const year = /^\d{4}$/.test(st.year) ? st.year : String(new Date().getFullYear());
    const groups = finParseLedImport(st.text, year);
    st.groups = groups.length ? groups : null;
    st.include = {};
    st.msg = groups.length ? "" : "沒有讀到匯款編號（例如 T11001）開頭的資料列，請確認複製的範圍";
    finRenderKeepScroll();
  });
  document.querySelectorAll(".li-inc").forEach(cb => { cb.onchange = () => { st.include = { ...(st.include || {}), [cb.dataset.idx]: cb.checked }; finRenderKeepScroll(); }; });
  $("li-cancel")?.addEventListener("click", () => { Object.assign(st, { text: "", groups: null, include: {}, msg: "" }); finRenderKeepScroll(); });
  $("li-go")?.addEventListener("click", () => {
    const plan = finLedImportPlan(st.groups || [], st.accountId, st.onlyCat);
    const batch = finId("lib");
    const undo = { batch, filled: [], changed: [] };
    let entries = 0, invs = 0, filled = 0, recat = 0;
    let seq = finNextSeq();
    const vendorsSeen = new Set();
    const madeNos = new Set();
    const recatEntries = [];
    plan.forEach((p, i) => {
      if (p.conflict || !((st.include || {})[i] ?? p.include)) return;
      const e = p.entry;
      if (p.existing) {
        // 已有的流水：類別改成紀錄上的，收款方、內容空白就帶入（記下原值，復原時改回來）
        const x = p.existing;
        if (p.catChange || p.fills.length) undo.changed.push({ id: x.id, category: x.category || "", counterparty: x.counterparty || "", content: x.content || "" });
        if (p.catChange) { x.category = p.catChange.to; recat++; recatEntries.push(x); }
        p.fills.forEach(k => { x[k] = e[k]; });
      }
      if (st.onlyCat) return;   // 只調整類別：不新增流水、不登錄發票
      if (!p.existing) {
        const entry = { id: finId("led"), seq: seq++, no: e.no, accountId: e.accountId, date: e.date, type: e.type, category: e.category, amount: e.amount, fee: e.fee,
          counterparty: e.counterparty, content: e.content, note: e.note, allocations: [], source: "manual", importBatch: batch };
        if (e.xfer) Object.assign(entry, { noMatch: true, transferGroup: finId("tg") });
        db.finance.ledger.push(entry);
        entries++;
      }
      const multi = p.g.rows.length > 1;
      p.invRows.forEach(({ r, action, existing }) => {
        if (action === "fill") { existing.expenseNo = e.no; undo.filled.push(existing.id); filled++; return; }
        if (action !== "new") return;
        const v = String(r.inv || "").trim();
        const isNo = /^[A-Z]{2}-?\d{8}$/i.test(v);
        if (isNo) { const k = v.toUpperCase().replace(/[\s-]/g, ""); if (madeNos.has(k)) return; madeNos.add(k); }   // 同一次貼上重複的號碼只建一張
        const voucherType = isNo ? "電子發票" : v === "收據" ? "收據" : "其他";
        const taxed = finSplitIsTaxed(voucherType);
        const net = taxed ? Math.round(r.out / (1 + FIN_TAX_RATE)) : r.out;
        // 一筆匯款多列明細（員工報帳）時，收款方欄是員工；只有一列時收款方就是開發票的廠商
        const vendor = multi ? "" : (r.payee || e.counterparty || "");
        const payee = multi ? (p.g.rows[0].payee || "") : "";
        if (vendor) vendorsSeen.add(vendor);
        db.finance.invoices.push({
          id: finId("inv"), kind: "purchase", date: e.date, number: isNo ? finFmtInvNo(v) : "", voucherType, taxType: taxed ? "taxable" : "zero",
          items: [{ name: r.content || r.category || e.category || `${voucherType}支出`, qty: 1, price: net, amount: net }],
          amount: net, tax: r.out - net, total: r.out, clientId: "", vendor: vendor ? finCanonicalVendor(vendor) : "", category: r.category || e.category || "",
          project: "", payee, payMethod: FIN_PAY_UNPAID, payDate: "", expenseNo: e.no,
          note: [r.ref, !isNo && v && v !== "收據" ? `憑證：${v}` : ""].filter(Boolean).join(" "), importBatch: batch,
        });
        invs++;
      });
    });
    vendorsSeen.forEach(v => finRememberVendor(finCanonicalVendor(v)));
    saveDB(db);   // 存檔時發票依支出單號自動連到流水
    const parts = [recat && `調整 ${recat} 筆流水的類別`, undo.changed.length > recat && `補資料 ${undo.changed.length - recat} 筆`, entries && `新增 ${entries} 筆流水`, invs && `登錄 ${invs} 張發票`, filled && `補上 ${filled} 張發票的支出單號`].filter(Boolean);
    st.last = { ...undo, label: `${parts.join("、") || "沒有需要變更的資料"}（${todayISO()}）` };
    Object.assign(st, { text: "", groups: null, include: {}, msg: "" });
    render();
  });
  $("li-undo")?.addEventListener("click", () => {
    const u = st.last;
    appConfirm("確定要復原嗎？調整過的類別、收款方、內容會改回原本的；這次新增的流水和發票會刪除，補上的支出單號會清掉。", () => {
      (u.changed || []).forEach(c => { const e = db.finance.ledger.find(x => x.id === c.id); if (e) Object.assign(e, { category: c.category, counterparty: c.counterparty, content: c.content }); });
      const invIds = new Set(db.finance.invoices.filter(i => i.importBatch === u.batch).map(i => i.id));
      const touched = new Set([...invIds, ...u.filled]);
      db.finance.ledger = db.finance.ledger.filter(e => e.importBatch !== u.batch);
      db.finance.ledger.forEach(e => { if ((e.allocations || []).some(a => touched.has(a.invoiceId))) e.allocations = e.allocations.filter(a => !touched.has(a.invoiceId)); });
      db.finance.invoices = db.finance.invoices.filter(i => !invIds.has(i.id));
      u.filled.forEach(id => {
        const inv = db.finance.invoices.find(i => i.id === id);
        if (!inv) return;
        inv.expenseNo = "";
        delete inv.autoLinkedEntry; delete inv.autoLinkSkip;
        if (inv.prePay) inv.prePay.expenseNo = "";
      });
      st.last = null;
      finSave();
    }, { okLabel: "復原", danger: true });
  });
}

// ============================================================
// 匯入資料（獨立的工作頁面）：所有匯入功能都放這裡，不放在發票明細、流水帳、應收帳款的畫面裡
// ============================================================
let finImportTab = "bank";
const FIN_IMPORT_TABS = [
  { id: "bank", label: "銀行對帳單", hint: "匯入銀行下載的對帳單檔案，每一筆變成流水帳的一筆流水" },
  { id: "ledrec", label: "帳戶紀錄 → 流水帳", hint: "貼上公司原本的帳戶紀錄：調整已有流水的項目類別，或整批匯入流水和發票" },
  { id: "invrec", label: "帳戶紀錄 → 發票明細", hint: "貼上一筆匯款付很多張發票的帳戶紀錄，每列登錄成一張發票並自動連到那筆流水" },
  { id: "purchase", label: "進項發票", hint: "匯入廠商開給我們的發票（Excel／CSV／直接貼上）" },
  { id: "sales", label: "銷項發票（應收帳款）", hint: "匯入開給客戶的發票（Excel／CSV／直接貼上）" },
];
function finRenderImportCenter() {
  const tab = FIN_IMPORT_TABS.find(t => t.id === finImportTab) || FIN_IMPORT_TABS[0];
  // 在這一頁一律展開，不用再按一次
  if (tab.id === "ledrec") finLedImport.open = true;
  if (tab.id === "invrec") finAcctPaste.open = true;
  if (tab.id === "purchase" || tab.id === "sales") finInvImportStates[tab.id].open = true;
  const body = tab.id === "bank" ? `
    <div class="bg-white rounded-xl shadow-sm p-6 mb-4">
      <p class="text-sm text-slate-700 mb-3">從銀行網站下載對帳單（Excel／CSV），選擇檔案後確認每一筆的日期、金額、摘要，就會加到流水帳。會自動判斷手續費和自己帳戶之間的轉帳，重複的會略過。</p>
      <button type="button" id="imp-bank-btn" class="bg-slate-800 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-700">⬆ 開始匯入銀行對帳單</button>
    </div>`
    : tab.id === "ledrec" ? finRenderLedImport()
    : tab.id === "invrec" ? finRenderAcctPaste()
    : finRenderInvImport(tab.id);
  return `
  <div class="flex flex-wrap gap-2 mb-2">
    ${FIN_IMPORT_TABS.map(t => `<button type="button" class="imp-tab rounded-lg border px-3 py-1.5 text-sm ${t.id === tab.id ? "bg-slate-800 text-white border-slate-800" : "bg-white hover:bg-slate-100 text-slate-700"}" data-tab="${t.id}" aria-pressed="${t.id === tab.id}">${t.label}</button>`).join("")}
  </div>
  <p class="text-sm text-slate-600 mb-4">${finEsc(tab.hint)}</p>
  ${body}`;
}
function finBindImportCenter() {
  document.querySelectorAll(".imp-tab").forEach(b => { b.onclick = () => { finImportTab = b.dataset.tab; render(); }; });
  document.getElementById("imp-bank-btn")?.addEventListener("click", () => finStartImport(""));
  if (finImportTab === "ledrec") finBindLedImport();
  if (finImportTab === "invrec") finBindAcctPaste();
  if (finImportTab === "purchase" || finImportTab === "sales") finBindInvImport(finImportTab);
}
