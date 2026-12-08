// ---- 全域狀態 ----
let db = loadDB();
let session = JSON.parse(sessionStorage.getItem("wms_session") || "null");
// 重新整理頁面時，若已登入且不是管理員，直接還原到該客戶的儀表板，而不是預設的總覽頁
let view = (() => {
  const restoredUser = session ? db.users.find(u => u.id === session.userId) : null;
  return restoredUser && restoredUser.role !== "admin"
    ? { page: "dashboard", filterClientId: null, filterWarehouseId: null }
    : { page: "home", filterClientId: null, filterWarehouseId: null };
})();
let moveMenuOpen = false;
let navHistory = [];

// 導頁時記住上一頁的完整狀態，供「上一頁」按鈕還原（若導向的其實是同一頁就不記錄，避免出現多餘的上一頁）
function navigateTo(patch) {
  const merged = { ...view, ...patch };
  const isNoOp = Object.keys(merged).every(key => merged[key] === view[key]);
  if (!isNoOp) navHistory.push({ ...view });
  Object.assign(view, patch);
  render();
}
function goBack() {
  if (!navHistory.length) return;
  view = navHistory.pop();
  restoreScrollOnce = true;
  render();
}

const ROLE_LABEL = { admin: "管理員", client: "客戶" };
const TYPE_LABEL = { inbound: "入庫", outbound: "出庫", transfer_out: "調撥(出)", transfer_in: "調撥(入)" };
const STANDARD_WAREHOUSE_NAMES = ["新機", "備機", "壞機", "待修", "待退", "其他"];
const HOST_CLIENT_ID = "c5"; // 震浤倉(ZH)，本公司，可使用所有客戶的料號

// 建立客戶標配的六個倉庫
function createStandardWarehouses(clientId) {
  STANDARD_WAREHOUSE_NAMES.forEach((name, i) => {
    db.warehouses.push({ id: "w" + Date.now() + i, clientId, name });
  });
}

function currentUser() { return db.users.find(u => u.id === session?.userId); }

function login(email, password) {
  const u = db.users.find(x => x.email === email && x.password === password);
  if (!u) return false;
  session = { userId: u.id };
  sessionStorage.setItem("wms_session", JSON.stringify(session));
  navHistory = [];
  view = u.role === "admin"
    ? { page: "home", filterClientId: null, filterWarehouseId: null }
    : { page: "dashboard", filterClientId: null, filterWarehouseId: null };
  return true;
}

function logout() {
  session = null;
  sessionStorage.removeItem("wms_session");
  view = { page: "home", filterClientId: null, filterWarehouseId: null };
  render();
}

function productName(id) { return db.products.find(p => p.id === id)?.name || id; }
function productSkuOf(id) { return db.products.find(p => p.id === id)?.sku || ""; }
function productUnit(id) { return db.products.find(p => p.id === id)?.unit || ""; }
function userName(id) { return db.users.find(u => u.id === id)?.name || "-"; }
function clientName(id) { return db.clients.find(c => c.id === id)?.name || "-"; }
function warehouseName(id) { return db.warehouses.find(w => w.id === id)?.name || "-"; }
function warehouseOf(id) { return db.warehouses.find(w => w.id === id); }
function clientOfWarehouse(warehouseId) { return warehouseOf(warehouseId)?.clientId; }
function warehousesOfClient(clientId) { return db.warehouses.filter(w => w.clientId === clientId); }
function warehouseIdsOfClient(clientId) { return warehousesOfClient(clientId).map(w => w.id); }

function stockOf(productId, warehouseId) {
  return db.serialUnits.filter(s => s.productId === productId && s.warehouseId === warehouseId).length;
}
function totalStock(productId, warehouseIds) {
  return db.serialUnits.filter(s => s.productId === productId && (!warehouseIds || warehouseIds.includes(s.warehouseId))).length;
}
// 只回傳有序號的在庫單位（供勾選出庫用）
function activeSerialsOf(productId, warehouseId) {
  return db.serialUnits.filter(s => s.productId === productId && s.warehouseId === warehouseId && s.serialNo);
}
// 無序號的在庫數量
function nonSerialStockOf(productId, warehouseId) {
  return db.serialUnits.filter(s => s.productId === productId && s.warehouseId === warehouseId && !s.serialNo).length;
}
function serialExistsAnywhere(serialNo) {
  return db.serialUnits.some(s => s.serialNo === serialNo);
}

// 日期工具：異動只記錄日期（格式 2026/10/8）；舊資料可能帶有時間，顯示時一律只取日期
function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function isoToStamp(iso) {
  const [y, m, d] = (iso || todayISO()).split("-");
  return `${y}/${+m}/${+d}`;
}
function dateOnly(ts) { return (ts || "").split(" ")[0] || "-"; }
function stampToISO(ts) {
  const [y, m, d] = (ts || "").split(" ")[0].split("/");
  return y && m && d ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : "";
}
// 這個單位「到達目前倉庫」的日期：入庫日期，若之後被調撥進來則為調入日期
function arrivalISO(unit) { return stampToISO(unit.arrivedAt || unit.inboundAt); }

// 出庫／調撥日期不能早於貨品入庫或調入的日期；回傳錯誤訊息，沒問題則回傳空字串
function checkOutgoingDate(productId, warehouseId, serials, qty, dateISO) {
  const iso = dateISO || todayISO();
  for (const sn of serials) {
    const unit = db.serialUnits.find(s => s.productId === productId && s.warehouseId === warehouseId && s.serialNo === sn);
    const arrived = unit ? arrivalISO(unit) : "";
    if (arrived && iso < arrived) return `序號 ${sn} 於 ${arrived.replace(/-/g, "/")} 才入庫／調入，日期不能早於這一天`;
  }
  if (qty > 0) {
    const eligible = db.serialUnits.filter(s => s.productId === productId && s.warehouseId === warehouseId && !s.serialNo && (!arrivalISO(s) || arrivalISO(s) <= iso)).length;
    if (eligible < qty) return `${productName(productId)} 在 ${iso.replace(/-/g, "/")} 以前入庫／調入的無序號庫存只有 ${eligible} 個，日期不能早於入庫或調入日期`;
  }
  return "";
}

// 無序號庫存先進先出：挑出「在指定日期前已到庫」且最早到庫的 qty 件
function pickNonSerialUnits(productId, warehouseId, qty, iso) {
  const cands = db.serialUnits
    .filter(s => s.productId === productId && s.warehouseId === warehouseId && !s.serialNo)
    .sort((a, b) => (arrivalISO(a) < arrivalISO(b) ? -1 : arrivalISO(a) > arrivalISO(b) ? 1 : 0));
  const eligible = cands.filter(s => !arrivalISO(s) || arrivalISO(s) <= iso);
  return (eligible.length >= qty ? eligible : cands).slice(0, qty);
}

// 有序號：一筆異動對應一台（qty 固定為 1）；無序號：一筆異動對應 qty 台，一起記錄數量
function applyMovement(productId, warehouseId, type, serialNo, qty, note, operatorId, dateISO) {
  const timestamp = isoToStamp(dateISO);
  const sign = type === "outbound" ? -1 : 1;
  if (serialNo) {
    if (type === "inbound") {
      db.serialUnits.push({ id: "s" + Date.now() + Math.random().toString(36).slice(2, 6), productId, warehouseId, serialNo, inboundAt: timestamp });
    } else {
      const idx = db.serialUnits.findIndex(s => s.productId === productId && s.warehouseId === warehouseId && s.serialNo === serialNo);
      if (idx !== -1) db.serialUnits.splice(idx, 1);
    }
  } else if (type === "inbound") {
    for (let i = 0; i < qty; i++) {
      db.serialUnits.push({ id: "s" + Date.now() + Math.random().toString(36).slice(2, 6) + i, productId, warehouseId, serialNo: null, inboundAt: timestamp });
    }
  } else {
    const ids = new Set(pickNonSerialUnits(productId, warehouseId, qty, dateISO || todayISO()).map(s => s.id));
    db.serialUnits = db.serialUnits.filter(s => !ids.has(s.id));
  }
  db.movements.unshift({
    id: "m" + Date.now() + Math.random().toString(36).slice(2, 6),
    productId, warehouseId, delta: sign * qty, type, serialNo: serialNo || null, note, operatorId,
    timestamp,
  });
}

// 調撥：把庫存從一個倉庫移到另一個倉庫（同一台序號單位只是換倉庫，不是先出後入兩台）
function applyTransfer(productId, fromWarehouseId, toWarehouseId, serialNo, qty, note, operatorId, dateISO) {
  const timestamp = isoToStamp(dateISO);
  if (serialNo) {
    const unit = db.serialUnits.find(s => s.productId === productId && s.warehouseId === fromWarehouseId && s.serialNo === serialNo);
    if (unit) { unit.warehouseId = toWarehouseId; unit.arrivedAt = timestamp; }
  } else {
    pickNonSerialUnits(productId, fromWarehouseId, qty, dateISO || todayISO()).forEach(s => {
      s.warehouseId = toWarehouseId;
      s.arrivedAt = timestamp;
    });
  }
  const groupId = "t" + Date.now() + Math.random().toString(36).slice(2, 6);
  const fromNote = `調撥至 ${warehouseName(toWarehouseId)}${note ? "；" + note : ""}`;
  const toNote = `調撥自 ${warehouseName(fromWarehouseId)}${note ? "；" + note : ""}`;
  db.movements.unshift({
    id: "m" + Date.now() + Math.random().toString(36).slice(2, 6) + "a",
    productId, warehouseId: fromWarehouseId, delta: -qty, type: "transfer_out", serialNo: serialNo || null, note: fromNote, operatorId, timestamp, transferGroupId: groupId,
  });
  db.movements.unshift({
    id: "m" + Date.now() + Math.random().toString(36).slice(2, 6) + "b",
    productId, warehouseId: toWarehouseId, delta: qty, type: "transfer_in", serialNo: serialNo || null, note: toNote, operatorId, timestamp, transferGroupId: groupId,
  });
}

function visibleClients() {
  const u = currentUser();
  return u.role === "admin" ? db.clients : db.clients.filter(c => c.id === u.clientId);
}

function visibleMovements() {
  const u = currentUser();
  if (u.role === "admin") return db.movements;
  const whIds = warehouseIdsOfClient(u.clientId);
  return db.movements.filter(m => whIds.includes(m.warehouseId));
}

// ---- 渲染入口 ----
function render() {
  const root = document.getElementById("app");
  if (session && !currentUser()) {
    // 帳號已不存在（例如舊的登入紀錄指向已刪除的帳號），清除失效的登入狀態
    session = null;
    sessionStorage.removeItem("wms_session");
  }
  if (!session) { root.innerHTML = renderLogin(); bindLogin(); return; }
  const before = captureScroll();
  if (before) pageScrollMemory[before.page] = before;
  root.innerHTML = renderLayout();
  bindLayout();
  // 同一頁重繪（按選項、勾選、存檔）保留捲動位置；按「上一頁／儲存」回到前一頁時，回到離開時的位置
  const keep = before && before.page === view.page ? before : (restoreScrollOnce && pageScrollMemory[view.page]);
  restoreScrollOnce = false;
  if (keep) applyScroll(keep);
  if (scrollToRowId) {
    const row = document.querySelector(`[data-row-id="${CSS.escape(scrollToRowId)}"]`);
    scrollToRowId = "";
    if (row) {
      row.scrollIntoView({ block: "center" });
      row.classList.add("row-flash");
      setTimeout(() => row.classList.remove("row-flash"), 1600);
    }
  }
}

// ---- 捲動位置 ----
// 主畫面（main）和裡面可捲動的表格都記下來，重繪後依順序還原
const pageScrollMemory = {};
let restoreScrollOnce = false;
let scrollToRowId = "";
let lastRenderedPage = null;
function scrollBoxes() {
  const main = document.querySelector("main");
  return main ? [main, ...main.querySelectorAll(".overflow-auto, .overflow-x-auto, .overflow-y-auto")] : [];
}
function captureScroll() {
  const page = lastRenderedPage;
  lastRenderedPage = view.page;
  const boxes = scrollBoxes();
  if (page == null || !boxes.length) return null;
  return { page, pos: boxes.map(b => [b.scrollTop, b.scrollLeft]) };
}
function applyScroll(state) {
  scrollBoxes().forEach((b, i) => { const p = state.pos[i]; if (p) { b.scrollTop = p[0]; b.scrollLeft = p[1]; } });
}

// 登入頁的示範帳號按鈕：依目前資料庫裡實際存在的帳號產生（匯入備份後會自動帶出各客戶帳號）
function renderDemoAccountButtons() {
  const shortName = (id) => clientName(id).replace(/\s*[(（].*$/, "");
  const admins = db.users.filter(u => u.role === "admin");
  const clients = db.users.filter(u => u.role !== "admin");
  return [
    ...admins.map(u => `<button type="button" data-demo="${u.email}|${u.password}" class="demo-account-btn col-span-2 border rounded-lg py-1.5 text-xs hover:bg-slate-100 bg-slate-50 font-medium">${shortName(u.clientId) !== "-" ? shortName(u.clientId) : u.name}（管理員${u.clientId === HOST_CLIENT_ID ? "／本公司" : ""}）</button>`),
    ...clients.map(u => `<button type="button" data-demo="${u.email}|${u.password}" class="demo-account-btn border rounded-lg py-1.5 text-xs hover:bg-slate-100">${shortName(u.clientId) !== "-" ? shortName(u.clientId) : u.name}</button>`),
  ].join("");
}

// ---- 登入畫面 ----
function renderLogin() {
  return `
  <div class="min-h-screen flex items-center justify-center">
    <div class="bg-white shadow-lg rounded-2xl p-8 w-full max-w-sm">
      <h1 class="text-xl font-bold mb-1 text-slate-800">📦 震浤倉管系統</h1>
      <p class="text-sm text-slate-500 mb-6">請登入以繼續</p>
      <div class="space-y-3">
        <input id="login-email" type="email" placeholder="your@email.com" class="w-full border rounded-lg px-3 py-2 text-sm" />
        <input id="login-pw" type="password" placeholder="密碼" class="w-full border rounded-lg px-3 py-2 text-sm" />
        <button id="login-btn" class="w-full bg-slate-800 text-white rounded-lg py-2 text-sm font-medium hover:bg-slate-700">登入</button>
        <p id="login-error" class="text-red-500 text-xs hidden">帳號或密碼錯誤</p>
      </div>
      <div class="mt-6 border-t pt-4">
        <p class="font-semibold text-slate-600 text-xs mb-2">示範帳號（點擊自動填入）</p>
        <div class="grid grid-cols-2 gap-2">
          ${renderDemoAccountButtons()}
        </div>
      </div>
      <button id="show-help-btn" class="w-full text-center text-xs text-blue-600 hover:underline mt-4">📖 查看操作說明</button>
    </div>
  </div>`;
}

function bindLogin() {
  document.getElementById("login-btn").onclick = () => {
    const email = document.getElementById("login-email").value.trim();
    const pw = document.getElementById("login-pw").value;
    if (login(email, pw)) render();
    else document.getElementById("login-error").classList.remove("hidden");
  };
  document.querySelectorAll(".demo-account-btn").forEach(btn => {
    btn.onclick = () => {
      const [email, pw] = btn.dataset.demo.split("|");
      document.getElementById("login-email").value = email;
      document.getElementById("login-pw").value = pw;
      document.getElementById("login-error").classList.add("hidden");
    };
  });
  document.getElementById("show-help-btn").onclick = () => {
    document.getElementById("app").innerHTML = `
      <div class="min-h-screen bg-slate-50 p-6">
        <button id="help-back-btn" class="border rounded-xl px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 mb-4">← 返回登入</button>
        ${renderHelpContent()}
      </div>`;
    document.getElementById("help-back-btn").onclick = render;
  };
}

// ---- 主版型 ----
function renderLayout() {
  const u = currentUser();
  if (view.page === "move-in" || view.page === "move-out" || view.page === "move-transfer") moveMenuOpen = true;
  return `
  <div class="h-screen flex overflow-hidden">
    <aside class="w-56 bg-slate-800 text-slate-100 flex flex-col shrink-0 h-screen overflow-y-auto">
      <div class="p-5 border-b border-slate-700">
        <h1 class="font-bold text-lg">📦 震浤倉管系統</h1>
        <p class="text-xs text-slate-400 mt-1">${u.name}（${ROLE_LABEL[u.role]}）</p>
      </div>
      <nav class="flex-1 p-3 space-y-1 text-sm">
        <button data-nav="${u.role === "admin" ? "home" : "dashboard"}" class="nav-btn w-full text-left px-3 py-2 rounded hover:bg-slate-700">🏠 總覽</button>
        <button data-nav="inventory" class="nav-btn w-full text-left px-3 py-2 rounded hover:bg-slate-700">📦 庫存總覽</button>
        <button data-nav="movements" class="nav-btn w-full text-left px-3 py-2 rounded hover:bg-slate-700">📜 異動紀錄</button>
        ${u.role === "admin" ? `
        <div>
          <button id="move-toggle-btn" class="w-full text-left px-3 py-2 rounded hover:bg-slate-700 flex items-center justify-between">
            <span>＋ 異動</span><span class="text-xs">${moveMenuOpen ? "▾" : "▸"}</span>
          </button>
          ${moveMenuOpen ? `
            <button data-nav="move-in" class="nav-btn w-full text-left pl-8 pr-3 py-2 rounded hover:bg-slate-700 ${view.page === "move-in" ? "bg-slate-700" : ""}">📥 入庫</button>
            <button data-nav="move-out" class="nav-btn w-full text-left pl-8 pr-3 py-2 rounded hover:bg-slate-700 ${view.page === "move-out" ? "bg-slate-700" : ""}">📤 出庫</button>
            <button data-nav="move-transfer" class="nav-btn w-full text-left pl-8 pr-3 py-2 rounded hover:bg-slate-700 ${view.page === "move-transfer" ? "bg-slate-700" : ""}">🔀 調撥</button>
          ` : ""}
        </div>` : ""}
        ${u.role === "admin" ? `<button data-nav="products" class="nav-btn w-full text-left px-3 py-2 rounded hover:bg-slate-700">🏷 料號管理</button>` : ""}
        ${renderFinanceNav()}
        ${renderHrNav()}
        ${u.role === "admin" ? `<button data-nav="admin" class="nav-btn w-full text-left px-3 py-2 rounded hover:bg-slate-700">⚙ 管理後台</button>` : ""}
        <button data-nav="help" class="nav-btn w-full text-left px-3 py-2 rounded hover:bg-slate-700">📖 操作說明</button>
      </nav>
      <div class="p-3 border-t border-slate-700">
        <button id="logout-btn" class="w-full text-left px-3 py-2 rounded hover:bg-slate-700 text-sm text-slate-300">🚪 登出</button>
      </div>
    </aside>
    <main class="flex-1 p-6 overflow-auto">
      <div class="flex items-center justify-between mb-4">
        <button id="back-btn" class="border rounded-xl px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 ${navHistory.length ? "" : "invisible"}">← 上一頁</button>
        <h2 class="text-lg font-bold text-slate-800">${getPageTitle()}</h2>
      </div>
      ${renderPage()}
    </main>
  </div>`;
}

function getPageTitle() {
  if (view.page.startsWith("fin-")) return financeTitle();
  if (view.page.startsWith("hr-")) return hrTitle();
  switch (view.page) {
    case "home": return "";
    case "client-settings": {
      const c = db.clients.find(x => x.id === view.editClientId);
      return c ? `${c.name}　設定` : "客戶設定";
    }
    case "client-new": return "新增客戶";
    case "dashboard": {
      const u = currentUser();
      const clientId = u.role === "admin" ? view.filterClientId : u.clientId;
      return clientId ? `${clientName(clientId)}－庫存狀況` : "客戶儀表板";
    }
    case "inventory": {
      const u = currentUser();
      const isAdmin = u.role === "admin";
      const filterWarehouseId = isAdmin
        ? view.filterWarehouseId
        : (view.filterWarehouseId && clientOfWarehouse(view.filterWarehouseId) === u.clientId ? view.filterWarehouseId : null);
      if (filterWarehouseId) return `${warehouseName(filterWarehouseId)}－庫存狀況`;
      if (!isAdmin) return `${clientName(u.clientId)}－庫存總覽`;
      return "庫存總覽";
    }
    case "movements": return "異動紀錄";
    case "item-detail": return view.itemSerial ? "貨品明細" : "料號明細";
    case "move-in": return "入庫（即時異動）";
    case "move-out": return "出庫（即時異動）";
    case "move-transfer": return "調撥（倉庫間移轉庫存）";
    case "products": return "料號管理";
    case "admin": return "管理後台";
    case "help": return "操作說明";
    default: return "";
  }
}

function renderPage() {
  if (view.page.startsWith("fin-")) return renderFinancePage();
  if (view.page.startsWith("hr-")) return renderHrPage();
  switch (view.page) {
    case "home": return renderHome();
    case "client-settings": return renderClientSettings();
    case "client-new": return renderClientNew();
    case "dashboard": return renderDashboardPage();
    case "inventory": return renderInventory();
    case "movements": return renderMovements();
    case "item-detail": return renderItemDetail();
    case "move-in": return renderMoveForm("inbound");
    case "move-out": return renderMoveForm("outbound");
    case "move-transfer": return renderTransferForm();
    case "products": return renderProducts();
    case "admin": return renderAdmin();
    case "help": return renderHelpContent();
    default: return "";
  }
}

// ---- 首頁：總覽（管理員可直接在此管理客戶與倉庫） ----
function renderHome() {
  const u = currentUser();
  const clients = visibleClients();
  const isAdmin = u.role === "admin";

  return `
  ${isAdmin ? `<div class="flex justify-end mb-4"><button id="add-client-btn" class="border rounded-xl px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">➕ 新增客戶</button></div>` : ""}
  <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
    ${clients.map(c => {
      return `
      <div class="bg-white rounded-xl shadow-sm p-4 relative">
        <div class="grid grid-cols-6 gap-2 items-stretch">
          <button data-goto-client="${c.id}" class="goto-client-inventory ${isAdmin ? "col-span-5" : "col-span-6"} flex items-center gap-2 border rounded-lg p-2 hover:border-blue-400 hover:bg-blue-50 text-left">
            ${c.logoUrl
              ? `<img src="${c.logoUrl}" class="w-20 h-12 object-contain rounded shrink-0" alt="${c.name} logo"/>`
              : `<span class="text-3xl shrink-0">🏢</span>`}
            <span class="text-sm font-semibold text-slate-800">${c.name}</span>
          </button>
          ${isAdmin ? `<button data-edit-client="${c.id}" class="edit-client-btn col-span-1 flex items-center justify-center border rounded-lg text-slate-400 hover:text-blue-600 hover:border-blue-400 hover:bg-blue-50 text-xl">⚙</button>` : ""}
        </div>
      </div>`;
    }).join("") || `<p class="text-slate-400 text-sm">尚無資料</p>`}
  </div>`;
}

function bindHome() {
  const u = currentUser();
  document.querySelectorAll(".goto-client-inventory").forEach(btn => {
    btn.onclick = () => {
      navigateTo({ page: "dashboard", filterClientId: btn.dataset.gotoClient, filterWarehouseId: null });
    };
  });
  bindGotoWarehouseButtons();
  if (u.role !== "admin") return;
  document.getElementById("add-client-btn").onclick = () => {
    draftNewClient = { name: "", contact: "", phone: "", address: "", logoUrl: "", warehouses: [...STANDARD_WAREHOUSE_NAMES] };
    navigateTo({ page: "client-new" });
  };
  document.querySelectorAll(".edit-client-btn").forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      navigateTo({ page: "client-settings", editClientId: btn.dataset.editClient });
    };
  });
}

// ---- 客戶設定（管理員：編輯聯絡資料、LOGO、管理倉庫） ----
function renderClientSettings() {
  const c = db.clients.find(x => x.id === view.editClientId);
  if (!c) return `<p class="text-slate-400">找不到客戶</p>`;
  const whs = warehousesOfClient(c.id);

  return `
  <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-5xl items-stretch">
    <div class="bg-white rounded-xl shadow-sm p-6 flex flex-col">
      <p class="font-semibold text-sm text-slate-700 mb-3">LOGO</p>
      <div class="flex items-center gap-3 mb-4">
        ${c.logoUrl
          ? `<img src="${c.logoUrl}" class="w-40 h-14 object-contain rounded" alt="${c.name} logo"/>`
          : `<span class="text-3xl">🏢</span>`}
      </div>
      <label class="inline-block border rounded-lg px-4 py-2 text-sm hover:bg-slate-100 cursor-pointer self-start">
        ${c.logoUrl ? "更換 LOGO" : "上傳 LOGO"}
        <input type="file" accept="image/*" class="hidden set-logo-input" data-client="${c.id}"/>
      </label>
    </div>

    <div class="bg-white rounded-xl shadow-sm p-6">
      <div class="flex items-center justify-between mb-3">
        <p class="font-semibold text-sm text-slate-700">倉庫管理</p>
        <button id="add-warehouse-btn" class="text-xs text-blue-600 hover:underline">＋ 新增倉庫</button>
      </div>
      <ul class="text-sm text-slate-600 space-y-2">
        ${whs.map(w => `
          <li class="flex items-center justify-between border rounded-lg px-3 py-2">
            <span>📦 ${w.name}</span>
            <span class="flex items-center gap-2">
              <button data-rename-warehouse="${w.id}" class="rename-warehouse-btn text-xs text-blue-600 hover:underline">改名</button>
              <button data-delete-warehouse="${w.id}" class="delete-warehouse-btn text-xs text-rose-500 hover:underline">刪除</button>
            </span>
          </li>`).join("") || `<li class="text-xs text-slate-400">尚無倉庫</li>`}
      </ul>
    </div>

    <div class="bg-white rounded-xl shadow-sm p-6 lg:col-span-2">
      <p class="font-semibold text-sm text-slate-700 mb-3">公司資料</p>
      <div class="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label class="text-xs text-slate-500">聯絡人</label>
          <input id="client-contact" class="w-full border rounded-lg px-3 py-2 text-sm mt-1" value="${c.contact || ""}" placeholder="聯絡人姓名"/>
        </div>
        <div>
          <label class="text-xs text-slate-500">電話</label>
          <input id="client-phone" class="w-full border rounded-lg px-3 py-2 text-sm mt-1" value="${c.phone || ""}" placeholder="聯絡電話"/>
        </div>
      </div>
      <div class="mb-3">
        <label class="text-xs text-slate-500">地址</label>
        <input id="client-address" class="w-full border rounded-lg px-3 py-2 text-sm mt-1" value="${c.address || ""}" placeholder="公司地址"/>
      </div>
      <button id="save-client-btn" class="bg-slate-800 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-700">儲存</button>
      <p id="client-settings-msg" class="text-xs hidden mt-2"></p>
    </div>

    ${c.id !== HOST_CLIENT_ID ? `
    <div class="bg-white rounded-xl shadow-sm p-6 border border-rose-200 lg:col-span-2">
      <p class="font-semibold text-sm text-rose-700 mb-2">刪除客戶</p>
      <p class="text-xs text-slate-500 mb-3">若客戶旗下任一倉庫尚有庫存，需先清空庫存才能刪除；刪除後會一併移除旗下所有倉庫。</p>
      <button id="delete-client-btn" class="border border-rose-300 text-rose-600 rounded-lg px-4 py-2 text-sm hover:bg-rose-50">刪除此客戶</button>
    </div>` : ""}
  </div>`;
}

function bindClientSettings() {
  const c = db.clients.find(x => x.id === view.editClientId);
  document.querySelector(".set-logo-input").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      c.logoUrl = reader.result;
      saveDB(db);
      render();
    };
    reader.readAsDataURL(file);
  };
  document.getElementById("save-client-btn").onclick = () => {
    c.contact = document.getElementById("client-contact").value.trim();
    c.phone = document.getElementById("client-phone").value.trim();
    c.address = document.getElementById("client-address").value.trim();
    saveDB(db);
    showMsg("client-settings-msg", "已儲存");
  };
  document.getElementById("add-warehouse-btn").onclick = () => {
    appPrompt("請輸入倉庫名稱", "", name => {
      if (!name) return;
      db.warehouses.push({ id: "w" + Date.now(), clientId: c.id, name });
      saveDB(db);
      render();
    });
  };
  document.querySelectorAll(".rename-warehouse-btn").forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.renameWarehouse;
      const wh = db.warehouses.find(w => w.id === id);
      appPrompt("請輸入新的倉庫名稱", wh.name, name => {
        if (!name) return;
        wh.name = name;
        saveDB(db);
        render();
      });
    };
  });
  document.querySelectorAll(".delete-warehouse-btn").forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.deleteWarehouse;
      const hasStock = db.serialUnits.some(s => s.warehouseId === id);
      if (hasStock) {
        alert("此倉庫尚有庫存（庫存不為 0），無法刪除，請先將庫存異動清空");
        return;
      }
      appConfirm(`確定要刪除「${warehouseName(id)}」嗎？`, () => {
        db.warehouses = db.warehouses.filter(w => w.id !== id);
        db.serialUnits = db.serialUnits.filter(s => s.warehouseId !== id);
        saveDB(db);
        render();
      }, { okLabel: "刪除", danger: true });
    };
  });
  document.getElementById("delete-client-btn")?.addEventListener("click", () => {
    const whIds = warehouseIdsOfClient(c.id);
    const hasStock = db.serialUnits.some(s => whIds.includes(s.warehouseId));
    if (hasStock) {
      alert("此客戶旗下倉庫尚有庫存，無法刪除，請先將庫存異動清空");
      return;
    }
    appConfirm(`確定要刪除客戶「${c.name}」嗎？此動作將一併移除旗下所有倉庫。`, () => {
      db.warehouses = db.warehouses.filter(w => w.clientId !== c.id);
      db.users = db.users.filter(u => u.clientId !== c.id);
      db.clients = db.clients.filter(x => x.id !== c.id);
      saveDB(db);
      view.page = "home";
      render();
    }, { okLabel: "刪除", danger: true });
  });
}

// ---- 新增客戶（管理員：填寫資料、上傳 LOGO，建立後自動配置六個標準倉庫） ----
let draftNewClient = { name: "", contact: "", phone: "", address: "", logoUrl: "", warehouses: [...STANDARD_WAREHOUSE_NAMES] };

function renderClientNew() {
  const c = draftNewClient;
  return `
  <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-5xl items-stretch">
    <div class="bg-white rounded-xl shadow-sm p-6 flex flex-col">
      <p class="font-semibold text-sm text-slate-700 mb-3">LOGO</p>
      <div class="flex items-center gap-3 mb-4">
        ${c.logoUrl
          ? `<img src="${c.logoUrl}" class="w-40 h-14 object-contain rounded" alt="logo"/>`
          : `<span class="text-3xl">🏢</span>`}
      </div>
      <label class="inline-block border rounded-lg px-4 py-2 text-sm hover:bg-slate-100 cursor-pointer self-start">
        ${c.logoUrl ? "更換 LOGO" : "上傳 LOGO"}
        <input type="file" accept="image/*" class="hidden set-new-logo-input"/>
      </label>
    </div>

    <div class="bg-white rounded-xl shadow-sm p-6">
      <div class="flex items-center justify-between mb-3">
        <p class="font-semibold text-sm text-slate-700">倉庫管理</p>
        <button id="add-new-client-warehouse-btn" class="text-xs text-blue-600 hover:underline">＋ 新增倉庫</button>
      </div>
      <ul class="text-sm text-slate-600 space-y-2">
        ${c.warehouses.map((name, i) => `
          <li class="flex items-center justify-between border rounded-lg px-3 py-2">
            <span>📦 ${name}</span>
            <span class="flex items-center gap-2">
              <button data-rename-new-warehouse="${i}" class="rename-new-client-warehouse-btn text-xs text-blue-600 hover:underline">改名</button>
              <button data-remove-new-warehouse="${i}" class="remove-new-client-warehouse-btn text-xs text-rose-500 hover:underline">移除</button>
            </span>
          </li>`).join("") || `<li class="text-xs text-slate-400">尚無倉庫</li>`}
      </ul>
    </div>

    <div class="bg-white rounded-xl shadow-sm p-6 lg:col-span-2">
      <p class="font-semibold text-sm text-slate-700 mb-3">公司資料</p>
      <div class="mb-3">
        <label class="text-xs text-slate-500">客戶公司名稱</label>
        <input id="new-client-name" class="w-full border rounded-lg px-3 py-2 text-sm mt-1" value="${c.name}" placeholder="必填"/>
      </div>
      <div class="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label class="text-xs text-slate-500">聯絡人</label>
          <input id="new-client-contact" class="w-full border rounded-lg px-3 py-2 text-sm mt-1" value="${c.contact}" placeholder="聯絡人姓名"/>
        </div>
        <div>
          <label class="text-xs text-slate-500">電話</label>
          <input id="new-client-phone" class="w-full border rounded-lg px-3 py-2 text-sm mt-1" value="${c.phone}" placeholder="聯絡電話"/>
        </div>
      </div>
      <div class="mb-3">
        <label class="text-xs text-slate-500">地址</label>
        <input id="new-client-address" class="w-full border rounded-lg px-3 py-2 text-sm mt-1" value="${c.address}" placeholder="公司地址"/>
      </div>
      <button id="create-client-btn" class="bg-slate-800 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-700">建立客戶</button>
      <p id="new-client-msg" class="text-xs hidden mt-2"></p>
    </div>
  </div>`;
}

function bindClientNew() {
  [["new-client-name", "name"], ["new-client-contact", "contact"], ["new-client-phone", "phone"], ["new-client-address", "address"]].forEach(([id, key]) => {
    document.getElementById(id).oninput = (e) => { draftNewClient[key] = e.target.value; };
  });
  document.querySelector(".set-new-logo-input").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      draftNewClient.logoUrl = reader.result;
      render();
    };
    reader.readAsDataURL(file);
  };
  document.getElementById("create-client-btn").onclick = () => {
    const name = document.getElementById("new-client-name").value.trim();
    if (!name) { showMsg("new-client-msg", "請輸入客戶公司名稱", true); return; }
    const clientId = "c" + Date.now();
    db.clients.push({
      id: clientId,
      name,
      contact: document.getElementById("new-client-contact").value.trim(),
      phone: document.getElementById("new-client-phone").value.trim(),
      address: document.getElementById("new-client-address").value.trim(),
      logoUrl: draftNewClient.logoUrl || undefined,
    });
    draftNewClient.warehouses.forEach(whName => {
      db.warehouses.push({ id: "w" + Date.now() + Math.random().toString(36).slice(2, 6), clientId, name: whName });
    });
    saveDB(db);
    draftNewClient = { name: "", contact: "", phone: "", address: "", logoUrl: "", warehouses: [...STANDARD_WAREHOUSE_NAMES] };
    view.page = "home";
    render();
  };
  document.getElementById("add-new-client-warehouse-btn").onclick = () => {
    appPrompt("請輸入倉庫名稱", "", name => {
      if (!name) return;
      draftNewClient.warehouses.push(name);
      render();
    });
  };
  document.querySelectorAll(".remove-new-client-warehouse-btn").forEach(btn => {
    btn.onclick = () => {
      draftNewClient.warehouses.splice(+btn.dataset.removeNewWarehouse, 1);
      render();
    };
  });
  document.querySelectorAll(".rename-new-client-warehouse-btn").forEach(btn => {
    btn.onclick = () => {
      const idx = +btn.dataset.renameNewWarehouse;
      appPrompt("請輸入新的倉庫名稱", draftNewClient.warehouses[idx], name => {
        if (!name) return;
        draftNewClient.warehouses[idx] = name;
        render();
      });
    };
  });
}

// ---- 客戶儀表板（庫存總覽頁面：某客戶的整體狀況） ----
function isTodayTimestamp(timestamp) {
  const todayPrefix = isoToStamp(todayISO());
  return timestamp.startsWith(todayPrefix);
}

function renderClientDashboard(client, whIds) {
  const todayMovements = db.movements.filter(m => whIds.includes(m.warehouseId) && isTodayTimestamp(m.timestamp));
  const todayIn = todayMovements.filter(m => m.type === "inbound").reduce((s, m) => s + m.delta, 0);
  const todayOut = todayMovements.filter(m => m.type === "outbound").reduce((s, m) => s - m.delta, 0);
  const todayTransfer = todayMovements.filter(m => m.type === "transfer_in" || m.type === "transfer_out").length;

  const whs = warehousesOfClient(client.id);
  const totalItems = db.products.filter(p => totalStock(p.id, whIds) > 0).length;
  const lowStockItems = db.products.filter(p => {
    const qty = totalStock(p.id, whIds);
    return qty > 0 && qty < p.safetyStock;
  }).length;

  return `
  <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
    <div class="bg-white rounded-xl shadow-sm p-4">
      <p class="text-xs text-slate-400">倉庫數</p>
      <p class="text-2xl font-bold text-slate-800 mt-1">${whs.length}</p>
    </div>
    <div class="bg-white rounded-xl shadow-sm p-4">
      <p class="text-xs text-slate-400">在庫品項數</p>
      <p class="text-2xl font-bold text-slate-800 mt-1">${totalItems}</p>
    </div>
    <div class="bg-white rounded-xl shadow-sm p-4">
      <p class="text-xs text-slate-400">低於安全庫存</p>
      <p class="text-2xl font-bold ${lowStockItems ? "text-rose-600" : "text-slate-800"} mt-1">${lowStockItems}</p>
    </div>
    <div class="bg-white rounded-xl shadow-sm p-4">
      <p class="text-xs text-slate-400">今日異動</p>
      <p class="text-2xl font-bold text-slate-800 mt-1">${todayMovements.length}</p>
      <p class="text-[11px] text-slate-400 mt-0.5">入庫 +${todayIn}　出庫 -${todayOut}　調撥 ${todayTransfer}</p>
    </div>
  </div>

  <p class="font-semibold text-sm text-slate-700 mb-2">各倉庫庫存狀況</p>
  <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
    ${whs.map(w => {
      const itemCount = db.products.filter(p => stockOf(p.id, w.id) > 0).length;
      const lowCount = db.products.filter(p => stockOf(p.id, w.id) > 0 && stockOf(p.id, w.id) < p.safetyStock).length;
      const totalQty = db.products.reduce((s, p) => s + stockOf(p.id, w.id), 0);
      return `
      <button data-goto-warehouse="${w.id}" class="goto-warehouse-inventory bg-white rounded-xl shadow-sm p-3 text-left hover:ring-2 hover:ring-blue-400">
        <p class="text-sm font-medium text-slate-700">📦 ${w.name}</p>
        <p class="text-xs text-slate-400 mt-1">${itemCount} 個品項　共 ${totalQty} 件</p>
        ${lowCount ? `<p class="text-xs text-rose-500 mt-0.5">⚠️ ${lowCount} 項低於安全庫存</p>` : ""}
      </button>`;
    }).join("") || `<p class="text-xs text-slate-400 col-span-4">尚無倉庫</p>`}
  </div>

  <p class="font-semibold text-sm text-slate-700 mb-2">今日異動明細</p>
  <div class="bg-white rounded-xl shadow-sm overflow-hidden mb-6">
    <table class="w-full text-sm">
      <thead class="bg-slate-100 text-slate-600 text-left">
        <tr><th class="px-4 py-2">日期</th><th class="px-4 py-2">倉庫</th><th class="px-4 py-2">類型</th><th class="px-4 py-2">Material</th><th class="px-4 py-2">序號</th><th class="px-4 py-2">數量</th></tr>
      </thead>
      <tbody>
        ${todayMovements.slice(0, 10).map(m => `
          <tr class="item-row-link border-t hover:bg-slate-50 cursor-pointer" data-product="${m.productId}" data-warehouse="${m.warehouseId}" data-serial="${m.serialNo || ""}">
            <td class="px-4 py-2 text-xs text-slate-500">${dateOnly(m.timestamp)}</td>
            <td class="px-4 py-2">${warehouseName(m.warehouseId)}</td>
            <td class="px-4 py-2">${TYPE_LABEL[m.type] || m.type}</td>
            <td class="px-4 py-2 font-mono text-xs">${productSkuOf(m.productId)}</td>
            <td class="px-4 py-2 font-mono text-xs ${m.serialNo ? "item-serial-cell text-blue-600 hover:underline" : ""}">${m.serialNo || "-"}</td>
            <td class="px-4 py-2 font-semibold ${m.delta < 0 ? "text-rose-600" : "text-emerald-600"}">${m.delta > 0 ? "+" : ""}${m.delta}</td>
          </tr>`).join("") || `<tr><td colspan="6" class="px-4 py-8 text-center text-slate-400">今天還沒有異動</td></tr>`}
      </tbody>
    </table>
  </div>`;
}

// ---- 客戶儀表板頁面 ----
function renderDashboardPage() {
  const u = currentUser();
  const clientId = u.role === "admin" ? view.filterClientId : u.clientId;
  const client = clientId ? db.clients.find(c => c.id === clientId) : null;
  if (!client) return `<p class="text-slate-400">請從總覽點選一間客戶公司</p>`;
  const whIds = warehouseIdsOfClient(client.id);

  return `
  <div class="flex items-center gap-2 mb-4">
    ${client.logoUrl
      ? `<img src="${client.logoUrl}" class="w-20 h-12 object-contain rounded shrink-0" alt="${client.name} logo"/>`
      : `<span class="text-3xl shrink-0">🏢</span>`}
    <p class="font-semibold text-slate-800">${client.name}</p>
  </div>
  ${renderClientDashboard(client, whIds)}`;
}

function bindDashboardPage() {
  bindGotoWarehouseButtons();
  bindItemLinks();
}

// ---- 共用：多選篩選核取方塊 ----
// 依目前選擇的客戶（可複選）縮小倉庫選項範圍；倉庫名稱重複時在前面標註客戶名稱以利區分
function buildWarehouseFilterOptions(whIds, selectedClientIds) {
  let ids = whIds;
  if (selectedClientIds && selectedClientIds.length) {
    ids = ids.filter(id => selectedClientIds.includes(clientOfWarehouse(id)));
  }
  const nameCounts = {};
  ids.forEach(id => {
    const n = warehouseName(id);
    nameCounts[n] = (nameCounts[n] || 0) + 1;
  });
  return ids.map(id => {
    const n = warehouseName(id);
    const label = nameCounts[n] > 1 ? `${clientName(clientOfWarehouse(id))}－${n}` : n;
    return { id, name: label };
  });
}

function renderCheckboxFilterGroup(prefixClass, options, selectedIds, emptyLabel) {
  return `
  <div class="border rounded-lg p-2 max-h-[104px] overflow-auto w-48">
    ${options.map(o => `
      <label class="flex items-center gap-1.5 text-xs py-0.5 cursor-pointer">
        <input type="checkbox" class="${prefixClass}" value="${o.id}" ${selectedIds.includes(o.id) ? "checked" : ""}/>
        <span class="truncate">${o.name}</span>
      </label>`).join("") || `<p class="text-xs text-slate-400">${emptyLabel}</p>`}
  </div>`;
}


// ---- 共用：Excel 風格欄位標題篩選（點標題旁的 ▼ 展開選單） ----
let colMenu = { id: null, search: "" };
const COLUMN_FILTERS = { inv: () => inventoryFilter, mov: () => movementsFilter };

// kind: "list"（核取清單，cfg.options/cfg.selected）、"text"（關鍵字，cfg.value）、"date"（日期區間，cfg.from/cfg.to）
// 起迄日期剛好是某一整年或某一整月時，回傳那個年、月（給日期篩選的年／月下拉選單顯示目前選的）
function dateRangeYearMonth(from, to) {
  if (!from || !to || from.slice(0, 4) !== to.slice(0, 4)) return { year: "", month: "" };
  const y = from.slice(0, 4);
  if (from === `${y}-01-01` && to === `${y}-12-31`) return { year: y, month: "" };
  const m = from.slice(5, 7);
  if (from === `${y}-${m}-01` && to === monthLastDay(y, m)) return { year: y, month: m };
  return { year: "", month: "" };
}
function monthLastDay(y, m) { return `${y}-${m}-${String(new Date(Number(y), Number(m), 0).getDate()).padStart(2, "0")}`; }
function renderHeaderFilter(scope, key, label, kind, cfg) {
  const menuId = scope + ":" + key;
  const open = colMenu.id === menuId;
  const active = kind === "list" ? cfg.selected.length > 0 : kind === "text" ? !!cfg.value : !!(cfg.from || cfg.to);
  let body = "";
  if (open) {
    if (kind === "list") {
      const sq = colMenu.search.trim().toLowerCase();
      const shown = cfg.options.filter(o => !sq || String(o.name).toLowerCase().includes(sq));
      body = `
        <input class="col-menu-search border rounded px-2 py-1 text-xs w-full" placeholder="搜尋選項" value="${colMenu.search}"/>
        <div class="flex gap-3 text-xs my-1.5">
          <button class="col-menu-all text-blue-600 hover:underline" data-scope="${scope}" data-key="${key}">全選</button>
          <button class="col-menu-none text-blue-600 hover:underline" data-scope="${scope}" data-key="${key}">清除</button>
        </div>
        <div class="max-h-56 overflow-auto">
          ${shown.map(o => `
          <label class="flex items-center gap-1.5 text-xs py-0.5 cursor-pointer">
            <input type="checkbox" class="col-menu-check" data-scope="${scope}" data-key="${key}" value="${o.id}" ${cfg.selected.includes(o.id) ? "checked" : ""}/>
            <span class="truncate">${o.name}</span>
          </label>`).join("") || `<p class="text-xs text-slate-400">沒有符合的選項</p>`}
        </div>`;
    } else if (kind === "text") {
      body = `
        <input class="col-menu-text border rounded px-2 py-1 text-xs w-full" data-scope="${scope}" data-key="${key}" placeholder="輸入關鍵字" value="${cfg.value}"/>
        <button class="col-menu-text-clear text-xs text-blue-600 hover:underline mt-1.5" data-scope="${scope}" data-key="${key}">清除</button>`;
    } else {
      // 快速選年、月：選了就把起迄日期設成那一年或那個月的第一天到最後一天
      const ym = dateRangeYearMonth(cfg.from, cfg.to);
      const thisYear = Number(todayISO().slice(0, 4));
      const years = [...new Set([...(cfg.years || []), thisYear, ym.year].map(Number).filter(Boolean))].sort((a, b) => b - a);
      body = `
        <div class="flex gap-1.5 mb-2">
          <select class="col-menu-ym col-menu-year border rounded px-1.5 py-1 text-xs flex-1" data-scope="${scope}" data-from="${cfg.fromKey}" data-to="${cfg.toKey}" aria-label="選擇年">
            <option value="">選年</option>
            ${years.map(y => `<option value="${y}" ${String(y) === ym.year ? "selected" : ""}>${y} 年</option>`).join("")}
          </select>
          <select class="col-menu-ym col-menu-month border rounded px-1.5 py-1 text-xs flex-1" data-scope="${scope}" data-from="${cfg.fromKey}" data-to="${cfg.toKey}" aria-label="選擇月">
            <option value="">整年</option>
            ${Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")).map(m => `<option value="${m}" ${m === ym.month ? "selected" : ""}>${Number(m)} 月</option>`).join("")}
          </select>
        </div>
        <label class="text-xs text-slate-500">日期起</label>
        <input type="date" class="col-menu-date border rounded px-2 py-1 text-xs w-full mb-1.5" data-scope="${scope}" data-key="${cfg.fromKey}" value="${cfg.from}"/>
        <label class="text-xs text-slate-500">日期迄</label>
        <input type="date" class="col-menu-date border rounded px-2 py-1 text-xs w-full" data-scope="${scope}" data-key="${cfg.toKey}" value="${cfg.to}"/>
        <button class="col-menu-date-clear text-xs text-blue-600 hover:underline mt-1.5" data-scope="${scope}" data-from="${cfg.fromKey}" data-to="${cfg.toKey}">清除</button>`;
    }
  }
  // cfg.sort（{ dir: "asc" | "desc" | "" }）有給時，選單最上面多「升冪／降冪」排序，標題旁顯示目前排序方向
  if (open && cfg.sort) {
    const sb = (dir, text) => `<button class="col-sort-btn flex-1 border rounded px-2 py-1 text-xs ${cfg.sort.dir === dir ? "bg-slate-800 text-white border-slate-800" : "hover:bg-slate-100"}" data-scope="${scope}" data-key="${key}" data-dir="${dir}">${text}</button>`;
    body = `<div class="flex gap-1.5 mb-2 pb-2 border-b">${sb("asc", "↑ 升冪")}${sb("desc", "↓ 降冪")}</div>` + body;
  }
  const sortMark = cfg.sort && cfg.sort.dir ? `<span class="text-xs text-blue-600 ml-0.5" title="${cfg.sort.dir === "asc" ? "升冪" : "降冪"}排序">${cfg.sort.dir === "asc" ? "↑" : "↓"}</span>` : "";
  return `
  <th class="px-4 py-2 relative whitespace-nowrap">
    <span>${label}</span>${sortMark}
    <button class="col-filter-btn ml-1 text-xs ${active ? "text-blue-600" : "text-slate-400 hover:text-slate-600"}" data-menu="${menuId}" title="篩選${label}">${active ? "▼●" : "▼"}</button>
    ${open ? `<div class="col-menu absolute z-30 left-0 bottom-full mb-1 bg-white border rounded-lg shadow-lg p-2 w-56 font-normal text-slate-700 whitespace-normal">${body}</div>` : ""}
  </th>`;
}

// 沒有篩選選單的欄位（例如金額）：點標題就排序，第一次升冪、再點降冪
const COLUMN_SORTS = {};   // scope → (key, dir) => 設定排序
function renderSortHeader(scope, key, label, sort, thClass) {
  const on = sort && sort.key === key;
  const next = on && sort.dir === "asc" ? "desc" : "asc";
  return `<th class="${thClass}"><button type="button" class="col-sort-th whitespace-nowrap hover:text-slate-900" data-scope="${scope}" data-key="${key}" data-dir="${next}" title="點一下${next === "asc" ? "升冪" : "降冪"}排序">${label}<span class="text-xs ml-0.5 ${on ? "text-blue-600" : "text-slate-300"}">${on ? (sort.dir === "asc" ? "↑" : "↓") : "⇅"}</span></button></th>`;
}

// 選單固定往上展開；上方空間不夠（會被切掉）時，把表格往下推出足夠的空間，避免遮住下方資料
function placeColumnMenu() {
  const menu = document.querySelector(".col-menu");
  if (!menu) return;
  const scroller = menu.closest("main") || document.documentElement;
  const topLimit = scroller === document.documentElement ? 0 : scroller.getBoundingClientRect().top;
  const wrap = menu.closest("table").parentElement;
  wrap.style.marginTop = "0px";
  const deficit = topLimit - menu.getBoundingClientRect().top;
  if (deficit > 0) wrap.style.marginTop = (deficit + 20) + "px"; // 上方工具列的 mb-3 會與此 margin 合併，所以多補 12px
}

function refocus(selector) {
  const el = document.querySelector(selector);
  if (el) { el.focus({ preventScroll: true }); el.setSelectionRange(el.value.length, el.value.length); }
  placeColumnMenu();
}

let columnFilterOutsideBound = false;
function bindColumnFilters() {
  if (!columnFilterOutsideBound) {
    columnFilterOutsideBound = true;
    document.addEventListener("click", (e) => {
      if (colMenu.id && !e.target.closest(".col-menu") && !e.target.closest(".col-filter-btn")) {
        colMenu = { id: null, search: "" };
        render();
      }
    });
  }
  document.querySelectorAll(".col-sort-btn, .col-sort-th").forEach(btn => {
    btn.onclick = () => {
      const set = COLUMN_SORTS[btn.dataset.scope];
      if (!set) return;
      set(btn.dataset.key, btn.dataset.dir);
      colMenu = { id: null, search: "" };
      render();
    };
  });
  document.querySelectorAll(".col-filter-btn").forEach(btn => {
    btn.onclick = () => {
      colMenu = colMenu.id === btn.dataset.menu ? { id: null, search: "" } : { id: btn.dataset.menu, search: "" };
      render();
      refocus(".col-menu-search, .col-menu-text");
    };
  });
  placeColumnMenu();
  const search = document.querySelector(".col-menu-search");
  // 注音、倉頡等中文輸入法：選字還沒完成（isComposing）時不重畫，否則注音會被當成文字打進去；選完字（compositionend）才篩選
  if (search) {
    const apply = () => { colMenu.search = search.value; render(); refocus(".col-menu-search"); };
    search.oninput = (e) => { if (!e.isComposing) apply(); };
    search.addEventListener("compositionend", apply);
  }
  document.querySelectorAll(".col-menu-check").forEach(cb => {
    cb.onchange = (e) => {
      const f = COLUMN_FILTERS[cb.dataset.scope]();
      const k = cb.dataset.key;
      if (e.target.checked) f[k].push(e.target.value);
      else f[k] = f[k].filter(v => v !== e.target.value);
      render();
    };
  });
  document.querySelectorAll(".col-menu-all, .col-menu-none").forEach(btn => {
    btn.onclick = () => {
      const f = COLUMN_FILTERS[btn.dataset.scope]();
      const k = btn.dataset.key;
      if (btn.classList.contains("col-menu-none")) f[k] = [];
      else {
        const shown = [...document.querySelectorAll(".col-menu-check")].map(c => c.value);
        f[k] = [...new Set([...f[k], ...shown])];
      }
      render();
    };
  });
  document.querySelectorAll(".col-menu-text").forEach(inp => {
    const apply = () => {
      COLUMN_FILTERS[inp.dataset.scope]()[inp.dataset.key] = inp.value;
      render();
      refocus(".col-menu-text");
    };
    inp.oninput = (e) => { if (!e.isComposing) apply(); };
    inp.addEventListener("compositionend", apply);
  });
  document.querySelectorAll(".col-menu-text-clear").forEach(btn => {
    btn.onclick = () => { COLUMN_FILTERS[btn.dataset.scope]()[btn.dataset.key] = ""; render(); };
  });
  document.querySelectorAll(".col-menu-date").forEach(inp => {
    inp.onchange = (e) => { COLUMN_FILTERS[inp.dataset.scope]()[inp.dataset.key] = e.target.value; render(); };
  });
  document.querySelectorAll(".col-menu-ym").forEach(sel => {
    sel.onchange = () => {
      const menu = sel.closest(".col-menu");
      const m = menu.querySelector(".col-menu-month").value;
      const y = menu.querySelector(".col-menu-year").value || (m ? todayISO().slice(0, 4) : "");   // 只選月份時用今年
      const f = COLUMN_FILTERS[sel.dataset.scope]();
      if (!y) { f[sel.dataset.from] = ""; f[sel.dataset.to] = ""; }
      else if (!m) { f[sel.dataset.from] = `${y}-01-01`; f[sel.dataset.to] = `${y}-12-31`; }
      else { f[sel.dataset.from] = `${y}-${m}-01`; f[sel.dataset.to] = monthLastDay(y, m); }
      render();
    };
  });
  document.querySelectorAll(".col-menu-date-clear").forEach(btn => {
    btn.onclick = () => {
      const f = COLUMN_FILTERS[btn.dataset.scope]();
      f[btn.dataset.from] = ""; f[btn.dataset.to] = "";
      render();
    };
  });
}


// ---- 共用：分頁（列表資料量大時，一次只畫一頁，避免畫面卡頓） ----
const PAGE_SIZE = 100;
const pageState = { inv: { page: 0, sig: "" }, mov: { page: 0, sig: "" } };

function paginate(scope, rows, sig) {
  const st = pageState[scope];
  if (st.sig !== sig) { st.sig = sig; st.page = 0; }
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  if (st.page >= pages) st.page = pages - 1;
  return { slice: rows.slice(st.page * PAGE_SIZE, (st.page + 1) * PAGE_SIZE), page: st.page, pages, total: rows.length };
}

function renderPager(scope, pg) {
  if (pg.total <= PAGE_SIZE) return pg.total ? `<p class="text-xs text-slate-400 px-4 py-2 border-t">共 ${pg.total} 筆</p>` : "";
  const btn = (dir, label, disabled) => `<button class="pager-btn border rounded-lg px-3 py-1 text-xs ${disabled ? "text-slate-300 cursor-not-allowed" : "hover:bg-slate-100"}" data-scope="${scope}" data-dir="${dir}" ${disabled ? "disabled" : ""}>${label}</button>`;
  return `
  <div class="flex items-center justify-between px-4 py-2 border-t text-xs text-slate-500">
    <span>共 ${pg.total} 筆，每頁 ${PAGE_SIZE} 筆</span>
    <div class="flex items-center gap-2">
      ${btn(-1, "← 上一頁", pg.page === 0)}
      <span>第 ${pg.page + 1} / ${pg.pages} 頁</span>
      ${btn(1, "下一頁 →", pg.page >= pg.pages - 1)}
    </div>
  </div>`;
}

function bindPager() {
  document.querySelectorAll(".pager-btn").forEach(btn => {
    btn.onclick = () => {
      pageState[btn.dataset.scope].page += +btn.dataset.dir;
      render();
      const main = document.querySelector("main");
      if (main) main.scrollTop = 0;
    };
  });
}

// ---- 庫存總覽 ----
let inventoryFilter = { skuQuery: "", nameQuery: "", serialQuery: "", remarkQuery: "", warehouseIds: [], clientIds: [], categories: [], statuses: [] };

// 客戶欄只在「震浤」看全部庫存時出現；點進任一公司的倉庫就不需要
function canFilterByClient(isAdmin, filterWarehouseId) {
  return isAdmin && !filterWarehouseId;
}

function getFilteredInventoryRows() {
  const u = currentUser();
  const isAdmin = u.role === "admin";
  const filterWarehouseId = isAdmin
    ? view.filterWarehouseId
    : (view.filterWarehouseId && clientOfWarehouse(view.filterWarehouseId) === u.clientId ? view.filterWarehouseId : null);
  const whIds = filterWarehouseId
    ? [filterWarehouseId]
    : (isAdmin ? db.warehouses.map(w => w.id) : warehouseIdsOfClient(u.clientId));

  // 先算出每個「商品＋倉庫」的總數量，供安全庫存判斷用（不受下面拆分列的影響）
  const totals = {};
  db.serialUnits.filter(s => whIds.includes(s.warehouseId)).forEach(s => {
    const key = s.productId + "|" + s.warehouseId;
    totals[key] = (totals[key] || 0) + 1;
  });

  // 每一台有序號的單位獨立成一行；無序號的單位合併成一行並顯示數量
  const noSerialRows = {};
  let rows = [];
  const productById = new Map(db.products.map(p => [p.id, p]));
  const whIdSet = new Set(whIds);
  db.serialUnits.filter(s => whIdSet.has(s.warehouseId)).forEach(s => {
    const key = s.productId + "|" + s.warehouseId;
    const product = productById.get(s.productId);
    const totalQty = totals[key];
    if (s.serialNo) {
      rows.push({ product, warehouseId: s.warehouseId, serialNo: s.serialNo, qty: 1, totalQty, remark: s.remark || "" });
    } else {
      if (!noSerialRows[key]) {
        const row = { product, warehouseId: s.warehouseId, serialNo: null, qty: 0, totalQty, remark: "" };
        noSerialRows[key] = row;
        rows.push(row);
      }
      noSerialRows[key].qty++;
      if (!noSerialRows[key].remark && s.remark) noSerialRows[key].remark = s.remark;
    }
  });

  const categoryOptions = [...new Set(rows.map(r => r.product.category || "未分類"))].sort();
  inventoryFilter.warehouseIds = inventoryFilter.warehouseIds.filter(id => whIds.includes(id));
  inventoryFilter.categories = inventoryFilter.categories.filter(c => categoryOptions.includes(c));
  const skuQ = inventoryFilter.skuQuery.trim().toLowerCase();
  if (skuQ) rows = rows.filter(r => r.product.sku.toLowerCase().includes(skuQ));
  const nameQ = inventoryFilter.nameQuery.trim().toLowerCase();
  if (nameQ) rows = rows.filter(r => r.product.name.toLowerCase().includes(nameQ));
  const remarkQ = inventoryFilter.remarkQuery.trim().toLowerCase();
  if (remarkQ) rows = rows.filter(r => (r.remark || "").toLowerCase().includes(remarkQ));
  const sq = inventoryFilter.serialQuery.trim().toLowerCase();
  if (sq) rows = rows.filter(r => r.serialNo && r.serialNo.toLowerCase().includes(sq));
  if (canFilterByClient(isAdmin, filterWarehouseId) && inventoryFilter.clientIds.length) rows = rows.filter(r => inventoryFilter.clientIds.includes(clientOfWarehouse(r.warehouseId)));
  if (inventoryFilter.warehouseIds.length) rows = rows.filter(r => inventoryFilter.warehouseIds.includes(r.warehouseId));
  if (inventoryFilter.categories.length) rows = rows.filter(r => inventoryFilter.categories.includes(r.product.category || "未分類"));
  if (inventoryFilter.statuses.length) rows = rows.filter(r => inventoryFilter.statuses.includes(r.totalQty < r.product.safetyStock ? "low" : "ok"));

  return { rows, whIds, filterWarehouseId, isAdmin, categoryOptions };
}

function renderInventory() {
  const u = currentUser();
  const { rows, whIds, filterWarehouseId, isAdmin, categoryOptions } = getFilteredInventoryRows();
  const showClientCol = isAdmin && !filterWarehouseId;
  const showClientFilter = canFilterByClient(isAdmin, filterWarehouseId);
  const headerClientId = filterWarehouseId
    ? clientOfWarehouse(filterWarehouseId)
    : (!isAdmin ? u.clientId : null);
  const headerClient = headerClientId ? db.clients.find(c => c.id === headerClientId) : null;

  const pg = paginate("inv", rows, JSON.stringify(inventoryFilter) + "|" + (view.filterWarehouseId || ""));
  const filterWarehouseOptions = buildWarehouseFilterOptions(whIds, showClientFilter ? inventoryFilter.clientIds : []);
  const filterClientOptions = db.clients.map(c => ({ id: c.id, name: c.name }));

  return `
  ${headerClient ? `
  <div class="flex items-center gap-2 mb-4">
    ${headerClient.logoUrl
      ? `<img src="${headerClient.logoUrl}" class="w-20 h-12 object-contain rounded shrink-0" alt="${headerClient.name} logo"/>`
      : `<span class="text-3xl shrink-0">🏢</span>`}
    <p class="font-semibold text-slate-800">${headerClient.name}</p>
  </div>` : ""}
  <div class="flex items-center gap-3 mb-3">
    <p class="text-xs text-slate-500">點欄位標題旁的 ▼ 即可篩選</p>
    <button id="inventory-filter-clear-btn" class="text-xs text-blue-600 hover:underline">清除篩選</button>
    <button id="inventory-export-btn" class="border rounded-lg text-sm px-3 py-2 hover:bg-slate-100 ml-auto">📊 匯出 CSV</button>
  </div>
  <div class="bg-white rounded-xl shadow-sm">
    <table class="w-full text-sm">
      <thead class="bg-slate-100 text-slate-600 text-left">
        <tr>
          ${showClientCol ? renderHeaderFilter("inv", "clientIds", "客戶", "list", { options: filterClientOptions, selected: inventoryFilter.clientIds }) : ""}
          ${filterWarehouseOptions.length > 1 ? renderHeaderFilter("inv", "warehouseIds", "倉庫", "list", { options: filterWarehouseOptions, selected: inventoryFilter.warehouseIds }) : `<th class="px-4 py-2">倉庫</th>`}
          ${renderHeaderFilter("inv", "skuQuery", "Material", "text", { value: inventoryFilter.skuQuery })}
          ${renderHeaderFilter("inv", "nameQuery", "說明", "text", { value: inventoryFilter.nameQuery })}
          ${renderHeaderFilter("inv", "categories", "類別", "list", { options: categoryOptions.map(c => ({ id: c, name: c })), selected: inventoryFilter.categories })}
          ${renderHeaderFilter("inv", "serialQuery", "序號", "text", { value: inventoryFilter.serialQuery })}
          <th class="px-4 py-2">數量</th>
          ${renderHeaderFilter("inv", "statuses", "狀態", "list", { options: [{ id: "low", name: "低於安全庫存" }, { id: "ok", name: "正常" }], selected: inventoryFilter.statuses })}
          ${renderHeaderFilter("inv", "remarkQuery", "備註", "text", { value: inventoryFilter.remarkQuery })}
        </tr>
      </thead>
      <tbody>
        ${pg.slice.map(r => {
          const low = r.totalQty < r.product.safetyStock;
          return `
          <tr class="item-row-link border-t hover:bg-slate-50 cursor-pointer" data-product="${r.product.id}" data-warehouse="${r.warehouseId}" data-serial="${r.serialNo || ""}">
            ${showClientCol ? `<td class="px-4 py-2">${clientName(clientOfWarehouse(r.warehouseId))}</td>` : ""}
            <td class="px-4 py-2">${warehouseName(r.warehouseId)}</td>
            <td class="px-4 py-2 font-mono text-xs">${r.product.sku}</td>
            <td class="px-4 py-2">${r.product.name}</td>
            <td class="px-4 py-2">${r.product.category || "-"}</td>
            <td class="px-4 py-2 font-mono text-xs ${r.serialNo ? "item-serial-cell text-blue-600 hover:underline" : ""}">${r.serialNo || "-"}</td>
            <td class="px-4 py-2 font-semibold">${r.qty} ${r.product.unit}</td>
            <td class="px-4 py-2">${low ? `<span class="px-2 py-0.5 rounded-full text-xs bg-rose-100 text-rose-700">低於安全庫存</span>` : `<span class="px-2 py-0.5 rounded-full text-xs bg-emerald-100 text-emerald-700">正常</span>`}</td>
            <td class="px-4 py-2 text-slate-500">${r.remark || "-"}</td>
          </tr>`;
        }).join("") || `<tr><td colspan="${showClientCol ? 9 : 8}" class="px-4 py-8 text-center text-slate-400">尚無符合篩選條件的庫存資料</td></tr>`}
      </tbody>
    </table>
    ${renderPager("inv", pg)}
  </div>`;
}

function bindInventory() {
  bindColumnFilters();
  bindItemLinks();
  bindPager();
  document.getElementById("inventory-filter-clear-btn").onclick = () => {
    colMenu = { id: null, search: "" };
    inventoryFilter = { skuQuery: "", nameQuery: "", serialQuery: "", remarkQuery: "", warehouseIds: [], clientIds: [], categories: [], statuses: [] };
    render();
  };
  document.getElementById("inventory-export-btn").onclick = exportInventoryCSV;
}

function exportInventoryCSV() {
  const { rows } = getFilteredInventoryRows();
  const rowsOut = [["客戶", "倉庫", "Material", "Material description", "類別", "序號", "單位", "數量", "安全庫存", "狀態", "備註"]];
  rows.forEach(r => {
    const low = r.totalQty < r.product.safetyStock;
    rowsOut.push([
      clientName(clientOfWarehouse(r.warehouseId)), warehouseName(r.warehouseId),
      r.product.sku, r.product.name, r.product.category || "", r.serialNo || "", r.product.unit, r.qty, r.product.safetyStock,
      low ? "低於安全庫存" : "正常", r.remark || "",
    ]);
  });
  const csv = "﻿" + rowsOut.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `庫存總覽_${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
}

function bindGotoWarehouseButtons() {
  document.querySelectorAll(".goto-warehouse-inventory").forEach(btn => {
    btn.onclick = () => {
      navigateTo({ page: "inventory", filterWarehouseId: btn.dataset.gotoWarehouse, filterClientId: null });
    };
  });
}

// ---- 異動紀錄 ----
let movementsFilter = { types: [], warehouseIds: [], clientIds: [], dateFrom: "", dateTo: "", skuQuery: "", nameQuery: "", serialQuery: "", noteQuery: "" };

function movementSortKey(m) { return movementDateStr(m) + "|" + m.id; }
function byNewestMovement(a, b) { const x = movementSortKey(a), y = movementSortKey(b); return x < y ? 1 : x > y ? -1 : 0; }

function movementDateStr(m) {
  const [datePart] = m.timestamp.split(" ");
  const [y, mo, d] = datePart.split("/");
  return `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

function getFilteredMovements() {
  const u = currentUser();
  const isAdmin = u.role === "admin";
  let rows = [...visibleMovements()].sort(byNewestMovement);
  if (movementsFilter.types.length) rows = rows.filter(m => movementsFilter.types.includes(m.type));
  if (isAdmin && movementsFilter.clientIds.length) rows = rows.filter(m => movementsFilter.clientIds.includes(clientOfWarehouse(m.warehouseId)));
  if (movementsFilter.warehouseIds.length) rows = rows.filter(m => movementsFilter.warehouseIds.includes(m.warehouseId));
  if (movementsFilter.dateFrom) rows = rows.filter(m => movementDateStr(m) >= movementsFilter.dateFrom);
  if (movementsFilter.dateTo) rows = rows.filter(m => movementDateStr(m) <= movementsFilter.dateTo);
  const skuQ = movementsFilter.skuQuery.trim().toLowerCase();
  if (skuQ) rows = rows.filter(m => productSkuOf(m.productId).toLowerCase().includes(skuQ));
  const nameQ = movementsFilter.nameQuery.trim().toLowerCase();
  if (nameQ) rows = rows.filter(m => productName(m.productId).toLowerCase().includes(nameQ));
  const noteQ = movementsFilter.noteQuery.trim().toLowerCase();
  if (noteQ) rows = rows.filter(m => (m.note || "").toLowerCase().includes(noteQ));
  const sq = movementsFilter.serialQuery.trim().toLowerCase();
  if (sq) rows = rows.filter(m => (m.serialNo || "").toLowerCase().includes(sq));
  return rows;
}

function renderMovements() {
  const u = currentUser();
  const isAdmin = u.role === "admin";
  const rows = getFilteredMovements();
  const pg = paginate("mov", rows, JSON.stringify(movementsFilter));
  const baseWarehouseIds = (isAdmin ? db.warehouses : warehousesOfClient(u.clientId)).map(w => w.id);
  const warehouseOptions = buildWarehouseFilterOptions(baseWarehouseIds, isAdmin ? movementsFilter.clientIds : []);
  const clientOptions = db.clients.map(c => ({ id: c.id, name: c.name }));
  movementsFilter.warehouseIds = movementsFilter.warehouseIds.filter(id => baseWarehouseIds.includes(id));

  return `
  <div class="flex items-center gap-3 mb-3">
    <p class="text-xs text-slate-500">點欄位標題旁的 ▼ 即可篩選</p>
    <button id="movements-filter-clear-btn" class="text-xs text-blue-600 hover:underline">清除篩選</button>
    <button id="export-btn" class="border rounded-lg text-sm px-3 py-2 hover:bg-slate-100 ml-auto">📊 匯出 CSV</button>
  </div>
  <div class="bg-white rounded-xl shadow-sm">
    <table class="w-full text-sm">
      <thead class="bg-slate-100 text-slate-600 text-left">
        <tr>
          ${renderHeaderFilter("mov", "time", "日期", "date", { from: movementsFilter.dateFrom, to: movementsFilter.dateTo, fromKey: "dateFrom", toKey: "dateTo" })}
          ${isAdmin ? renderHeaderFilter("mov", "clientIds", "客戶", "list", { options: clientOptions, selected: movementsFilter.clientIds }) : ""}
          ${renderHeaderFilter("mov", "warehouseIds", "倉庫", "list", { options: warehouseOptions, selected: movementsFilter.warehouseIds })}
          ${renderHeaderFilter("mov", "types", "類型", "list", { options: Object.entries(TYPE_LABEL).map(([id, name]) => ({ id, name })), selected: movementsFilter.types })}
          ${renderHeaderFilter("mov", "skuQuery", "Material", "text", { value: movementsFilter.skuQuery })}
          ${renderHeaderFilter("mov", "nameQuery", "Material description", "text", { value: movementsFilter.nameQuery })}
          ${renderHeaderFilter("mov", "serialQuery", "序號", "text", { value: movementsFilter.serialQuery })}
          <th class="px-4 py-2">數量</th>
          ${renderHeaderFilter("mov", "noteQuery", "備註", "text", { value: movementsFilter.noteQuery })}
          ${isAdmin ? `<th class="px-4 py-2">操作人</th>` : ""}
        </tr>
      </thead>
      <tbody>
        ${pg.slice.map(m => `
          <tr class="item-row-link border-t hover:bg-slate-50 cursor-pointer" data-product="${m.productId}" data-warehouse="${m.warehouseId}" data-serial="${m.serialNo || ""}">
            <td class="px-4 py-2 text-xs text-slate-500">${dateOnly(m.timestamp)}</td>
            ${u.role === "admin" ? `<td class="px-4 py-2">${clientName(clientOfWarehouse(m.warehouseId))}</td>` : ""}
            <td class="px-4 py-2">${warehouseName(m.warehouseId)}</td>
            <td class="px-4 py-2">${TYPE_LABEL[m.type] || m.type}</td>
            <td class="px-4 py-2 font-mono text-xs">${productSkuOf(m.productId)}</td>
            <td class="px-4 py-2">${productName(m.productId)}</td>
            <td class="px-4 py-2 font-mono text-xs ${m.serialNo ? "item-serial-cell text-blue-600 hover:underline" : ""}">${m.serialNo || "-"}</td>
            <td class="px-4 py-2 font-semibold ${m.delta < 0 ? "text-rose-600" : "text-emerald-600"}">${m.delta > 0 ? "+" : ""}${m.delta}</td>
            <td class="px-4 py-2 text-slate-500">${m.note || "-"}</td>
            ${u.role === "admin" ? `<td class="px-4 py-2">${userName(m.operatorId)}</td>` : ""}
          </tr>`).join("") || `<tr><td colspan="${u.role === "admin" ? 10 : 8}" class="px-4 py-8 text-center text-slate-400">尚無符合篩選條件的異動紀錄</td></tr>`}
      </tbody>
    </table>
    ${renderPager("mov", pg)}
  </div>`;
}


// ---- 貨品明細（點庫存／異動列進入：該貨品的完整資訊與異動） ----
function bindItemLinks() {
  document.querySelectorAll(".item-row-link").forEach(tr => {
    tr.onclick = (e) => {
      if (e.target.closest("button, a, input, label")) return;
      // 點序號欄 → 貨品（序號）明細；點其他位置 → 料號明細
      const onSerial = !!e.target.closest(".item-serial-cell");
      navigateTo({ page: "item-detail", itemProductId: tr.dataset.product, itemWarehouseId: tr.dataset.warehouse, itemSerial: onSerial ? (tr.dataset.serial || null) : null });
    };
  });
}

function renderItemDetail() {
  const u = currentUser();
  const isAdmin = u.role === "admin";
  const product = db.products.find(p => p.id === view.itemProductId);
  if (!product) return `<p class="text-slate-400 text-sm">找不到這個貨品</p>`;
  const serial = view.itemSerial;
  const visibleWh = isAdmin ? db.warehouses.map(w => w.id) : warehouseIdsOfClient(u.clientId);
  if (view.itemWarehouseId && !visibleWh.includes(view.itemWarehouseId)) return `<p class="text-slate-400 text-sm">沒有權限查看這個貨品</p>`;

  const units = db.serialUnits.filter(s => s.productId === product.id && visibleWh.includes(s.warehouseId));
  const unit = serial ? units.find(s => s.serialNo === serial) : null;
  const history = visibleMovements()
    .filter(m => m.productId === product.id && (!serial || m.serialNo === serial))
    .sort(byNewestMovement);
  const dist = {};
  units.forEach(s => {
    const d = dist[s.warehouseId] || (dist[s.warehouseId] = { qty: 0, serials: 0, remark: "" });
    d.qty++;
    if (s.serialNo) d.serials++;
    else if (!d.remark && s.remark) d.remark = s.remark;
  });
  const info = (label, value) => `<div><p class="text-xs text-slate-500">${label}</p><p class="text-sm font-medium text-slate-800 mt-0.5">${value || value === 0 ? value : "-"}</p></div>`;
  const ownerId = product.clientId;
  const editBtn = (wid, sn) => isAdmin ? ` <button class="edit-remark-btn text-blue-600 hover:underline text-xs ml-1" data-product="${product.id}" data-warehouse="${wid}" data-serial="${sn || ""}">編輯</button>` : "";

  const actions = !isAdmin ? "" : serial
    ? (unit ? `<button class="detail-action border rounded-lg px-3 py-1.5 text-sm hover:bg-slate-100" data-action="outbound">📤 出庫此序號</button>
        <button class="detail-action border rounded-lg px-3 py-1.5 text-sm hover:bg-slate-100" data-action="transfer">🔀 調撥此序號</button>` : "")
    : (() => {
      // 料號明細：直接開入庫／出庫／調撥表單，倉庫在表單裡再選
      const hasStock = Object.keys(dist).length > 0;
      const btn = (action, label, disabled) => `<button class="detail-action border rounded-lg px-3 py-1.5 text-sm ${disabled ? "text-slate-300 cursor-not-allowed" : "hover:bg-slate-100"}" data-action="${action}" ${disabled ? "disabled" : ""}>${label}</button>`;
      return btn("inbound", "📥 入庫", false) + btn("outbound", "📤 出庫", !hasStock) + btn("transfer", "🔀 調撥", !hasStock);
    })();
  return `
  ${actions ? `<div class="flex flex-wrap items-center gap-2 mb-4">${actions}</div>` : ""}
  <div class="bg-white rounded-xl shadow-sm p-5 mb-4">
    <h3 class="text-sm font-bold text-slate-700 mb-3">料號資訊</h3>
    <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
      ${info("Material", `<span class="font-mono">${product.sku}</span>`)}
      ${info("說明", product.name)}
      ${info("類別", product.category)}
      ${info("單位", product.unit)}
      ${info("安全庫存", product.safetyStock)}
      ${info("所屬客戶", ownerId ? clientName(ownerId) : "共用")}
      ${info("目前總庫存", `${units.length} ${product.unit}`)}
    </div>
  </div>
  ${serial ? `
  <div class="bg-white rounded-xl shadow-sm p-5 mb-4">
    <h3 class="text-sm font-bold text-slate-700 mb-3">序號資訊</h3>
    <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
      ${info("序號", `<span class="font-mono">${serial}</span>`)}
      ${info("目前狀態", unit ? `<span class="px-2 py-0.5 rounded-full text-xs bg-emerald-100 text-emerald-700">在庫</span>` : `<span class="px-2 py-0.5 rounded-full text-xs bg-slate-200 text-slate-600">已不在庫</span>`)}
      ${info("所在倉庫", unit ? `${clientName(clientOfWarehouse(unit.warehouseId))}－${warehouseName(unit.warehouseId)}` : "")}
      ${info("入庫日期", unit && dateOnly(unit.inboundAt))}
      ${info("備註", unit ? `${unit.remark || "-"}${editBtn(unit.warehouseId, serial)}` : "")}
    </div>
  </div>` : ""}
  <div class="bg-white rounded-xl shadow-sm overflow-hidden mb-4">
    <h3 class="text-sm font-bold text-slate-700 px-5 pt-4 pb-2">各倉庫庫存</h3>
    <table class="w-full text-sm">
      <thead class="bg-slate-100 text-slate-600 text-left"><tr>${isAdmin ? `<th class="px-4 py-2">客戶</th>` : ""}<th class="px-4 py-2">倉庫</th><th class="px-4 py-2">數量</th><th class="px-4 py-2">有序號</th><th class="px-4 py-2">無序號</th></tr></thead>
      <tbody>
        ${Object.entries(dist).map(([wid, d]) => `
        <tr class="border-t ${serial && unit && unit.warehouseId === wid ? "bg-blue-50" : ""}">
          ${isAdmin ? `<td class="px-4 py-2">${clientName(clientOfWarehouse(wid))}</td>` : ""}
          <td class="px-4 py-2">${warehouseName(wid)}</td><td class="px-4 py-2 font-semibold">${d.qty} ${product.unit}</td><td class="px-4 py-2">${d.serials}</td>
          <td class="px-4 py-2">${d.qty - d.serials}</td>
        </tr>`).join("") || `<tr><td colspan="${isAdmin ? 5 : 4}" class="px-4 py-6 text-center text-slate-400">目前沒有庫存</td></tr>`}
      </tbody>
    </table>
  </div>
  ${!serial && units.length ? `
  <div class="bg-white rounded-xl shadow-sm overflow-hidden mb-4">
    <h3 class="text-sm font-bold text-slate-700 px-5 pt-4 pb-2">序號清單（有序號 ${units.filter(s => s.serialNo).length} 台、無序號 ${units.filter(s => !s.serialNo).length} 件）</h3>
    <table class="w-full text-sm">
      <thead class="bg-slate-100 text-slate-600 text-left"><tr>${isAdmin ? `<th class="px-4 py-2">客戶</th>` : ""}<th class="px-4 py-2">倉庫</th><th class="px-4 py-2">序號</th><th class="px-4 py-2">備註</th></tr></thead>
      <tbody>
        ${units.filter(s => s.serialNo).map(s => `
        <tr class="border-t hover:bg-slate-50">
          ${isAdmin ? `<td class="px-4 py-2">${clientName(clientOfWarehouse(s.warehouseId))}</td>` : ""}
          <td class="px-4 py-2">${warehouseName(s.warehouseId)}</td>
          <td class="px-4 py-2 font-mono text-xs"><button class="serial-link text-blue-600 hover:underline" data-product="${product.id}" data-warehouse="${s.warehouseId}" data-serial="${s.serialNo}">${s.serialNo}</button></td>
          <td class="px-4 py-2 text-slate-500">${s.remark || "-"}${editBtn(s.warehouseId, s.serialNo)}</td>
        </tr>`).join("")}
        ${Object.entries(dist).filter(([, d]) => d.qty - d.serials > 0).map(([wid, d]) => `
        <tr class="border-t hover:bg-slate-50">
          ${isAdmin ? `<td class="px-4 py-2">${clientName(clientOfWarehouse(wid))}</td>` : ""}
          <td class="px-4 py-2">${warehouseName(wid)}</td>
          <td class="px-4 py-2 text-slate-500">無序號　× ${d.qty - d.serials} ${product.unit}</td>
          <td class="px-4 py-2 text-slate-500">${d.remark || "-"}${editBtn(wid, null)}</td>
        </tr>`).join("")}
      </tbody>
    </table>
  </div>` : ""}
  <div class="bg-white rounded-xl shadow-sm overflow-hidden">
    <h3 class="text-sm font-bold text-slate-700 px-5 pt-4 pb-2">${serial ? "此序號的異動紀錄" : "此料號的所有異動紀錄"}（${history.length} 筆）</h3>
    <table class="w-full text-sm">
      <thead class="bg-slate-100 text-slate-600 text-left"><tr>
        <th class="px-4 py-2">日期</th>${isAdmin ? `<th class="px-4 py-2">客戶</th>` : ""}<th class="px-4 py-2">倉庫</th><th class="px-4 py-2">類型</th>
        <th class="px-4 py-2">序號</th><th class="px-4 py-2">數量</th><th class="px-4 py-2">備註</th>${isAdmin ? `<th class="px-4 py-2">操作人</th>` : ""}
      </tr></thead>
      <tbody>
        ${history.map(m => `
        <tr class="border-t hover:bg-slate-50">
          <td class="px-4 py-2 text-xs text-slate-500">${dateOnly(m.timestamp)}</td>
          ${isAdmin ? `<td class="px-4 py-2">${clientName(clientOfWarehouse(m.warehouseId))}</td>` : ""}
          <td class="px-4 py-2">${warehouseName(m.warehouseId)}</td>
          <td class="px-4 py-2">${TYPE_LABEL[m.type] || m.type}</td>
          <td class="px-4 py-2 font-mono text-xs">${m.serialNo && !serial ? `<button class="serial-link text-blue-600 hover:underline" data-product="${m.productId}" data-warehouse="${m.warehouseId}" data-serial="${m.serialNo}">${m.serialNo}</button>` : (m.serialNo || "-")}</td>
          <td class="px-4 py-2 font-semibold ${m.delta < 0 ? "text-rose-600" : "text-emerald-600"}">${m.delta > 0 ? "+" : ""}${m.delta}</td>
          <td class="px-4 py-2 text-slate-500">${m.note || "-"}</td>
          ${isAdmin ? `<td class="px-4 py-2">${userName(m.operatorId)}</td>` : ""}
        </tr>`).join("") || `<tr><td colspan="${isAdmin ? 8 : 6}" class="px-4 py-8 text-center text-slate-400">尚無異動紀錄（初始庫存為匯入資料）</td></tr>`}
      </tbody>
    </table>
  </div>`;
}

// 編輯備註：序號 → 只改該台；無序號 → 該倉庫此料號的整批庫存一起改
function editRemark(productId, warehouseId, serial) {
  const units = db.serialUnits.filter(s => s.productId === productId && s.warehouseId === warehouseId && (serial ? s.serialNo === serial : !s.serialNo));
  if (!units.length) return;
  const current = (units.find(s => s.remark) || {}).remark || "";
  appPrompt(serial ? `編輯序號 ${serial} 的備註（留空可清除）` : `編輯此批 ${units.length} 件的備註（留空可清除）`, current, input => {
    const value = input.trim();
    units.forEach(s => { if (value) s.remark = value; else delete s.remark; });
    saveDB(db);
    render();
  });
}

// 從明細頁帶著料號／序號直接開啟入庫、出庫、調撥表單
function startMoveFromDetail(action) {
  const product = db.products.find(p => p.id === view.itemProductId);
  if (!product) return;
  moveMenuOpen = true;
  if (action === "inbound") {
    const warehouseId = view.itemWarehouseId || warehousesOfClient(product.clientId)[0]?.id;
    draftClientId = (warehouseId && clientOfWarehouse(warehouseId)) || product.clientId || db.clients[0]?.id;
    draftWarehouseId = warehouseId || warehousesOfClient(draftClientId)[0]?.id;
    draftMoveType = "inbound";
    draftItems = [{ productId: product.id, serials: [], noSerial: false, qty: 1 }];
    navigateTo({ page: "move-in" });
    return;
  }
  const unit = db.serialUnits.find(s => s.productId === product.id && s.serialNo === view.itemSerial);
  if (!unit) return;
  const clientId = clientOfWarehouse(unit.warehouseId);
  if (action === "outbound") {
    draftClientId = clientId;
    draftWarehouseId = unit.warehouseId;
    draftMoveType = "outbound";
    draftItems = [{ productId: product.id, serials: [unit.serialNo], qty: 0 }];
    navigateTo({ page: "move-out" });
  } else {
    draftTransferClientId = clientId;
    draftTransferFromWarehouseId = unit.warehouseId;
    draftTransferToWarehouseId = (warehousesOfClient(clientId).find(w => w.id !== unit.warehouseId) || {}).id || unit.warehouseId;
    draftTransferItems = [{ productId: product.id, serials: [unit.serialNo], qty: 0 }];
    navigateTo({ page: "move-transfer" });
  }
}

// 從「各倉庫庫存」某一列帶著倉庫開啟入庫／出庫／調撥（無序號貨品用數量操作）
function startMoveFromWarehouse(action) {
  const product = db.products.find(p => p.id === view.itemProductId);
  if (!product) return;
  // 倉庫預設：點進來那一列的倉庫（出庫／調撥需有庫存），否則取第一個有庫存的倉庫；入庫沒有庫存時用該客戶第一個倉庫
  const stocked = db.warehouses.filter(w => stockOf(product.id, w.id) > 0);
  const preferred = view.itemWarehouseId && (action === "inbound" || stockOf(product.id, view.itemWarehouseId) > 0) ? view.itemWarehouseId : null;
  const warehouseId = preferred || (stocked[0] || {}).id || (warehousesOfClient(product.clientId)[0] || {}).id;
  if (!warehouseId) return;
  moveMenuOpen = true;
  const clientId = clientOfWarehouse(warehouseId);
  const qty = Math.min(1, nonSerialStockOf(product.id, warehouseId));
  if (action === "inbound") {
    draftClientId = clientId;
    draftWarehouseId = warehouseId;
    draftMoveType = "inbound";
    draftItems = [{ productId: product.id, serials: [], noSerial: false, qty: 1 }];
    navigateTo({ page: "move-in" });
  } else if (action === "outbound") {
    draftClientId = clientId;
    draftWarehouseId = warehouseId;
    draftMoveType = "outbound";
    draftItems = [{ productId: product.id, serials: [], qty }];
    navigateTo({ page: "move-out" });
  } else {
    draftTransferClientId = clientId;
    draftTransferFromWarehouseId = warehouseId;
    draftTransferToWarehouseId = (warehousesOfClient(clientId).find(w => w.id !== warehouseId) || {}).id || warehouseId;
    draftTransferItems = [{ productId: product.id, serials: [], qty }];
    navigateTo({ page: "move-transfer" });
  }
}

function bindItemDetail() {
  document.querySelectorAll(".detail-action").forEach(btn => {
    btn.onclick = () => view.itemSerial
      ? startMoveFromDetail(btn.dataset.action)
      : startMoveFromWarehouse(btn.dataset.action);
  });
  document.querySelectorAll(".serial-link").forEach(btn => {
    btn.onclick = () => navigateTo({ page: "item-detail", itemProductId: btn.dataset.product, itemWarehouseId: btn.dataset.warehouse, itemSerial: btn.dataset.serial });
  });
  document.querySelectorAll(".edit-remark-btn").forEach(btn => {
    btn.onclick = () => editRemark(btn.dataset.product, btn.dataset.warehouse, btn.dataset.serial);
  });
}

// ---- 異動（管理員：即時入庫/出庫，需輸入序號） ----
let draftClientId = db.clients[0]?.id;
let draftWarehouseId = warehousesOfClient(draftClientId)[0]?.id;
let draftItems = [];
let draftMoveType = null;
let draftMoveDate = todayISO();

function defaultDraftItem(type) {
  if (type === "outbound") {
    const avail = db.products.find(p => stockOf(p.id, draftWarehouseId) > 0);
    return { productId: avail?.id || "", serials: [], qty: 0 };
  }
  return { productId: "", serials: [], noSerial: false, qty: 1 };
}

function resetDraftForClient(clientId, type) {
  draftClientId = clientId;
  draftWarehouseId = warehousesOfClient(clientId)[0]?.id;
  draftItems = [defaultDraftItem(type)];
}

// 依輸入的料號文字，在指定倉庫「有庫存」的料號中比對（不分大小寫）
function findStockedProductBySku(text, warehouseId) {
  const t = (text || "").trim().toLowerCase();
  if (!t) return null;
  return db.products.find(p => p.sku.toLowerCase() === t && stockOf(p.id, warehouseId) > 0) || null;
}

function findProductBySkuText(text, clientId) {
  const t = text.trim();
  const scoped = !clientId || clientId === HOST_CLIENT_ID;
  return db.products.find(p => p.sku === t && (scoped || p.clientId === clientId));
}
function productsOfClient(clientId) {
  if (clientId === HOST_CLIENT_ID) return db.products;
  return db.products.filter(p => p.clientId === clientId);
}

function renderMoveForm(type) {
  if (draftMoveType !== type) {
    draftMoveType = type;
    draftItems = [defaultDraftItem(type)];
  }
  const isOutbound = type === "outbound";
  const clientWarehouses = warehousesOfClient(draftClientId);
  const stockedProducts = isOutbound ? db.products.filter(p => stockOf(p.id, draftWarehouseId) > 0) : [];
  const canAddItems = !isOutbound || stockedProducts.length > 0;

  return `
  <div class="bg-white rounded-xl shadow-sm p-6 max-w-2xl space-y-4">
    <div class="grid grid-cols-2 gap-4">
      <div>
        <label class="text-xs text-slate-500">客戶</label>
        <select id="move-client" class="w-full border rounded-lg px-3 py-2 text-sm mt-1">
          ${db.clients.map(c => `<option value="${c.id}" ${c.id === draftClientId ? "selected" : ""}>${c.name}</option>`).join("")}
        </select>
      </div>
      <div>
        <label class="text-xs text-slate-500">倉庫</label>
        <select id="move-warehouse" class="w-full border rounded-lg px-3 py-2 text-sm mt-1">
          ${clientWarehouses.map(w => `<option value="${w.id}" ${w.id === draftWarehouseId ? "selected" : ""}>${w.name}</option>`).join("")}
        </select>
      </div>
    </div>
    <div>
      <label class="text-xs text-slate-500">異動日期</label>
      <input type="date" id="move-date" value="${draftMoveDate}" class="w-full border rounded-lg px-3 py-2 text-sm mt-1"/>
    </div>
    <div>
      <label class="text-xs text-slate-500">備註</label>
      <input id="move-note" class="w-full border rounded-lg px-3 py-2 text-sm mt-1" placeholder="選填"/>
    </div>

    <div>
      <div class="flex items-center justify-between mb-2">
        <label class="text-xs text-slate-500">品項明細（有序號的料號請逐台輸入序號；無序號的料號請勾選「無序號」改用數量）</label>
        ${canAddItems ? `<button id="add-item-btn" class="text-xs text-blue-600 hover:underline">＋ 新增品項</button>` : ""}
      </div>
      ${!canAddItems ? `
        <p class="text-xs text-slate-400 border rounded-lg p-3">此倉庫目前沒有庫存商品可供出庫</p>
      ` : `
      <div id="items-list" class="space-y-3">
        ${draftItems.map((it, idx) => {
          const activeSerials = isOutbound ? activeSerialsOf(it.productId, draftWarehouseId) : [];
          const nonSerialAvail = isOutbound ? nonSerialStockOf(it.productId, draftWarehouseId) : 0;
          return `
          <div class="border rounded-lg p-3 space-y-2 item-row" data-idx="${idx}">
            <div class="flex gap-2 items-center">
              ${isOutbound ? `
                <input type="text" list="stock-product-datalist" value="${productSkuOf(it.productId)}" class="item-product-pick border rounded-lg px-2 py-1.5 text-sm flex-1" placeholder="輸入或選擇料號"/>
              ` : `
                <input type="text" list="product-datalist" value="${productSkuOf(it.productId)}" class="item-product-input border rounded-lg px-2 py-1.5 text-sm flex-1" placeholder="輸入或選擇料號"/>
                <label class="flex items-center gap-1 text-xs text-slate-500 whitespace-nowrap">
                  <input type="checkbox" class="no-serial-toggle" ${it.noSerial ? "checked" : ""}/> 無序號
                </label>
              `}
              <button class="remove-item text-rose-500 text-xs px-2 whitespace-nowrap">✕ 移除品項</button>
            </div>
            ${isOutbound ? `
              ${activeSerials.length ? `
                <div>
                  <label class="text-xs text-slate-500">勾選要出庫的序號</label>
                  <div class="grid grid-cols-2 gap-1 mt-1 max-h-32 overflow-auto border rounded-lg p-2">
                    ${activeSerials.map(s => `
                      <label class="flex items-center gap-1 text-xs">
                        <input type="checkbox" class="serial-checkbox" value="${s.serialNo}" ${it.serials.includes(s.serialNo) ? "checked" : ""}/>
                        <span class="truncate">${s.serialNo}</span>
                      </label>`).join("")}
                  </div>
                  <p class="text-xs text-slate-400 mt-1">已選 ${it.serials.length} 台</p>
                </div>
              ` : ""}
              ${nonSerialAvail > 0 ? `
                <div>
                  <label class="text-xs text-slate-500">無序號庫存（現有 ${nonSerialAvail} 個）</label>
                  <input type="number" min="0" max="${nonSerialAvail}" value="${it.qty || 0}" class="item-qty border rounded-lg px-2 py-1.5 text-sm w-32 mt-1" placeholder="出庫數量"/>
                </div>
              ` : ""}
              ${!activeSerials.length && !nonSerialAvail ? `<p class="text-xs text-slate-400">此商品在此倉庫無可用庫存</p>` : ""}
            ` : it.noSerial ? `
              <div>
                <label class="text-xs text-slate-500">數量</label>
                <input type="number" min="1" value="${it.qty}" class="item-qty border rounded-lg px-2 py-1.5 text-sm w-32 mt-1" placeholder="數量"/>
              </div>
            ` : `
              <div>
                <label class="text-xs text-slate-500">序號</label>
                <div class="flex gap-2 mt-1">
                  <input type="text" class="serial-input border rounded-lg px-2 py-1.5 text-sm flex-1" placeholder="輸入序號後按 Enter 或點新增"/>
                  <button class="add-serial-btn border rounded-lg px-3 py-1.5 text-xs hover:bg-slate-100 whitespace-nowrap">＋ 新增序號</button>
                </div>
                <div class="flex flex-wrap gap-1 mt-2">
                  ${it.serials.map((sn, sidx) => `
                    <span class="inline-flex items-center gap-1 bg-slate-100 rounded-full px-2 py-1 text-xs">
                      ${sn}<button class="remove-serial-btn text-rose-500" data-sidx="${sidx}">✕</button>
                    </span>`).join("") || `<span class="text-xs text-slate-400">尚未輸入序號</span>`}
                </div>
                <p class="text-xs text-slate-400 mt-1">共 ${it.serials.length} 台</p>
              </div>
            `}
          </div>`;
        }).join("")}
      </div>
      ${!isOutbound ? `
        <datalist id="product-datalist">
          ${productsOfClient(draftClientId).map(p => `<option value="${p.sku}">${p.name}</option>`).join("")}
        </datalist>
      ` : `
        <datalist id="stock-product-datalist">
          ${stockedProducts.map(p => `<option value="${p.sku}">${p.name}（庫存 ${stockOf(p.id, draftWarehouseId)} ${p.unit}）</option>`).join("")}
        </datalist>
      `}
      `}
    </div>

    <button id="submit-move-btn" class="bg-slate-800 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-700" ${canAddItems ? "" : "disabled"}>送出${isOutbound ? "出庫" : "入庫"}（立即生效）</button>
    <p id="move-msg" class="text-xs hidden"></p>
  </div>`;
}

// ---- 調撥（管理員：同一客戶內部倉庫互相移轉庫存，含震浤本身） ----
let draftTransferClientId = db.clients[0]?.id;
let draftTransferFromWarehouseId = warehousesOfClient(draftTransferClientId)[0]?.id;
let draftTransferToWarehouseId = warehousesOfClient(draftTransferClientId)[1]?.id || draftTransferFromWarehouseId;
let draftTransferItems = [];
let draftTransferDate = todayISO();

function defaultTransferItem() {
  const avail = db.products.find(p => stockOf(p.id, draftTransferFromWarehouseId) > 0);
  return { productId: avail?.id || "", serials: [], qty: 0 };
}

function resetTransferItems() {
  draftTransferItems = [defaultTransferItem()];
}

function renderTransferForm() {
  if (draftTransferItems.length === 0) resetTransferItems();
  const clientWarehouses = warehousesOfClient(draftTransferClientId);
  const stockedProducts = db.products.filter(p => stockOf(p.id, draftTransferFromWarehouseId) > 0);
  const canAddItems = stockedProducts.length > 0;
  const sameWarehouse = draftTransferFromWarehouseId && draftTransferFromWarehouseId === draftTransferToWarehouseId;

  return `
  <div class="bg-white rounded-xl shadow-sm p-6 max-w-2xl space-y-4">
    <div>
      <label class="text-xs text-slate-500">客戶（僅能在同一客戶內部倉庫互相調撥）</label>
      <select id="transfer-client" class="w-full border rounded-lg px-3 py-2 text-sm mt-1">
        ${db.clients.map(c => `<option value="${c.id}" ${c.id === draftTransferClientId ? "selected" : ""}>${c.name}</option>`).join("")}
      </select>
    </div>
    <div class="grid grid-cols-2 gap-4">
      <div class="border rounded-lg p-3">
        <p class="text-xs font-semibold text-slate-600 mb-2">調出（From）</p>
        <select id="transfer-from-warehouse" class="w-full border rounded-lg px-3 py-2 text-sm mt-1">
          ${clientWarehouses.map(w => `<option value="${w.id}" ${w.id === draftTransferFromWarehouseId ? "selected" : ""}>${w.name}</option>`).join("")}
        </select>
      </div>
      <div class="border rounded-lg p-3">
        <p class="text-xs font-semibold text-slate-600 mb-2">調入（To）</p>
        <select id="transfer-to-warehouse" class="w-full border rounded-lg px-3 py-2 text-sm mt-1">
          ${clientWarehouses.map(w => `<option value="${w.id}" ${w.id === draftTransferToWarehouseId ? "selected" : ""}>${w.name}</option>`).join("")}
        </select>
      </div>
    </div>
    ${sameWarehouse ? `<p class="text-xs text-rose-500">調出與調入倉庫不能相同</p>` : ""}
    <div>
      <label class="text-xs text-slate-500">異動日期</label>
      <input type="date" id="transfer-date" value="${draftTransferDate}" class="w-full border rounded-lg px-3 py-2 text-sm mt-1"/>
    </div>
    <div>
      <label class="text-xs text-slate-500">備註</label>
      <input id="transfer-note" class="w-full border rounded-lg px-3 py-2 text-sm mt-1" placeholder="選填"/>
    </div>

    <div>
      <div class="flex items-center justify-between mb-2">
        <label class="text-xs text-slate-500">品項明細</label>
        ${canAddItems ? `<button id="add-transfer-item-btn" class="text-xs text-blue-600 hover:underline">＋ 新增品項</button>` : ""}
      </div>
      ${!canAddItems ? `
        <p class="text-xs text-slate-400 border rounded-lg p-3">「調出」倉庫目前沒有庫存商品可供調撥</p>
      ` : `
      <datalist id="transfer-product-datalist">
        ${stockedProducts.map(p => `<option value="${p.sku}">${p.name}（庫存 ${stockOf(p.id, draftTransferFromWarehouseId)} ${p.unit}）</option>`).join("")}
      </datalist>
      <div id="transfer-items-list" class="space-y-3">
        ${draftTransferItems.map((it, idx) => {
          const activeSerials = activeSerialsOf(it.productId, draftTransferFromWarehouseId);
          const nonSerialAvail = nonSerialStockOf(it.productId, draftTransferFromWarehouseId);
          return `
          <div class="border rounded-lg p-3 space-y-2 transfer-item-row" data-idx="${idx}">
            <div class="flex gap-2 items-center">
              <input type="text" list="transfer-product-datalist" value="${productSkuOf(it.productId)}" class="transfer-item-pick border rounded-lg px-2 py-1.5 text-sm flex-1" placeholder="輸入或選擇料號"/>
              <button class="remove-transfer-item text-rose-500 text-xs px-2 whitespace-nowrap">✕ 移除品項</button>
            </div>
            ${activeSerials.length ? `
              <div>
                <label class="text-xs text-slate-500">勾選要調撥的序號</label>
                <div class="grid grid-cols-2 gap-1 mt-1 max-h-32 overflow-auto border rounded-lg p-2">
                  ${activeSerials.map(s => `
                    <label class="flex items-center gap-1 text-xs">
                      <input type="checkbox" class="transfer-serial-checkbox" value="${s.serialNo}" ${it.serials.includes(s.serialNo) ? "checked" : ""}/>
                      <span class="truncate">${s.serialNo}</span>
                    </label>`).join("")}
                </div>
                <p class="text-xs text-slate-400 mt-1">已選 ${it.serials.length} 台</p>
              </div>
            ` : ""}
            ${nonSerialAvail > 0 ? `
              <div>
                <label class="text-xs text-slate-500">無序號庫存（現有 ${nonSerialAvail} 個）</label>
                <input type="number" min="0" max="${nonSerialAvail}" value="${it.qty || 0}" class="transfer-item-qty border rounded-lg px-2 py-1.5 text-sm w-32 mt-1" placeholder="調撥數量"/>
              </div>
            ` : ""}
            ${!activeSerials.length && !nonSerialAvail ? `<p class="text-xs text-slate-400">此商品在調出倉庫無可用庫存</p>` : ""}
          </div>`;
        }).join("")}
      </div>
      `}
    </div>

    <button id="submit-transfer-btn" class="bg-slate-800 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-700" ${canAddItems && !sameWarehouse ? "" : "disabled"}>送出調撥（立即生效）</button>
    <p id="transfer-msg" class="text-xs hidden"></p>
  </div>`;
}

function bindTransferForm() {
  document.getElementById("transfer-date").onchange = (e) => { draftTransferDate = e.target.value || todayISO(); };
  document.getElementById("transfer-client").onchange = (e) => {
    draftTransferClientId = e.target.value;
    const whs = warehousesOfClient(draftTransferClientId);
    draftTransferFromWarehouseId = whs[0]?.id;
    draftTransferToWarehouseId = whs[1]?.id || whs[0]?.id;
    resetTransferItems();
    render();
  };
  document.getElementById("transfer-from-warehouse").onchange = (e) => {
    draftTransferFromWarehouseId = e.target.value;
    resetTransferItems();
    render();
  };
  document.getElementById("transfer-to-warehouse").onchange = (e) => {
    draftTransferToWarehouseId = e.target.value;
    render();
  };
  document.getElementById("add-transfer-item-btn")?.addEventListener("click", () => {
    draftTransferItems.unshift(defaultTransferItem());
    render();
  });
  document.querySelectorAll(".remove-transfer-item").forEach(btn => {
    btn.onclick = () => {
      const idx = +btn.closest(".transfer-item-row").dataset.idx;
      draftTransferItems.splice(idx, 1);
      if (draftTransferItems.length === 0) draftTransferItems.push(defaultTransferItem());
      render();
    };
  });
  document.querySelectorAll(".transfer-item-pick").forEach(inp => {
    const idx = +inp.closest(".transfer-item-row").dataset.idx;
    const apply = (final) => {
      const product = findStockedProductBySku(inp.value, draftTransferFromWarehouseId);
      if (product && product.id !== draftTransferItems[idx].productId) {
        draftTransferItems[idx].productId = product.id;
        draftTransferItems[idx].serials = [];
        draftTransferItems[idx].qty = 0;
        render();
      } else if (final && !product) {
        render();
      }
    };
    inp.addEventListener("input", () => apply(false));
    inp.addEventListener("change", () => apply(true));
  });
  document.querySelectorAll(".transfer-serial-checkbox").forEach(cb => {
    cb.onchange = (e) => {
      const idx = +e.target.closest(".transfer-item-row").dataset.idx;
      const sn = e.target.value;
      if (e.target.checked) {
        if (!draftTransferItems[idx].serials.includes(sn)) draftTransferItems[idx].serials.push(sn);
      } else {
        draftTransferItems[idx].serials = draftTransferItems[idx].serials.filter(s => s !== sn);
      }
      render();
    };
  });

  document.getElementById("submit-transfer-btn")?.addEventListener("click", () => {
    if (draftTransferFromWarehouseId === draftTransferToWarehouseId) {
      showMsg("transfer-msg", "調出與調入倉庫不能相同", true);
      return;
    }
    const note = document.getElementById("transfer-note").value.trim();
    const rows = [...document.querySelectorAll(".transfer-item-row")];
    const items = [];
    for (const row of rows) {
      const idx = +row.dataset.idx;
      const productId = draftTransferItems[idx].productId;
      const serials = draftTransferItems[idx].serials;
      const qtyInput = row.querySelector(".transfer-item-qty");
      const qty = qtyInput ? Math.max(0, +qtyInput.value || 0) : 0;
      if (serials.length === 0 && qty === 0) {
        showMsg("transfer-msg", `請勾選序號或輸入調撥數量：${productName(productId)}`, true);
        return;
      }
      const nonSerialAvail = nonSerialStockOf(productId, draftTransferFromWarehouseId);
      if (qty > nonSerialAvail) {
        showMsg("transfer-msg", `無序號庫存不足：${productName(productId)} 僅剩 ${nonSerialAvail} 個`, true);
        return;
      }
      const dateErr = checkOutgoingDate(productId, draftTransferFromWarehouseId, serials, qty, draftTransferDate);
      if (dateErr) { showMsg("transfer-msg", dateErr, true); return; }
      items.push({ productId, serials, qty });
    }

    const u = currentUser();
    items.forEach(it => {
      it.serials.forEach(sn => {
        applyTransfer(it.productId, draftTransferFromWarehouseId, draftTransferToWarehouseId, sn, 1, note, u.id, draftTransferDate);
      });
      if (it.qty > 0) {
        applyTransfer(it.productId, draftTransferFromWarehouseId, draftTransferToWarehouseId, null, it.qty, note, u.id, draftTransferDate);
      }
    });
    saveDB(db);
    resetTransferItems();
    draftTransferDate = todayISO();
    view.page = "movements";
    render();
  });
}

// ---- 料號管理 ----
function renderProducts() {
  return `
  <div class="bg-white rounded-xl shadow-sm p-6 max-w-3xl mb-6">
    <p class="font-semibold text-sm text-slate-700 mb-3">新增料號</p>
    <div class="grid grid-cols-2 gap-3 mb-3">
      <div>
        <label class="text-xs text-slate-500">所屬客戶</label>
        <select id="new-client" class="w-full border rounded-lg px-3 py-2 text-sm mt-1">
          ${db.clients.map(c => `<option value="${c.id}">${c.name}</option>`).join("")}
        </select>
      </div>
      <div>
        <label class="text-xs text-slate-500">Material（料號）</label>
        <input id="new-sku" class="w-full border rounded-lg px-3 py-2 text-sm mt-1" placeholder="例：3AUA0000064885"/>
      </div>
    </div>
    <div class="grid grid-cols-2 gap-3 mb-3">
      <div>
        <label class="text-xs text-slate-500">單位</label>
        <input id="new-unit" class="w-full border rounded-lg px-3 py-2 text-sm mt-1" placeholder="例：PCS / 台 / 片" value="PCS"/>
      </div>
      <div>
        <label class="text-xs text-slate-500">安全庫存</label>
        <input id="new-safety" type="number" min="0" class="w-full border rounded-lg px-3 py-2 text-sm mt-1" value="0"/>
      </div>
    </div>
    <div class="mb-3">
      <label class="text-xs text-slate-500">類別（選填）</label>
      <select id="new-category" class="w-full border rounded-lg px-3 py-2 text-sm mt-1">
        <option value="">未分類</option>
        <option value="設備">設備</option>
        <option value="零件">零件</option>
      </select>
    </div>
    <div class="mb-3">
      <label class="text-xs text-slate-500">Material description（料號說明，選填）</label>
      <input id="new-desc" class="w-full border rounded-lg px-3 py-2 text-sm mt-1" placeholder="選填，例：REV.K;CONTROL PANEL; ACS-AP-I MODULE"/>
    </div>
    <button id="add-product-btn" class="bg-slate-800 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-700">新增料號</button>
    <p id="product-msg" class="text-xs hidden mt-2"></p>
  </div>

  <div class="flex items-center justify-between mb-2">
    <p class="text-sm text-slate-500">共 ${db.products.length} 個料號</p>
    <button id="export-products-btn" class="border rounded-lg text-sm px-3 py-1.5 hover:bg-slate-100">📊 匯出料號 CSV</button>
  </div>
  <div class="bg-white rounded-xl shadow-sm overflow-hidden">
    <table class="w-full text-sm">
      <thead class="bg-slate-100 text-slate-600 text-left">
        <tr><th class="px-4 py-2">所屬客戶</th><th class="px-4 py-2">Material</th><th class="px-4 py-2">Material description</th><th class="px-4 py-2">類別</th><th class="px-4 py-2">單位</th><th class="px-4 py-2">安全庫存</th><th class="px-4 py-2">總庫存</th><th class="px-4 py-2"></th></tr>
      </thead>
      <tbody>
        ${db.products.map(p => `
          <tr class="border-t hover:bg-slate-50">
            <td class="px-4 py-2">${clientName(p.clientId)}</td>
            <td class="px-4 py-2 font-mono text-xs">${p.sku}</td>
            <td class="px-4 py-2">${p.name}</td>
            <td class="px-4 py-2">${p.category || "-"}</td>
            <td class="px-4 py-2">${p.unit}</td>
            <td class="px-4 py-2">${p.safetyStock}</td>
            <td class="px-4 py-2 font-semibold">${totalStock(p.id)}</td>
            <td class="px-4 py-2 text-right"><button data-delete-product="${p.id}" class="delete-product-btn text-rose-500 hover:underline text-xs">刪除</button></td>
          </tr>`).join("") || `<tr><td colspan="8" class="px-4 py-8 text-center text-slate-400">尚無料號</td></tr>`}
      </tbody>
    </table>
  </div>`;
}

// ---- 管理後台 ----
function renderAdmin() {
  return `
  <p class="text-xs text-slate-500 mb-4">客戶與倉庫的新增／刪除已整合到「總覽」首頁，這裡管理帳號與資料備份。</p>
  <div class="bg-white rounded-xl shadow-sm p-6 max-w-2xl">
    <p class="font-semibold text-sm text-slate-700 mb-3">帳號管理</p>
    <table class="w-full text-sm">
      <thead class="text-slate-400 text-left"><tr><th class="py-1">姓名</th><th class="py-1">信箱</th><th class="py-1">角色</th><th class="py-1">所屬客戶</th></tr></thead>
      <tbody>${db.users.map(u => `<tr class="border-t"><td class="py-1.5">${u.name}</td><td class="py-1.5">${u.email}</td><td class="py-1.5">${ROLE_LABEL[u.role]}</td><td class="py-1.5">${u.clientId ? clientName(u.clientId) : "-"}</td></tr>`).join("")}</tbody>
    </table>
  </div>

  <div class="bg-white rounded-xl shadow-sm p-6 max-w-2xl mt-6">
    <p class="font-semibold text-sm text-slate-700 mb-2">資料備份與還原</p>
    <p class="text-xs text-slate-500 mb-3">資料目前存在這台電腦瀏覽器裡，換到別台電腦不會自動同步。先「匯出備份」下載 JSON 檔，帶到另一台電腦後用「匯入還原」讀取，就能接著用同一份資料。</p>
    <div class="flex items-center gap-3">
      <button id="export-backup-btn" class="border rounded-lg px-4 py-2 text-sm hover:bg-slate-100">⬇ 匯出備份</button>
      <label class="border rounded-lg px-4 py-2 text-sm hover:bg-slate-100 cursor-pointer">
        ⬆ 匯入還原
        <input id="import-backup-input" type="file" accept="application/json" class="hidden"/>
      </label>
    </div>
    <p id="backup-msg" class="text-xs hidden mt-2"></p>
  </div>`;
}

// ---- 操作說明 ----
function renderHelpContent() {
  const rows = [
    ["執行入庫 / 出庫異動", "✓", "✕"],
    ["查看所有公司與倉庫", "✓", "✕"],
    ["查看自己公司倉庫內容", "✓", "✓"],
    ["管理帳號 / 客戶 / 倉庫 / 料號", "✓", "✕"],
    ["匯出 Excel", "✓", "✕"],
  ];
  return `
  <div class="max-w-4xl space-y-8">
    <div>
      <h2 class="text-lg font-bold text-slate-800 mb-4">操作說明</h2>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="bg-white rounded-xl shadow-sm p-5">
          <p class="font-semibold text-slate-800 mb-2">管理員</p>
          <ul class="text-sm text-slate-600 space-y-1 list-disc list-inside">
            <li>查看所有公司與倉庫（首頁總覽）</li>
            <li>執行異動：選擇客戶/倉庫、類型，輸入品項數量與序號後立即生效</li>
            <li>管理料號、帳號、客戶與倉庫</li>
            <li>匯出報表</li>
          </ul>
        </div>
        <div class="bg-white rounded-xl shadow-sm p-5">
          <p class="font-semibold text-slate-800 mb-2">客戶</p>
          <ul class="text-sm text-slate-600 space-y-1 list-disc list-inside">
            <li>查看自己公司與旗下倉庫（首頁總覽）</li>
            <li>查看自己公司倉庫的庫存總覽</li>
            <li>查看自己公司的異動紀錄</li>
            <li>純閱覽，無法新增/編輯</li>
          </ul>
        </div>
      </div>
    </div>

    <div>
      <h3 class="text-base font-bold text-slate-800 mb-3">權限說明</h3>
      <div class="bg-white rounded-xl shadow-sm overflow-hidden">
        <table class="w-full text-sm">
          <thead class="bg-slate-100 text-slate-600 text-left">
            <tr><th class="px-4 py-2">功能</th><th class="px-4 py-2 text-center">管理員</th><th class="px-4 py-2 text-center">客戶</th></tr>
          </thead>
          <tbody>
            ${rows.map(r => `<tr class="border-t"><td class="px-4 py-2">${r[0]}</td><td class="px-4 py-2 text-center">${r[1]}</td><td class="px-4 py-2 text-center">${r[2]}</td></tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div>
      <h3 class="text-base font-bold text-slate-800 mb-3">異動流程</h3>
      <div class="flex flex-wrap gap-3 items-stretch">
        ${[
          ["1", "管理員選擇客戶/倉庫", "選擇入庫或出庫"],
          ["2", "輸入品項、數量、序號", "序號為必填"],
          ["3", "送出後立即生效", "庫存即時更新，並留下異動紀錄"],
          ["4", "客戶隨時查看", "登入查看自己公司倉庫的庫存與異動"],
        ].map(([n, title, sub], i, arr) => `
          <div class="flex items-center gap-3">
            <div class="bg-white rounded-xl shadow-sm p-4 w-48">
              <div class="w-6 h-6 rounded-full bg-slate-800 text-white text-xs flex items-center justify-center mb-2">${n}</div>
              <p class="text-sm font-semibold text-slate-800">${title}</p>
              <p class="text-xs text-slate-500 mt-1">${sub}</p>
            </div>
            ${i < arr.length - 1 ? `<span class="text-slate-300 text-xl">›</span>` : ""}
          </div>`).join("")}
      </div>
    </div>

    <div>
      <h3 class="text-base font-bold text-slate-800 mb-3">客戶與倉庫</h3>
      <div class="bg-white rounded-xl shadow-sm p-5 text-sm text-slate-600">
        系統以「客戶公司」為單位管理，一個客戶可以擁有多個倉庫。庫存直接以「商品 + 倉庫」為單位管理，不再細分儲位/架位。管理員可看到所有客戶與倉庫；客戶登入後只會看到自己公司旗下倉庫的內容，且為唯讀。
      </div>
    </div>
  </div>`;
}

// ---- 綁定事件 ----
function bindLayout() {
  document.getElementById("logout-btn").onclick = logout;
  document.getElementById("back-btn").onclick = goBack;
  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.onclick = () => navigateTo({ page: btn.dataset.nav, filterClientId: null, filterWarehouseId: null });
  });
  document.getElementById("move-toggle-btn")?.addEventListener("click", () => {
    moveMenuOpen = !moveMenuOpen;
    render();
  });
  bindFinanceNav();
  bindHrNav();

  if (view.page.startsWith("fin-")) bindFinancePage();
  if (view.page.startsWith("hr-")) bindHrPage();
  if (view.page === "home") bindHome();
  if (view.page === "dashboard") bindDashboardPage();
  if (view.page === "inventory") bindInventory();
  if (view.page === "client-settings") bindClientSettings();
  if (view.page === "client-new") bindClientNew();
  if (view.page === "movements") bindMovements();
  if (view.page === "item-detail") bindItemDetail();
  if (view.page === "move-in") bindMoveForm("inbound");
  if (view.page === "move-out") bindMoveForm("outbound");
  if (view.page === "move-transfer") bindTransferForm();
  if (view.page === "products") bindProducts();
  if (view.page === "admin") bindAdmin();
}

function bindMovements() {
  document.getElementById("export-btn")?.addEventListener("click", exportCSV);
  bindColumnFilters();
  bindItemLinks();
  bindPager();
  document.getElementById("movements-filter-clear-btn").onclick = () => {
    colMenu = { id: null, search: "" };
    movementsFilter = { types: [], warehouseIds: [], clientIds: [], dateFrom: "", dateTo: "", skuQuery: "", nameQuery: "", serialQuery: "", noteQuery: "" };
    render();
  };
}

function showMsg(id, text, isError) {
  const el = document.getElementById(id);
  el.textContent = text;
  el.className = `text-xs ${isError ? "text-rose-600" : "text-emerald-600"}`;
}

// 把每個品項列裡「已輸入但還沒按 Enter / 新增序號」的序號文字，先併入 draftItems，
// 避免點擊「新增品項」等會重繪畫面的按鈕時，把使用者剛打好但尚未提交的序號洗掉
function commitPendingSerialInputs() {
  let blocked = null;
  document.querySelectorAll(".item-row").forEach(row => {
    const idx = +row.dataset.idx;
    const input = row.querySelector(".serial-input");
    if (!input) return;
    const val = input.value.trim();
    if (!val || !draftItems[idx] || draftItems[idx].serials.includes(val)) return;
    if (serialExistsAnywhere(val)) { blocked = val; return; }
    draftItems[idx].serials.push(val);
  });
  return blocked;
}

function bindMoveForm(type) {
  const isOutbound = type === "outbound";
  document.getElementById("move-date").onchange = (e) => { draftMoveDate = e.target.value || todayISO(); };

  document.getElementById("move-client").onchange = (e) => {
    resetDraftForClient(e.target.value, type);
    render();
  };
  document.getElementById("move-warehouse").onchange = (e) => {
    draftWarehouseId = e.target.value;
    draftItems = [defaultDraftItem(type)];
    render();
  };
  document.getElementById("add-item-btn")?.addEventListener("click", () => {
    commitPendingSerialInputs();
    draftItems.unshift(defaultDraftItem(type));
    render();
  });
  document.querySelectorAll(".remove-item").forEach(btn => {
    btn.onclick = () => {
      commitPendingSerialInputs();
      const idx = +btn.closest(".item-row").dataset.idx;
      draftItems.splice(idx, 1);
      if (draftItems.length === 0) draftItems.push(defaultDraftItem(type));
      render();
    };
  });

  if (isOutbound) {
    document.querySelectorAll(".item-product-pick").forEach(inp => {
      const idx = +inp.closest(".item-row").dataset.idx;
      const apply = (final) => {
        const product = findStockedProductBySku(inp.value, draftWarehouseId);
        if (product && product.id !== draftItems[idx].productId) {
          draftItems[idx].productId = product.id;
          draftItems[idx].serials = [];
          draftItems[idx].qty = 0;
          render();
        } else if (final && !product) {
          render();
        }
      };
      inp.addEventListener("input", () => apply(false));
      inp.addEventListener("change", () => apply(true));
    });
    document.querySelectorAll(".serial-checkbox").forEach(cb => {
      cb.onchange = (e) => {
        const idx = +e.target.closest(".item-row").dataset.idx;
        const sn = e.target.value;
        if (e.target.checked) {
          if (!draftItems[idx].serials.includes(sn)) draftItems[idx].serials.push(sn);
        } else {
          draftItems[idx].serials = draftItems[idx].serials.filter(s => s !== sn);
        }
        render();
      };
    });
  } else {
    document.querySelectorAll(".item-product-input").forEach(inp => {
      inp.addEventListener("input", (e) => {
        const idx = +e.target.closest(".item-row").dataset.idx;
        const product = findProductBySkuText(e.target.value, draftClientId);
        draftItems[idx].productId = product?.id || "";
      });
    });
    document.querySelectorAll(".no-serial-toggle").forEach(cb => {
      cb.onchange = (e) => {
        const idx = +e.target.closest(".item-row").dataset.idx;
        draftItems[idx].noSerial = e.target.checked;
        draftItems[idx].serials = [];
        draftItems[idx].qty = 1;
        render();
      };
    });
    document.querySelectorAll(".item-row").forEach(row => {
      const idx = +row.dataset.idx;
      const input = row.querySelector(".serial-input");
      const addSerial = () => {
        const val = input.value.trim();
        if (!val) return;
        if (draftItems[idx].serials.includes(val)) { showMsg("move-msg", `序號重複：${val}`, true); return; }
        if (!isOutbound && serialExistsAnywhere(val)) { showMsg("move-msg", `序號已存在於庫存中，無法重複入庫：${val}`, true); return; }
        draftItems[idx].serials.push(val);
        render();
      };
      row.querySelector(".add-serial-btn")?.addEventListener("click", addSerial);
      input?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); addSerial(); }
      });
    });
    document.querySelectorAll(".remove-serial-btn").forEach(btn => {
      btn.onclick = () => {
        const idx = +btn.closest(".item-row").dataset.idx;
        const sidx = +btn.dataset.sidx;
        draftItems[idx].serials.splice(sidx, 1);
        render();
      };
    });
  }

  document.getElementById("submit-move-btn")?.addEventListener("click", () => {
    if (!isOutbound) {
      const blockedSerial = commitPendingSerialInputs();
      if (blockedSerial) { showMsg("move-msg", `序號已存在於庫存中，無法重複入庫：${blockedSerial}`, true); return; }
    }
    const note = document.getElementById("move-note").value.trim();
    const rows = [...document.querySelectorAll(".item-row")];
    const items = [];
    for (const row of rows) {
      const idx = +row.dataset.idx;
      let productId;
      if (isOutbound) {
        productId = draftItems[idx].productId;
      } else {
        const text = row.querySelector(".item-product-input").value;
        const product = findProductBySkuText(text, draftClientId);
        if (!product) { showMsg("move-msg", `找不到屬於「${clientName(draftClientId)}」的料號：${text}`, true); return; }
        productId = product.id;
      }

      if (!isOutbound && draftItems[idx].noSerial) {
        const qty = Math.max(1, +row.querySelector(".item-qty").value || 1);
        items.push({ productId, serials: [], qty });
        continue;
      }

      if (isOutbound) {
        const serials = draftItems[idx].serials;
        const qtyInput = row.querySelector(".item-qty");
        const qty = qtyInput ? Math.max(0, +qtyInput.value || 0) : 0;
        if (serials.length === 0 && qty === 0) {
          showMsg("move-msg", `請勾選序號或輸入無序號出庫數量：${productName(productId)}`, true);
          return;
        }
        const nonSerialAvail = nonSerialStockOf(productId, draftWarehouseId);
        if (qty > nonSerialAvail) {
          showMsg("move-msg", `無序號庫存不足：${productName(productId)} 僅剩 ${nonSerialAvail} 個`, true);
          return;
        }
        const dateErr = checkOutgoingDate(productId, draftWarehouseId, serials, qty, draftMoveDate);
        if (dateErr) { showMsg("move-msg", dateErr, true); return; }
        items.push({ productId, serials, qty });
        continue;
      }

      const serials = draftItems[idx].serials;
      if (serials.length === 0) {
        showMsg("move-msg", `請輸入至少一個序號：${productName(productId)}`, true);
        return;
      }
      items.push({ productId, serials, qty: 0 });
    }

    if (!isOutbound) {
      for (const it of items) {
        for (const sn of it.serials) {
          if (serialExistsAnywhere(sn)) {
            showMsg("move-msg", `序號已存在於庫存中，無法重複入庫：${sn}`, true);
            return;
          }
        }
      }
      const allSerials = items.flatMap(it => it.serials);
      const dup = allSerials.find((sn, i) => allSerials.indexOf(sn) !== i);
      if (dup) { showMsg("move-msg", `本次輸入的序號重複：${dup}`, true); return; }
    }

    const u = currentUser();
    items.forEach(it => {
      it.serials.forEach(sn => {
        applyMovement(it.productId, draftWarehouseId, type, sn, 1, note, u.id, draftMoveDate);
      });
      if (it.qty > 0) {
        applyMovement(it.productId, draftWarehouseId, type, null, it.qty, note, u.id, draftMoveDate);
      }
    });
    saveDB(db);
    resetDraftForClient(draftClientId, type);
    draftMoveDate = todayISO();
    view.page = "movements";
    render();
  });
}

function bindProducts() {
  document.getElementById("add-product-btn").onclick = () => {
    const clientId = document.getElementById("new-client").value;
    const sku = document.getElementById("new-sku").value.trim();
    const desc = document.getElementById("new-desc").value.trim();
    const unit = document.getElementById("new-unit").value.trim() || "PCS";
    const safetyStock = Math.max(0, +document.getElementById("new-safety").value || 0);

    if (!sku) { showMsg("product-msg", "請填寫料號", true); return; }
    if (db.products.some(p => p.sku === sku)) { showMsg("product-msg", "此料號已存在", true); return; }

    db.products.push({ id: "p" + Date.now(), sku, name: desc || sku, unit, safetyStock, clientId, category: document.getElementById("new-category").value || undefined });
    saveDB(db);
    render();
  };
  document.querySelectorAll(".delete-product-btn").forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.deleteProduct;
      if (db.serialUnits.some(s => s.productId === id)) {
        alert("此料號尚有庫存，無法刪除");
        return;
      }
      db.products = db.products.filter(p => p.id !== id);
      saveDB(db);
      render();
    };
  });
  document.getElementById("export-products-btn").onclick = exportProductsCSV;
}

function exportProductsCSV() {
  const rows = [["所屬客戶", "Material", "Material description", "類別", "單位", "安全庫存", "總庫存"]];
  db.products.forEach(p => rows.push([clientName(p.clientId), p.sku, p.name, p.category || "", p.unit, p.safetyStock, totalStock(p.id)]));
  const csv = "﻿" + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `料號清單_${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
}

function bindAdmin() {
  document.getElementById("export-backup-btn").onclick = () => {
    const json = JSON.stringify(db, null, 2);
    const blob = new Blob([json], { type: "application/json;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `倉管系統備份_${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
  };

  document.getElementById("import-backup-input").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed.users || !parsed.clients || !parsed.products) throw new Error("格式不符");
        if (!parsed.serialUnits) parsed.serialUnits = [];
        ensureFinanceData(parsed);
        db = parsed;
        saveDB(db);
        showMsg("backup-msg", "匯入成功，資料已還原");
        setTimeout(() => { logout(); }, 800);
      } catch (err) {
        showMsg("backup-msg", "匯入失敗：檔案格式不正確", true);
      }
    };
    reader.readAsText(file);
  };
}

// ---- CSV 匯出 ----
function exportCSV() {
  const rows = [["日期", "客戶", "倉庫", "類型", "Material", "Material description", "序號", "數量", "備註", "操作人"]];
  getFilteredMovements().forEach(m => rows.push([
    dateOnly(m.timestamp), clientName(clientOfWarehouse(m.warehouseId)), warehouseName(m.warehouseId),
    TYPE_LABEL[m.type] || m.type, productSkuOf(m.productId), productName(m.productId), m.serialNo || "",
    m.delta, m.note || "", userName(m.operatorId),
  ]));
  const csv = "﻿" + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `異動紀錄_${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
}

render();
