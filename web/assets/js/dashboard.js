// web/assets/js/dashboard.js
import { authedFetch, requireAuth, logout, checkExtensionInstalled, CHROME_STORE_URL } from "./api.js?v=3";
import { BookStoreEngine, generateBookCoverSvg } from "./book-store-cache.js?v=4";

let user = null;
const bookStoreEngine = new BookStoreEngine(authedFetch);
let activeStoreCategory = "ALL";

// --- CASCADING STORE CONFIGURATION ---
const BOOK_CATEGORIES = {
  "Technology & Computing": [
      "Computer Science", "Software Engineering", "Data Engineering", "Cybersecurity",
      "Information Technology", "Artificial Intelligence", "Network Engineering",
      "Web Development", "Cloud Computing", "Machine Learning", "Information Systems"
  ],
  "Medicine & Health": [
      "Nursing", "Medicine and Surgery", "Clinical Medicine", "Pharmacy",
      "Dentistry", "Public Health", "Biomedical Science", "Radiography",
      "Physiotherapy", "Medical Laboratory Science", "Nutrition and Dietetics"
  ],
  "Education & Teaching": [
      "Mathematics Education", "English and Literature", "Kiswahili", "French",
      "Computer Studies", "General Science", "Physics Education", "Chemistry Education",
      "Biology Education", "Early Childhood Education", "Special Needs Education", "Physical Education"
  ],
  "Business & Commerce": [
      "Accounting", "Finance", "Business Administration", "Marketing",
      "Human Resource Management", "E-commerce", "Economics",
      "Supply Chain Management", "Entrepreneurship", "Actuarial Science", "Banking"
  ],
  "Engineering": [
      "Civil Engineering", "Mechanical Engineering", "Electrical Engineering",
      "Chemical Engineering", "Aerospace Engineering", "Mechatronics",
      "Biomedical Engineering", "Automotive Engineering", "Agricultural Engineering"
  ],
  "Law & Legal Studies": [
      "Commercial Law", "Criminal Law", "International Law",
      "Constitutional Law", "Human Rights Law", "Intellectual Property Law", "Family Law"
  ],
  "Arts & Humanities": [
      "History", "Geography", "Sociology", "Psychology", "Philosophy",
      "Political Science", "Theology", "Anthropology", "Communication Studies", "Journalism"
  ],
  "Architecture & Design": [
      "Architecture", "Interior Design", "Urban Planning",
      "Landscape Architecture", "Graphic Design", "Industrial Design", "Fashion Design"
  ],
  "Agriculture & Environmental": [
      "Agriculture", "Environmental Science", "Forestry",
      "Veterinary Medicine", "Agribusiness", "Horticulture", "Marine Biology"
  ],
  "Literature & Fiction": [
      "African Literature", "Contemporary Fiction", "Sci-Fi & Fantasy",
      "Mystery & Thriller", "Biographies & Memoirs", "Classics", "Short Stories"
  ]
};

function ensureStoreCategoryTabs() {
  const grid = document.getElementById("bookStoreGrid");
  if (!grid || document.getElementById("storeCategoryTabsBar")) return;

  const counts = bookStoreEngine.getCategoryCounts();
  const tabs = [
    { id: "ALL", label: `All Store (${counts.ALL})` },
    { id: "BOOK", label: `📚 Textbooks (${counts.BOOK})` },
    { id: "NOVEL", label: `📖 Novels • KES 100 (${counts.NOVEL})` },
    { id: "PAST_PAPER", label: `📝 Past Papers • KES 10 (${counts.PAST_PAPER})` },
    { id: "OTHER", label: `📁 Others & Folders (${counts.OTHER})` },
  ];

  const barHtml = `
    <div id="storeCategoryTabsBar" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px;">
      ${tabs.map(t => `
        <button type="button" data-store-cat="${t.id}" style="padding:8px 14px;border-radius:999px;border:1px solid ${activeStoreCategory === t.id ? '#3b82f6' : '#334155'};background:${activeStoreCategory === t.id ? '#3b82f6' : 'var(--bg-card, #1e293b)'};color:#fff;font-size:0.82rem;font-weight:700;cursor:pointer;transition:0.15s;">
          ${t.label}
        </button>
      `).join("")}
    </div>
  `;
  grid.insertAdjacentHTML("beforebegin", barHtml);

  document.getElementById("storeCategoryTabsBar").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-store-cat]");
    if (!btn) return;
    activeStoreCategory = btn.dataset.storeCat;
    updateStoreCategoryTabLabels();
    applyLocalBookFilters();
  });
}

function updateStoreCategoryTabLabels() {
  const bar = document.getElementById("storeCategoryTabsBar");
  if (!bar) return;
  const counts = bookStoreEngine.getCategoryCounts();
  const labels = {
    ALL: `All Store (${counts.ALL})`,
    BOOK: `📚 Textbooks (${counts.BOOK})`,
    NOVEL: `📖 Novels • KES 100 (${counts.NOVEL})`,
    PAST_PAPER: `📝 Past Papers • KES 10 (${counts.PAST_PAPER})`,
    OTHER: `📁 Others & Folders (${counts.OTHER})`,
  };
  bar.querySelectorAll("[data-store-cat]").forEach(btn => {
    const cat = btn.dataset.storeCat;
    btn.textContent = labels[cat] || cat;
    const isSelected = cat === activeStoreCategory;
    btn.style.background = isSelected ? "#3b82f6" : "var(--bg-card, #1e293b)";
    btn.style.borderColor = isSelected ? "#3b82f6" : "#334155";
  });
}

function applyLocalBookFilters() {
  ensureStoreCategoryTabs();
  updateStoreCategoryTabLabels();
  const field = document.getElementById("storeFieldFilter")?.value || "";
  const course = document.getElementById("storeCourseFilter")?.value || "";
  const unit = document.getElementById("storeUnitFilter")?.value || "";
  const filtered = bookStoreEngine.filterLocal({
    itemType: activeStoreCategory,
    field,
    course,
    unit
  });
  renderBookGrid(filtered);
}

function initStoreFilters() {
  const fieldSelect = document.getElementById('storeFieldFilter');
  const courseSelect = document.getElementById('storeCourseFilter');
  const unitInput = document.getElementById('storeUnitFilter');
  if (!fieldSelect) return;

  const fields = Object.keys(BOOK_CATEGORIES).sort();
  let html = '<option value="">-- All Fields --</option>';
  fields.forEach(f => {
      html += `<option value="${f}">${f}</option>`;
  });
  fieldSelect.innerHTML = html;

  fieldSelect.addEventListener('change', () => {
    updateStoreCourses();
    applyLocalBookFilters();
  });

  courseSelect?.addEventListener('change', applyLocalBookFilters);
  unitInput?.addEventListener('input', applyLocalBookFilters);
}

function updateStoreCourses() {
  const fieldId = document.getElementById('storeFieldFilter').value;
  const courseSelect = document.getElementById('storeCourseFilter');
  if (!courseSelect) return;

  courseSelect.innerHTML = '<option value="">-- All Courses --</option>';

  if (fieldId && BOOK_CATEGORIES[fieldId]) {
      const courses = BOOK_CATEGORIES[fieldId].sort();
      courses.forEach(c => {
          courseSelect.innerHTML += `<option value="${c}">${c}</option>`;
      });
  }
}

// --- PLANS CATALOG (Updated to Weekly 100 KES + Pay-Per-Sim 20/50 KES) ---
const PLANS_CATALOG = {
  "SIM_STATIC_20": { amount: 20, name: "Static Simulation Unlock (KES 20)" },
  "SIM_AI_50": { amount: 50, name: "AI Simulation Generation (KES 50)" },
  "ECONOMY_NOTE": { amount: 50, name: "Economy Note Token (Pay-As-You-Go)" },
  "QUICK_PASS": { amount: 100, name: "Quick Pass (Weekly)" },
  "STARTUP": { amount: 100, name: "Startup Plan (Weekly)" },
  "LECTURE_PASS": { amount: 250, name: "Lecture Pass (Monthly)" },
  "BASIC": { amount: 250, name: "Basic Plan (Monthly)" },
  "MASTER_PASS": { amount: 500, name: "Master Pass (Monthly)" },
  "WEEKLY_SCHOLAR": { amount: 800, name: "Weekly Scholar / Standard Plan" },
  "STANDARD": { amount: 800, name: "Standard Plan (Monthly)" },
  "MONTHLY_PRO": { amount: 2500, name: "Monthly Pro / Premium Plan" },
  "PREMIUM": { amount: 2500, name: "Premium Plan (Monthly)" }
};

// --- CANONICAL TIER NORMALIZATION ---
const SIM_ELIGIBLE_TIERS = new Set([
  "LECTURE",
  "LECTURE_PASS",
  "BASIC",
  "MASTER",
  "MASTER_PASS",
  "STANDARD",
  "WEEKLY",
  "WEEKLY_SCHOLAR",
  "PREMIUM",
  "MONTHLY",
  "MONTHLY_PRO"
]);

function normalizePlan(raw) {
  const key = String(raw || "FREE").trim().toUpperCase();
  const map = {
    FREE: "FREE",
    ECONOMY: "FREE",
    ECONOMY_NOTE: "QUICK_PASS",
    STARTUP: "QUICK_PASS",
    QUICK: "QUICK_PASS",
    QUICK_PASS: "QUICK_PASS",
    PDF_PASS: "QUICK_PASS",
    BASIC: "LECTURE_PASS",
    LECTURE: "LECTURE_PASS",
    LECTURE_PASS: "LECTURE_PASS",
    MASTER: "MASTER_PASS",
    MASTER_PASS: "MASTER_PASS",
    STANDARD: "WEEKLY_SCHOLAR",
    WEEKLY: "WEEKLY_SCHOLAR",
    WEEKLY_SCHOLAR: "WEEKLY_SCHOLAR",
    PREMIUM: "MONTHLY_PRO",
    MONTHLY: "MONTHLY_PRO",
    MONTHLY_PRO: "MONTHLY_PRO"
  };
  return map[key] || key;
}

function canAccessSimulators(rawPlan) {
  const normalized = normalizePlan(rawPlan);
  return SIM_ELIGIBLE_TIERS.has(normalized) || SIM_ELIGIBLE_TIERS.has(String(rawPlan || "").trim().toUpperCase());
}

function cleanPhoneNumber(raw) {
  let digits = raw.replace(/[^0-9]/g, "");
  if (digits.startsWith("0")) digits = "254" + digits.substring(1);
  else if (digits.length === 9 && (digits.startsWith("7") || digits.startsWith("1"))) digits = "254" + digits;
  return digits;
}

// --- HELPER: CLEAN ERROR MESSAGE EXTRACTOR ---
function extractErrorMessage(data) {
  if (!data) return "An unknown error occurred.";
  if (typeof data === "string") return data;

  if (Array.isArray(data.detail)) {
    return data.detail
      .map(err => `${err.loc ? err.loc.slice(1).join(".") + ": " : ""}${err.msg}`)
      .join("\n");
  }

  if (typeof data.detail === "string") return data.detail;
  if (data.detail?.message && typeof data.detail.message === "string") return data.detail.message;
  if (data.message && typeof data.message === "string") return data.message;

  try {
    return JSON.stringify(data);
  } catch (e) {
    return "Request failed.";
  }
}

// --- THEME ENGINE ---
const themeToggleBtn = document.getElementById("themeToggleBtn");
const themeIcon = document.getElementById("themeIcon");
const themeText = document.getElementById("themeText");

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("theme", theme);

  if (theme === "light") {
    if (themeIcon) themeIcon.textContent = "🌙";
    if (themeText) themeText.textContent = "Dark Mode";
  } else {
    if (themeIcon) themeIcon.textContent = "☀️";
    if (themeText) themeText.textContent = "Light Mode";
  }
}

const savedTheme = localStorage.getItem("theme") || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
applyTheme(savedTheme);

if (themeToggleBtn) {
  themeToggleBtn.addEventListener("click", () => {
    const currentTheme = document.documentElement.getAttribute("data-theme");
    applyTheme(currentTheme === "light" ? "dark" : "light");
  });
}

// --- UTC MIDNIGHT RESET TIMER CALCULATOR ---
function getTimeUntilMidnightUTC() {
  const now = new Date();
  const tomorrowUTC = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0));
  const diffMs = tomorrowUTC - now;

  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  return `${hours}h ${minutes}m`;
}

// --- DUAL-MODE SUBSCRIPTION & QUOTA EXHAUSTION ALERT MODAL ---
function showEntitlementModal({ featureName, recommendedTier = "WEEKLY_SCHOLAR", priceText = "800 KES/mo", isQuotaDepleted = false, detailMessage = null }) {
  const existingModal = document.getElementById('entitlementModal');
  if (existingModal) existingModal.remove();

  const resetTimeStr = getTimeUntilMidnightUTC();
  const currentPlanName = normalizePlan(user?.plan || 'FREE');

  const headerIcon = isQuotaDepleted ? "⏳" : "🔒";
  const modalTitle = isQuotaDepleted ? "Daily Limit Reached" : "Subscription Pass Needed";

  let mainDescription = "";
  if (isQuotaDepleted) {
    mainDescription = detailMessage || `You have reached your daily privilege limit for <strong>${featureName}</strong> on the <strong>${currentPlanName} Plan</strong> today.`;
  } else {
    mainDescription = `Your current plan (<strong>${currentPlanName}</strong>) does not include access to <strong>${featureName}</strong>. Subscribe to an eligible pass to unlock access instantly.`;
  }

  const quotaBoxHtml = isQuotaDepleted ? `
    <div style="background: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.3); border-radius: 10px; padding: 12px; margin: 14px 0; text-align: center; color: #f59e0b; font-weight: 600; font-size: 0.88rem;">
      🕒 Daily quota resets in <strong>${resetTimeStr}</strong> (00:00 UTC)
    </div>
  ` : '';

  const modalHtml = `
    <div id="entitlementModal" class="entitlement-modal-overlay" style="position:fixed;top:0;left:0;width:100vw;height:100vh;background:rgba(3,7,18,0.85);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;z-index:99999;">
      <div class="entitlement-modal-card" style="background:var(--bg-card, #0f172a);border:1px solid #3b82f6;border-radius:16px;padding:28px;max-width:480px;width:90%;color:#fff;box-shadow:0 20px 50px rgba(0,0,0,0.6);text-align:center;">
        <div style="font-size:2.5rem;margin-bottom:8px;">${headerIcon}</div>
        <h3 style="margin:0 0 10px 0;font-size:1.3rem;">${modalTitle}</h3>
        <p style="color:#94a3b8;font-size:0.88rem;line-height:1.5;margin-bottom:12px;">
          ${mainDescription}
        </p>

        ${quotaBoxHtml}

        <div style="background: rgba(59, 130, 246, 0.08); border: 1px solid rgba(59, 130, 246, 0.2); border-radius: 10px; padding: 12px; text-align: left; margin-bottom: 20px;">
          <div style="font-size: 0.78rem; font-weight: 700; color: #60a5fa; text-transform: uppercase; margin-bottom: 6px;">Qualifying Subscription Passes:</div>
          <ul style="margin: 0; padding-left: 18px; font-size: 0.82rem; color: #cbd5e1; line-height: 1.5;">
            <li><strong>Quick / Startup Pass</strong> — 100 KES / week (1 Hr YouTube Notes / Day)</li>
            <li><strong>Lecture / Basic Pass</strong> — 250 KES / mo (2 Hrs Notes + Free Downloads)</li>
            <li><strong style="color: #60a5fa;">Weekly Scholar / Standard</strong> — 800 KES / mo (4 Hrs Notes + Sims/day)</li>
            <li><strong style="color: #60a5fa;">Monthly Pro / Premium</strong> — 2500 KES / mo (Unlimited Capture + Unlimited AI)</li>
          </ul>
        </div>

        <div style="display:flex;gap:12px;justify-content:center;">
          <button onclick="document.getElementById('entitlementModal').remove()" style="padding:10px 18px;background:#334155;border:none;border-radius:8px;color:#fff;cursor:pointer;font-weight:600;">Close</button>
          <button onclick="document.getElementById('entitlementModal').remove(); window.openPaymentModal('${recommendedTier}', '${priceText}');" style="padding:10px 20px;background:#3b82f6;border:none;border-radius:8px;color:#fff;cursor:pointer;font-weight:700;">Subscribe to ${recommendedTier} (${priceText})</button>
        </div>
      </div>
    </div>
  `;
  document.body.insertAdjacentHTML('beforeend', modalHtml);
}

// --- BOOK & STORE ITEM HELPERS ---
const escHtml = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
window._books = {};
window._bookFallbackCover = (bookId) => {
  const b = window._books[bookId];
  return b ? generateBookCoverSvg(b) : "/assets/icon.png";
};

function getItemBadgeMarkup(b) {
  const type = (b.item_type || "BOOK").toUpperCase();
  const folderTag = b.is_folder ? ` • 📁 ${b.folder_file_count || ""} Files` : "";
  if (type === "NOVEL") {
    return `<span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:0.68rem;font-weight:700;background:rgba(236,72,153,0.16);color:#f472b6;margin-bottom:6px;">NOVEL${folderTag}</span>`;
  }
  if (type === "PAST_PAPER") {
    return `<span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:0.68rem;font-weight:700;background:rgba(14,165,233,0.16);color:#38bdf8;margin-bottom:6px;">PAST PAPER${folderTag}</span>`;
  }
  if (type === "OTHER") {
    return `<span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:0.68rem;font-weight:700;background:rgba(245,158,11,0.16);color:#fbbf24;margin-bottom:6px;">${b.is_folder ? "📁 FOLDER BUNDLE" : "RESOURCE"}${folderTag}</span>`;
  }
  return `<span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:0.68rem;font-weight:700;background:rgba(99,102,241,0.16);color:#818cf8;margin-bottom:6px;">TEXTBOOK${folderTag}</span>`;
}

function openBook(bookId) {
  const b = window._books[bookId];
  if (b && b.is_folder) {
    window.open(`/books/${encodeURIComponent(bookId)}/download`, "_blank");
    return;
  }
  window.open(`/reader?bookId=${encodeURIComponent(bookId)}`, "_blank");
}

window.afterPayment = async () => {
  document.getElementById("paymentModal")?.remove();
  if (window._lastPayWasBook) {
    await bookStoreEngine.invalidate();
    loadBookStoreCatalog();
    loadCustomerLibraryAndPurchases();
  } else if (window._lastPayWasSim) {
    window._lastPayWasSim = false;
  } else {
    location.reload();
  }
};

// --- CUSTOMER LIBRARY & PURCHASES LOADER ---
async function loadOwnedBooks() {
  const box = document.getElementById("customerLibraryModules");
  if (!box) return;
  box.innerHTML = `<p style="color: var(--text-muted);">Loading your library items...</p>`;
  try {
    const res = await authedFetch("/books/my-library");
    const books = res.json ? await res.json() : res;
    if (!Array.isArray(books) || !books.length) {
      box.innerHTML = `<p style="color: var(--text-muted); grid-column: 1 / -1;">You haven't bought any books, novels, past papers, or folders yet. Open the Store to get started.</p>`;
      return;
    }
    books.forEach(b => { window._books[b.id] = b; });
    box.innerHTML = books.map(b => {
      const coverSrc = b.cover_url || generateBookCoverSvg(b);
      const actionLabel = b.is_folder ? "Download Folder (.ZIP)" : "Read & Download";
      return `
      <div style="background: var(--bg-main); border: 1px solid var(--border-color); padding: 14px; border-radius: 8px; display: flex; gap: 12px;">
        <img src="${coverSrc}" loading="lazy" decoding="async" alt="" onerror="this.onerror=null;this.src=window._bookFallbackCover('${escHtml(b.id)}')" style="width: 56px; height: 76px; object-fit: cover; border-radius: 6px; background: #1e293b;">
        <div style="flex: 1;">
          ${getItemBadgeMarkup(b)}
          <h4 style="margin: 0 0 4px 0; font-size: 0.95rem;">${escHtml(b.title)}</h4>
          <p style="font-size: 0.78rem; color: var(--text-muted); margin: 0 0 10px 0;">${escHtml(b.course)} • ${escHtml(b.unit)}</p>
          <button class="btn-action" data-read="${b.id}" style="padding: 6px 14px; font-size: 0.82rem; background: #10b981;">${actionLabel}</button>
        </div>
      </div>`;
    }).join("");
    box.onclick = (e) => {
      const t = e.target.closest("[data-read]");
      if (t) openBook(t.dataset.read);
    };
  } catch (err) {
    box.innerHTML = `<p style="color: #ef4444; grid-column: 1 / -1;">Failed to load your library.</p>`;
  }
}

async function loadCustomerLibraryAndPurchases() {
  loadOwnedBooks();

  const tbody = document.getElementById("customerPurchasesTableBody");
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 20px;">Loading store purchase history...</td></tr>`;

  try {
    const res = await authedFetch("/payments/my-transactions");
    let transactions = res;
    if (res.json) transactions = await res.json();

    if (!Array.isArray(transactions) || transactions.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 20px;">No store purchases found. Visit the Store to unlock items.</td></tr>`;
      return;
    }

    tbody.innerHTML = transactions.map(tx => `
      <tr>
        <td style="font-family: monospace; font-size: 0.82rem;">${escHtml(tx.id || tx.transaction_id)}</td>
        <td><span style="font-weight: 500; color: var(--text-main);">${escHtml(tx.item_name)}</span></td>
        <td style="font-weight: 600;">KES ${tx.amount}</td>
        <td><span class="status-chip ${tx.status ? tx.status.toLowerCase() : 'completed'}">${tx.status || 'COMPLETED'}</span></td>
        <td>${new Date(tx.created_at || Date.now()).toLocaleDateString()}</td>
      </tr>
    `).join("");
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: #ef4444; padding: 20px;">Failed to load transactions.</td></tr>`;
  }
}

// --- ULTRA-FAST SWR + PRE-BUCKETED INDEX STORE RENDERER ---
let _renderGeneration = 0;

function renderBookGrid(books) {
  const grid = document.getElementById("bookStoreGrid");
  if (!grid) return;

  grid.style.display = "grid";
  grid.style.gridTemplateColumns = "repeat(auto-fill, minmax(240px, 1fr))";
  grid.style.gap = "24px";

  if (!Array.isArray(books) || books.length === 0) {
    grid.innerHTML = `<p style="color: var(--text-muted); grid-column: 1 / -1;">No items found matching your filter.</p>`;
    return;
  }

  for (const b of books) {
    window._books[b.id] = b;
  }

  const generation = ++_renderGeneration;
  grid.innerHTML = "";

  const chunkSize = 24;
  let currentIndex = 0;

  function renderChunk() {
    if (generation !== _renderGeneration) return;
    const chunk = books.slice(currentIndex, currentIndex + chunkSize);
    if (!chunk.length) return;

    const fragmentHtml = chunk.map(b => {
      const cover = b._resolvedCover || b.cover_url || generateBookCoverSvg(b);
      const ownedLabel = b.is_folder ? "Download Folder" : "Read & Download";
      const mainBtn = b.owned
        ? `<button class="btn-action" data-act="read" data-id="${b.id}" style="padding: 8px 16px; font-weight: 600; font-size: 0.85rem; background: #10b981;">${ownedLabel}</button>`
        : `<button class="btn-action" data-act="pay" data-id="${b.id}" style="padding: 8px 16px; font-weight: 600; font-size: 0.85rem; background: #3b82f6;">Pay Now (KES ${b.price})</button>`;
      const adminLink = (!b.owned && b.admin_preview)
        ? `<a href="#" data-act="read" data-id="${b.id}" style="display:block; margin-top: 8px; font-size: 0.75rem; color: #f59e0b; text-align: right;">Admin preview</a>`
        : "";

      return `
        <div class="card" style="content-visibility: auto; contain-intrinsic-size: 240px 390px; display: flex; flex-direction: column; justify-content: space-between; background: var(--bg-card, #1e293b); border: 1px solid #334155; border-radius: 12px; padding: 16px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1);">
          <div>
            <div style="width: 100%; height: 240px; background: #0f172a; border-radius: 8px; margin-bottom: 12px; overflow: hidden; display: flex; align-items: center; justify-content: center;">
              <img src="${cover}" loading="lazy" decoding="async" alt="${escHtml(b.title)}" onerror="this.onerror=null;this.src=window._bookFallbackCover('${escHtml(b.id)}')" style="width: 100%; height: 100%; object-fit: cover;">
            </div>
            ${getItemBadgeMarkup(b)}
            <h4 style="margin: 0 0 6px 0; font-size: 1.02rem; color: var(--text-main); line-height: 1.3;">${escHtml(b.title)}</h4>
            <p style="font-size: 0.8rem; color: #94a3b8; margin: 0 0 10px 0; line-height: 1.4;">${escHtml(b.course)}<br>${escHtml(b.unit)}</p>
          </div>
          <div style="margin-top: auto; padding-top: 12px; border-top: 1px solid #334155;">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <span style="font-weight: 800; color: ${b.owned ? '#10b981' : '#38bdf8'}; font-size: 1.05rem;">${b.owned ? "Owned ✓" : "KES " + b.price}</span>
              ${mainBtn}
            </div>
            ${adminLink}
          </div>
        </div>`;
    }).join("");

    grid.insertAdjacentHTML('beforeend', fragmentHtml);
    currentIndex += chunkSize;

    if (currentIndex < books.length) {
      requestAnimationFrame(renderChunk);
    }
  }

  renderChunk();

  grid.onclick = (e) => {
    const t = e.target.closest("[data-act]");
    if (!t) return;
    e.preventDefault();
    const b = window._books[t.dataset.id];
    if (!b) return;
    if (t.dataset.act === "read") openBook(b.id);
    else window.openPaymentModal(b.id, `KES ${b.price}`, b.price, b.title);
  };
}

async function loadBookStoreCatalog() {
  const grid = document.getElementById("bookStoreGrid");
  if (!grid) return;

  if (!grid.children.length) {
    grid.innerHTML = `<p style="color: var(--text-muted); grid-column: 1 / -1;">Loading store catalog...</p>`;
  }

  try {
    await bookStoreEngine.loadCatalog(user?.id || user?.email, () => {
      applyLocalBookFilters();
    });
  } catch (err) {
    if (!grid.children.length || grid.textContent.includes("Loading store catalog")) {
      grid.innerHTML = `<p style="color: #ef4444; grid-column: 1 / -1;">Failed to load store inventory.</p>`;
    }
  }
}

window.handleBookAction = async function(event, bookId, isOwned, price, title) {
  if (isOwned) {
    const btn = event.currentTarget;
    const originalText = btn.textContent;
    btn.textContent = "Opening...";
    btn.disabled = true;

    setTimeout(() => {
        openBook(bookId);
        btn.textContent = originalText;
        btn.disabled = false;
    }, 200);
  } else {
    window.openPaymentModal(bookId, `KES ${price}`, price, title);
  }
};

document.getElementById("filterBooksBtn")?.addEventListener("click", () => {
  applyLocalBookFilters();
});

// --- FACULTY & COURSE STATIC LIBRARY DATA ---
const FACULTY_DATA = {
  Technology: [
    "Artificial_Intelligence", "Bioinformatics", "Blockchain_Technology", "Building_and_Construction_Technology",
    "Cloud_Computing", "Computer_Animation", "Computer_Engineering", "Computer_Information_Systems_CIS",
    "Computer_Science", "Cybersecurity_and_Cyber_Defense", "Data_Science_and_Analytics", "Database_Management_Systems",
    "Digital_Forensics", "Educational_Technology", "Electrical_and_Electronics_Technology", "Game_Development",
    "Geographic_Information_Systems_GIS", "Health_Information_Management", "Information_Communication_Technology_ICT",
    "Information_Science", "Information_Technology_IT", "Instrumentation_and_Control_Systems_Technology",
    "Internet_of_Things_IoT", "Management_Information_Systems_MIS", "Mobile_Application_Development", "Multimedia_Technology",
    "Network_Administration", "Robotics_and_Mechatronics", "Software_Engineering", "Telecommunications_Engineering",
    "Virtual_and_Augmented_Reality_VR_AR", "Web_Design_and_Development"
  ],
  Engineering: [
    "Aerospace_Engineering", "Agricultural_Engineering", "Automotive_Engineering", "Bioengineering",
    "Biomedical_Engineering", "Chemical_Engineering", "Civil_Engineering", "Computer_Engineering",
    "Electrical_Engineering", "Environmental_Engineering", "Industrial_Engineering", "Materials_Science_and_Engineering",
    "Mechanical_Engineering", "Mechatronics_Engineering", "Mining_Engineering", "Nuclear_Engineering",
    "Petroleum_Engineering", "Robotics_Engineering", "Software_Engineering", "Structural_Engineering", "Systems_Engineering"
  ],
  Education: [
    "BEd_Science_Mathematics_and_Physics", "BEd_Science_Biology_and_Chemistry", "BEd_Arts_Geography_and_Mathematics",
    "BEd_Computer_Science", "MEd_Mathematics_Education", "MEd_Science_Education", "PGDE_Science_STEM",
    "BEd_Technology_Education", "Diploma_in_Teacher_Education_Science"
  ],
  Business: [
    "Accounting", "Actuarial_Science", "Banking_and_Finance", "Business_Administration", "Business_Analytics",
    "Business_Communication", "Commerce_BCom", "Corporate_Governance", "E_Commerce", "Entrepreneurship_and_Innovation",
    "Financial_Engineering", "Hospitality_and_Tourism_Management", "Human_Resource_Management", "International_Business",
    "Logistics_and_Supply_Chain_Management", "Management_Information_Systems_MIS", "Marketing_and_Digital_Strategy",
    "Operations_Management", "Project_Management", "Real_Estate_Management", "Strategic_Management"
  ],
  Medical_and_Health_Sciences: [
    "School_of_Nursing", "Medicine_and_Surgery", "Anatomy", "Clinical_Medicine"
  ]
};

// --- DYNAMIC MODULE ROUTING ENGINE ---
const COURSE_MODULES = {
  "Database_Management_Systems": [
    { file: "single-node.html", name: "Single-Node Database Architecture" },
    { file: "shared-everything.html", name: "Shared-Everything Architecture (SMP)" },
    { file: "shared-disk.html", name: "Shared-Disk Architecture (SAN)" },
    { file: "shared-nothing.html", name: "Shared-Nothing Architecture (MPP)" },
    { file: "master-slave-replication.html", name: "Master-Slave Replication" },
    { file: "multi-master.html", name: "Multi-Master Replication" },
    { file: "peer-to-peer.html", name: "Peer-to-Peer Database Architecture" },
    { file: "serverless-database.html", name: "Serverless Database Architecture" },
    { file: "sharding.html", name: "Horizontal Partitioning (Sharding)" },
    { file: "vertical-partitioning.html", name: "Vertical Partitioning" },
    { file: "range-partitioning.html", name: "Range Partitioning" },
    { file: "hash-partitioning.html", name: "Hash Partitioning" },
    { file: "list-partitioning.html", name: "List Partitioning" },
    { file: "composite-partitioning.html", name: "Composite Partitioning" },
    { file: "concurrency-control-locking.html", name: "Concurrency Control and Locking" },
    { file: "mvcc.html", name: "Multi-Version Concurrency Control" },
    { file: "two-phase-locking.html", name: "Two-Phase Locking (2PL)" },
    { file: "occ.html", name: "Optimistic Concurrency Control" },
    { file: "wal.html", name: "Write-Ahead Logging (WAL)" },
    { file: "aries.html", name: "ARIES Recovery Protocol" },
    { file: "buffer-pool.html", name: "Buffer Pool Management" },
    { file: "lru-eviction.html", name: "LRU Cache Eviction" },
    { file: "clock-replacement.html", name: "Clock Page Replacement" },
    { file: "cost-based-optimizer.html", name: "Cost-Based Query Optimization" },
    { file: "plan-execution-trees.html", name: "Plan Selection & Execution Trees" },
    { file: "btree-splits.html", name: "B+ Tree Index Node Splitting" },
    { file: "lsm-compaction.html", name: "LSM-Tree Log Compaction" },
    { file: "write-amplification.html", name: "Write Amplification Modeling" },
    { file: "in-memory-tiering.html", name: "In-Memory Data Tiering" },
    { file: "deadlock-detection.html", name: "Transaction Deadlock Detection" },
    { file: "two-phase-commit.html", name: "Two-Phase Commit Protocol (2PC)" },
    { file: "three-phase-commit.html", name: "Three-Phase Commit Protocol (3PC)" },
    { file: "vector-hnsw.html", name: "Vector Database Indexing (HNSW)" },
    { file: "columnar-compaction.html", name: "Columnar Storage Compaction" },
    { file: "raft.html", name: "Distributed Consensus (Raft)" },
    { file: "paxos.html", name: "Distributed Consensus (Paxos)" },
    { file: "concurrency-comparison.html", name: "MVCC vs 2PL vs OCC Comparison" },
    { file: "distributed-transactions.html", name: "Distributed Transactions (Capstone)" },
    { file: "database-architecture.html", name: "Full Database System Architecture" },
    { file: "database-design-space.html", name: "The Database Design Space (Finale)" }
  ],
  "Software_Engineering": [
    { file: "agile-scrum-sprints.html", name: "Agile Scrum Sprint Cycles" },
    { file: "kanban-bottlenecks.html", name: "Kanban Board Bottlenecks" },
    { file: "git-branching-merging.html", name: "Git Branching and Merging Workflows" },
    { file: "cicd-pipeline.html", name: "CI/CD Pipeline Build & Deployment Stages" },
    { file: "blue-green-deployment.html", name: "Blue-Green Deployment Routing" },
    { file: "canary-release.html", name: "Canary Release Traffic Shifting" },
    { file: "microservices-discovery.html", name: "Microservices Service Discovery & Choreography" },
    { file: "event-driven-queues.html", name: "Event-Driven Architecture Message Queues" },
    { file: "load-balancing-routing.html", name: "Load Balancing and Traffic Routing" },
    { file: "circuit-breaker.html", name: "Circuit Breaker Pattern State Transitions" },
    { file: "rate-limiting.html", name: "Rate Limiting Token Bucket & Leaky Bucket" },
    { file: "rest-vs-grpc.html", name: "REST vs. gRPC Network Payload Latency" },
    { file: "api-gateway-auth.html", name: "API Gateway Routing & Authentication Flows" },
    { file: "clean-architecture.html", name: "Clean Architecture & Layered Dependencies" },
    { file: "design-patterns.html", name: "Design Patterns (Observer, Strategy, etc.)" },
    { file: "memory-stack-heap.html", name: "Object-Oriented Memory (Stack vs Heap)" },
    { file: "garbage-collection.html", name: "Garbage Collection & Memory Leak Cycles" },
    { file: "distributed-tracing.html", name: "Distributed Tracing & Request Propagation" },
    { file: "monolith-to-microservices.html", name: "Monolithic to Microservices Decomposition" },
    { file: "consensus-raft-paxos.html", name: "Consensus Protocols (Raft & Paxos Election)" },
    { file: "cap-theorem.html", name: "CAP Theorem System Trade-offs" },
    { file: "thread-pools-races.html", name: "Multi-Threading Thread Pools & Race Conditions" },
    { file: "actor-model.html", name: "Actor Model Concurrency" },
    { file: "chaos-engineering.html", name: "Chaos Engineering & Fault Injection" },
    { file: "cache-invalidation.html", name: "Cache Invalidation & Cache-Aside Patterns" },
    { file: "cpu-scheduling.html", name: "CPU Scheduling (FIFO, SJF, RR, Priority)" },
    { file: "process-lifecycle.html", name: "Process Lifecycle State Transitions" },
    { file: "context-switching.html", name: "Context Switching Overhead" },
    { file: "thread-allocation.html", name: "Thread Allocation & Context Switching" },
    { file: "deadlock-avoidance.html", name: "Deadlock Avoidance (Banker's Algorithm)" },
    { file: "dining-philosophers.html", name: "Dining Philosophers Resource Allocation" },
    { file: "producer-consumer.html", name: "Producer-Consumer Bounded Buffer" },
    { file: "readers-writers.html", name: "Readers-Writers Concurrency" },
    { file: "semaphores-mutexes.html", name: "Semaphore & Mutex Locking Mechanisms" },
    { file: "page-replacement.html", name: "Virtual Memory Page Replacement (FIFO/LRU/Optimal)" },
    { file: "page-faults-thrashing.html", name: "Page Faults and Thrashing" },
    { file: "memory-allocation.html", name: "Memory Allocation (First/Best/Worst Fit)" },
    { file: "memory-fragmentation.html", name: "Memory Fragmentation & Compaction" },
    { file: "inverted-page-tables.html", name: "Inverted Page Tables & TLB Caches" },
    { file: "file-system-allocation.html", name: "File System Allocation (Contiguous/Linked/Indexed)" },
    { file: "disk-scheduling.html", name: "Disk Scheduling (FIFO, SSTF, SCAN, LOOK, C-SCAN)" },
    { file: "io-buffering.html", name: "I/O Buffering & Interrupt Handling" },
    { file: "microkernel-monolithic.html", name: "Microkernel vs Monolithic Kernel Flows" },
    { file: "dijkstra.html", name: "Dijkstra's Shortest Path Execution" },
    { file: "a-star.html", name: "A* Search Tree Expansion" },
    { file: "dynamic-programming.html", name: "DP Matrix Filling (Knapsack, LCS)" },
    { file: "divide-conquer-sort.html", name: "Divide & Conquer Merge/Quick Sort Recursion" },
    { file: "bst-balancing.html", name: "BST Balancing (AVL & Red-Black Rotations)" },
    { file: "graph-traversals.html", name: "Graph Traversals (BFS & DFS Frontier)" },
    { file: "network-flow.html", name: "Network Flow (Ford-Fulkerson Residual Graphs)" },
    { file: "huffman-coding.html", name: "Huffman Coding Tree Construction" },
    { file: "hash-collisions.html", name: "Hash Collision Resolution (Chaining vs Open)" },
    { file: "public-key-crypto.html", name: "Cryptographic Handshakes (RSA/Diffie-Hellman)" },
    { file: "consistent-hashing-dht.html", name: "Consistent Hashing & DHT Rings" },
    { file: "distributed-deadlock.html", name: "Distributed Deadlock Detection" },
    { file: "vector-clocks.html", name: "Vector Clocks & Lamport Timestamps" },
    { file: "byzantine-generals.html", name: "Byzantine Generals Problem Consensus" },
    { file: "mapreduce.html", name: "MapReduce Partitioning & Shuffle Phases" },
    { file: "gossip-heartbeat.html", name: "Gossip Protocol & Heartbeat Leader Election" },
    { file: "packet-routing-tcp.html", name: "Network Packet Routing & TCP Congestion Control" }
  ],
  "Computer_Science": [
    { file: "agile-scrum-sprints.html", name: "Agile Scrum Sprint Cycles" },
    { file: "kanban-bottlenecks.html", name: "Kanban Board Bottlenecks" },
    { file: "git-branching-merging.html", name: "Git Branching and Merging Workflows" },
    { file: "cicd-pipeline.html", name: "CI/CD Pipeline Build & Deployment Stages" },
    { file: "blue-green-deployment.html", name: "Blue-Green Deployment Routing" },
    { file: "canary-release.html", name: "Canary Release Traffic Shifting" },
    { file: "microservices-discovery.html", name: "Microservices Service Discovery & Choreography" },
    { file: "event-driven-queues.html", name: "Event-Driven Architecture Message Queues" },
    { file: "load-balancing-routing.html", name: "Load Balancing and Traffic Routing" },
    { file: "circuit-breaker.html", name: "Circuit Breaker Pattern State Transitions" },
    { file: "rate-limiting.html", name: "Rate Limiting Token Bucket & Leaky Bucket" },
    { file: "rest-vs-grpc.html", name: "REST vs. gRPC Network Payload Latency" },
    { file: "api-gateway-auth.html", name: "API Gateway Routing & Authentication Flows" },
    { file: "clean-architecture.html", name: "Clean Architecture & Layered Dependencies" },
    { file: "design-patterns.html", name: "Design Patterns (Observer, Strategy, etc.)" },
    { file: "memory-stack-heap.html", name: "Object-Oriented Memory (Stack vs Heap)" },
    { file: "garbage-collection.html", name: "Garbage Collection & Memory Leak Cycles" },
    { file: "distributed-tracing.html", name: "Distributed Tracing & Request Propagation" },
    { file: "monolith-to-microservices.html", name: "Monolithic to Microservices Decomposition" },
    { file: "consensus-raft-paxos.html", name: "Consensus Protocols (Raft & Paxos Election)" },
    { file: "cap-theorem.html", name: "CAP Theorem System Trade-offs" },
    { file: "thread-pools-races.html", name: "Multi-Threading Thread Pools & Race Conditions" },
    { file: "actor-model.html", name: "Actor Model Concurrency" },
    { file: "chaos-engineering.html", name: "Chaos Engineering & Fault Injection" },
    { file: "cache-invalidation.html", name: "Cache Invalidation & Cache-Aside Patterns" },
    { file: "cpu-scheduling.html", name: "CPU Scheduling (FIFO, SJF, RR, Priority)" },
    { file: "process-lifecycle.html", name: "Process Lifecycle State Transitions" },
    { file: "context-switching.html", name: "Context Switching Overhead" },
    { file: "thread-allocation.html", name: "Thread Allocation & Context Switching" },
    { file: "deadlock-avoidance.html", name: "Deadlock Avoidance (Banker's Algorithm)" },
    { file: "dining-philosophers.html", name: "Dining Philosophers Resource Allocation" },
    { file: "producer-consumer.html", name: "Producer-Consumer Bounded Buffer" },
    { file: "readers-writers.html", name: "Readers-Writers Concurrency" },
    { file: "semaphores-mutexes.html", name: "Semaphore & Mutex Locking Mechanisms" },
    { file: "page-replacement.html", name: "Virtual Memory Page Replacement (FIFO/LRU/Optimal)" },
    { file: "page-faults-thrashing.html", name: "Page Faults and Thrashing" },
    { file: "memory-allocation.html", name: "Memory Allocation (First/Best/Worst Fit)" },
    { file: "memory-fragmentation.html", name: "Memory Fragmentation & Compaction" },
    { file: "inverted-page-tables.html", name: "Inverted Page Tables & TLB Caches" },
    { file: "file-system-allocation.html", name: "File System Allocation (Contiguous/Linked/Indexed)" },
    { file: "disk-scheduling.html", name: "Disk Scheduling (FIFO, SSTF, SCAN, LOOK, C-SCAN)" },
    { file: "io-buffering.html", name: "I/O Buffering & Interrupt Handling" },
    { file: "microkernel-monolithic.html", name: "Microkernel vs Monolithic Kernel Flows" },
    { file: "dijkstra.html", name: "Dijkstra's Shortest Path Execution" },
    { file: "a-star.html", name: "A* Search Tree Expansion" },
    { file: "dynamic-programming.html", name: "DP Matrix Filling (Knapsack, LCS)" },
    { file: "divide-conquer-sort.html", name: "Divide & Conquer Merge/Quick Sort Recursion" },
    { file: "bst-balancing.html", name: "BST Balancing (AVL & Red-Black Rotations)" },
    { file: "graph-traversals.html", name: "Graph Traversals (BFS & DFS Frontier)" },
    { file: "network-flow.html", name: "Network Flow (Ford-Fulkerson Residual Graphs)" },
    { file: "huffman-coding.html", name: "Huffman Coding Tree Construction" },
    { file: "hash-collisions.html", name: "Hash Collision Resolution (Chaining vs Open)" },
    { file: "public-key-crypto.html", name: "Cryptographic Handshakes (RSA/Diffie-Hellman)" },
    { file: "consistent-hashing-dht.html", name: "Consistent Hashing & DHT Rings" },
    { file: "distributed-deadlock.html", name: "Distributed Deadlock Detection" },
    { file: "vector-clocks.html", name: "Vector Clocks & Lamport Timestamps" },
    { file: "byzantine-generals.html", name: "Byzantine Generals Problem Consensus" },
    { file: "mapreduce.html", name: "MapReduce Partitioning & Shuffle Phases" },
    { file: "gossip-heartbeat.html", name: "Gossip Protocol & Heartbeat Leader Election" },
    { file: "packet-routing-tcp.html", name: "Network Packet Routing & TCP Congestion Control" }
  ],
  "Mechanical_Engineering": [
    { file: "stress-strain-curve.html", name: "Stress-Strain Curve & Material Behavior" },
    { file: "mohrs-circle.html", name: "Mohr's Circle for Stress Transformation" },
    { file: "beam-bending.html", name: "Beam Bending & Shear/Moment Diagrams" },
    { file: "torsion-shafts.html", name: "Torsion of Circular Shafts" },
    { file: "buckling-columns.html", name: "Euler Buckling & Column Stability" },
    { file: "combined-loading.html", name: "Combined Loading & Principal Stresses" },
    { file: "crystal-structures.html", name: "FCC, BCC, HCP Crystal Structures" },
    { file: "phase-diagrams.html", name: "Phase Diagrams & Lever Rule" },
    { file: "heat-treatment.html", name: "Annealing, Quenching, Tempering" },
    { file: "fatigue-failure.html", name: "Fatigue Failure & S-N Curves" },
    { file: "creep-deformation.html", name: "Creep Deformation & Time-Temperature" },
    { file: "fracture-toughness.html", name: "Fracture Mechanics & Crack Propagation" },
    { file: "carnot-cycle.html", name: "Carnot Cycle & Maximum Efficiency" },
    { file: "rankine-cycle.html", name: "Rankine Cycle (Steam Power)" },
    { file: "brayton-cycle.html", name: "Brayton Cycle (Gas Turbines)" },
    { file: "refrigeration-cycle.html", name: "Vapor Compression Refrigeration" },
    { file: "otto-diesel-cycles.html", name: "Otto & Diesel Cycles" },
    { file: "entropy-enthalpy.html", name: "Entropy, Enthalpy & Property Diagrams" },
    { file: "bernoulli-equation.html", name: "Bernoulli's Equation & Flow Energy" },
    { file: "reynolds-number.html", name: "Reynolds Number & Laminar/Turbulent" },
    { file: "pipe-flow-losses.html", name: "Darcy-Weisbach Pipe Flow Losses" },
    { file: "boundary-layer.html", name: "Boundary Layer Development" },
    { file: "drag-lift.html", name: "Drag & Lift on Immersed Bodies" },
    { file: "pump-turbine-curves.html", name: "Pump & Turbine Performance Curves" },
    { file: "conduction-fourier.html", name: "Fourier's Law & 1D Conduction" },
    { file: "convection-newton.html", name: "Newton's Law of Cooling & Convection" },
    { file: "radiation-stefan.html", name: "Stefan-Boltzmann Radiation" },
    { file: "heat-exchangers.html", name: "Heat Exchanger Effectiveness (LMTD, NTU)" },
    { file: "fin-analysis.html", name: "Extended Surfaces (Fins)" },
    { file: "transient-conduction.html", name: "Transient Conduction & Biot Number" },
    { file: "gear-trains.html", name: "Gear Trains & Gear Ratios" },
    { file: "belt-chain-drives.html", name: "Belt & Chain Drives" },
    { file: "bearings.html", name: "Rolling & Journal Bearings" },
    { file: "shaft-design.html", name: "Shaft Design & Combined Loading" },
    { file: "fasteners.html", name: "Bolted & Welded Joints" },
    { file: "springs.html", name: "Spring Design & Hooke's Law" },
    { file: "projectile-motion.html", name: "Projectile Motion with Drag" },
    { file: "rigid-body-dynamics.html", name: "Rigid Body Rotation & Moment of Inertia" },
    { file: "single-dof-vibration.html", name: "Single-DOF Vibration (Free & Forced)" },
    { file: "damping.html", name: "Damping Types" },
    { file: "resonance.html", name: "Resonance & Natural Frequencies" },
    { file: "multi-dof-vibration.html", name: "Multi-DOF Systems & Mode Shapes" },
    { file: "casting-processes.html", name: "Casting & Solidification" },
    { file: "machining-turning.html", name: "Turning & Cutting Forces" },
    { file: "welding-joints.html", name: "Welding Processes & Joints" },
    { file: "sheet-metal.html", name: "Sheet Metal Forming" },
    { file: "additive-manufacturing.html", name: "Additive Manufacturing (3D Printing)" },
    { file: "injection-molding.html", name: "Injection Molding & Flow" },
    { file: "pid-control.html", name: "PID Controller Tuning" },
    { file: "dc-motors.html", name: "DC Motor Characteristics" },
    { file: "stepper-servo.html", name: "Stepper vs Servo Motors" },
    { file: "sensor-actuator.html", name: "Sensors & Actuators" },
    { file: "robot-kinematics.html", name: "Robot Forward/Inverse Kinematics" },
    { file: "hydraulic-pneumatic.html", name: "Hydraulic & Pneumatic Systems" },
    { file: "fea-basics.html", name: "Finite Element Analysis Basics" },
    { file: "cfd-intro.html", name: "Computational Fluid Dynamics Intro" },
    { file: "turbomachinery.html", name: "Turbomachinery (Compressors & Turbines)" },
    { file: "hvac-systems.html", name: "HVAC & Psychrometrics" },
    { file: "renewable-energy.html", name: "Renewable Energy Systems" },
    { file: "sustainability-lifecycle.html", name: "Sustainability & Life Cycle Analysis" },
    { file: "case_study_simulation.html", name: "Real-World Engineering Failures" },
    { file: "fundamentals.html", name: "8 Core Engineering Topics" },
    { file: "advanced_architecture.html", name: "System Architecture Patterns" }
  ],
  "Cybersecurity_and_Cyber_Defense": [
    { file: "cia-triad.html", name: "CIA Triad & Security Principles" },
    { file: "threat-modeling.html", name: "Threat Modeling (STRIDE, DREAD)" },
    { file: "attack-surface.html", name: "Attack Surface & Reconnaissance" },
    { file: "defense-in-depth.html", name: "Defense in Depth & Layered Security" },
    { file: "zero-trust.html", name: "Zero Trust Architecture" },
    { file: "risk-assessment.html", name: "Risk Assessment & CVSS Scoring" },
    { file: "symmetric-encryption.html", name: "Symmetric Encryption (AES, DES)" },
    { file: "asymmetric-encryption.html", name: "Asymmetric Encryption (RSA, ECC)" },
    { file: "hashing-integrity.html", name: "Hashing & Integrity (SHA, HMAC)" },
    { file: "tls-handshake.html", name: "TLS/SSL Handshake" },
    { file: "pki-certificates.html", name: "PKI & X.509 Certificates" },
    { file: "digital-signatures.html", name: "Digital Signatures & Non-repudiation" },
    { file: "tcp-ip-attacks.html", name: "TCP/IP Stack Attacks" },
    { file: "dns-attacks.html", name: "DNS Spoofing & Cache Poisoning" },
    { file: "arp-spoofing.html", name: "ARP Spoofing & MITM" },
    { file: "firewall-rules.html", name: "Firewalls & Packet Filtering" },
    { file: "ids-ips.html", name: "IDS/IPS & Anomaly Detection" },
    { file: "vpn-tunneling.html", name: "VPN & Secure Tunneling" },
    { file: "sql-injection.html", name: "SQL Injection" },
    { file: "xss-attacks.html", name: "Cross-Site Scripting" },
    { file: "csrf-attacks.html", name: "Cross-Site Request Forgery" },
    { file: "ssrf-attacks.html", name: "Server-Side Request Forgery" },
    { file: "auth-sessions.html", name: "Authentication & Session Management" },
    { file: "owasp-top10.html", name: "OWASP Top 10 Walkthrough" },
    { file: "buffer-overflow.html", name: "Buffer Overflow & Memory Corruption" },
    { file: "privilege-escalation.html", name: "Privilege Escalation" },
    { file: "lateral-movement.html", name: "Lateral Movement & Pivoting" },
    { file: "persistence.html", name: "Persistence Mechanisms" },
    { file: "reverse-shells.html", name: "Reverse Shells & Command & Control" },
    { file: "password-attacks.html", name: "Password Attacks" },
    { file: "malware-types.html", name: "Malware Taxonomy" },
    { file: "ransomware.html", name: "Ransomware Mechanics & Kill Chain" },
    { file: "rootkits.html", name: "Rootkits & Kernel-level Malware" },
    { file: "fileless-malware.html", name: "Fileless & Living-off-the-Land" },
    { file: "sandboxing.html", name: "Sandboxing & Dynamic Analysis" },
    { file: "reverse-engineering.html", name: "Reverse Engineering Basics" },
    { file: "port-scanning.html", name: "Port Scanning" },
    { file: "service-enumeration.html", name: "Service & Version Enumeration" },
    { file: "osint-techniques.html", name: "OSINT & Open-Source Intelligence" },
    { file: "social-engineering.html", name: "Social Engineering" },
    { file: "wireless-attacks.html", name: "Wi-Fi Attacks" },
    { file: "physical-security.html", name: "Physical Security & Lock Bypass" },
    { file: "soc-operations.html", name: "SOC Operations & SIEM" },
    { file: "incident-response.html", name: "Incident Response Lifecycle" },
    { file: "threat-hunting.html", name: "Threat Hunting & Hypothesis" },
    { file: "forensics-basics.html", name: "Digital Forensics" },
    { file: "log-analysis.html", name: "Log Analysis & Correlation" },
    { file: "deception-tech.html", name: "Honeypots & Deception" },
    { file: "cloud-iam.html", name: "Cloud IAM & Least Privilege" },
    { file: "container-security.html", name: "Docker & Kubernetes Security" },
    { file: "serverless-security.html", name: "Serverless & Lambda Security" },
    { file: "api-security.html", name: "API Security (REST, GraphQL, gRPC)" },
    { file: "supply-chain-attacks.html", name: "Supply Chain & Dependency Attacks" },
    { file: "infrastructure-as-code.html", name: "IaC Security & Policy as Code" },
    { file: "quantum-cryptography.html", name: "Quantum Crypto & Post-Quantum" },
    { file: "blockchain-security.html", name: "Blockchain & Smart Contract Security" },
    { file: "ics-scada-security.html", name: "ICS/SCADA & OT Security" },
    { file: "iot-security.html", name: "IoT & Embedded Device Security" },
    { file: "ai-adversarial.html", name: "AI/ML Adversarial Attacks" },
    { file: "security-ethics.html", name: "Ethical Hacking, Law & Responsible Disclosure" }
  ]
};

// --- GLOBAL PAYMENT INTERCEPTOR ---
const originalAuthedFetch = window.authedFetch || fetch;
window.authedFetch = async function(...args) {
  try {
    const response = await originalAuthedFetch(...args);
    if (response && !response.ok && response.status === 402) {
        let errorData = null;
        let detailMsg = "Payment required";
        let isDepleted = false;
        try {
          errorData = await response.json();
          detailMsg = extractErrorMessage(errorData);
          isDepleted = detailMsg.toLowerCase().includes("limit reached") || detailMsg.toLowerCase().includes("depleted");
        } catch(e) {}

        const detailObj = errorData?.detail;
        if (detailObj && typeof detailObj === "object" && detailObj.code === "SIM_PAY_PER_USE_REQUIRED") {
          const kind = String(detailObj.sim_kind || "STATIC").toUpperCase();
          const price = Number(detailObj.price_kes || (kind === "AI" ? 50 : 20));
          const code = kind === "AI" ? "SIM_AI_50" : "SIM_STATIC_20";
          const label = kind === "AI" ? "AI Simulation Unlock (KES 50)" : "Static Simulation Unlock (KES 20)";
          window.openPaymentModal(code, `${price} KES`, price, label, {
            sim_kind: kind,
            resource_key: detailObj.resource_key || ""
          });
          throw new Error(detailMsg);
        }

        showEntitlementModal({
          featureName: "Requested Feature",
          recommendedTier: "WEEKLY_SCHOLAR",
          priceText: "800 KES/mo",
          isQuotaDepleted: isDepleted,
          detailMessage: detailMsg
        });
        throw new Error(detailMsg);
    }
    if (response && !response.ok && response.status === 429) {
      let detailMsg = "Limit Reached";
      try {
        const errorData = await response.json();
        detailMsg = extractErrorMessage(errorData);
      } catch(e) {}
      showEntitlementModal({
        featureName: "Requested Feature",
        recommendedTier: "WEEKLY_SCHOLAR",
        priceText: "800 KES/mo",
        isQuotaDepleted: true,
        detailMessage: detailMsg
      });
      throw new Error(detailMsg);
    }
    return response;
  } catch (error) {
    if (error.status === 402 || error.status === 429 || (error.message && (error.message.includes("limit reached") || error.message.includes("requires")))) {
      const isDepleted = error.status === 429 || error.message.includes("limit reached") || error.message.includes("depleted");
      showEntitlementModal({
        featureName: "Requested Feature",
        recommendedTier: "WEEKLY_SCHOLAR",
        priceText: "800 KES/mo",
        isQuotaDepleted: isDepleted,
        detailMessage: error.message
      });
    }
    throw error;
  }
};

// --- EXTENSION INSTALL MODAL FALLBACK ---
function showExtensionInstallModal() {
  const existingModal = document.getElementById('extensionModal');
  if (existingModal) existingModal.remove();

  const modalHtml = `
    <div id="extensionModal" class="entitlement-modal-overlay" style="position:fixed;top:0;left:0;width:100vw;height:100vh;background:rgba(3,7,18,0.85);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;z-index:99999;">
      <div class="entitlement-modal-card" style="background:var(--bg-card, #0f172a);border:1px solid #3b82f6;border-radius:16px;padding:28px;max-width:540px;width:90%;color:#fff;text-align:left;">
        <h3 style="margin-top:0;color:#38bdf8;font-size:1.3rem;">🧩 Install NoteCast Chrome Extension</h3>
        <p style="color:#cbd5e1;font-size:0.88rem;line-height:1.5;">Get NoteCast directly from the Chrome Web Store or download the ZIP manually:</p>
        <div style="margin-bottom:20px;text-align:center;">
          <a href="${CHROME_STORE_URL}" target="_blank" class="btn-action" style="display:inline-block;padding:10px 20px;background:linear-gradient(135deg, #059669 0%, #047857 100%);text-decoration:none;">🛍️ Open Chrome Web Store Page</a>
        </div>
        <p style="color:#94a3b8;font-size:0.82rem;line-height:1.6;margin-bottom:12px;">Manual Developer Mode Installation:</p>
        <ol style="color:#94a3b8;font-size:0.85rem;line-height:1.8;padding-left:20px;margin-bottom:24px;">
          <li>Download the extension package: <a href="/assets/notecast-extension.zip" download style="color:#38bdf8;font-weight:bold;">notecast-extension.zip</a></li>
          <li>Extract the ZIP folder on your computer.</li>
          <li>Open Google Chrome and navigate to <code style="background:#1e293b;padding:2px 6px;border-radius:4px;color:#f8fafc;">chrome://extensions/</code></li>
          <li>Enable <strong>Developer mode</strong> at the top right corner.</li>
          <li>Click <strong>Load unpacked</strong> and select the extracted folder.</li>
        </ol>
        <div style="display:flex;justify-content:flex-end;">
          <button onclick="document.getElementById('extensionModal').remove()" style="padding:8px 18px;background:#3b82f6;border:none;border-radius:8px;color:#fff;cursor:pointer;font-weight:600;">Got It</button>
        </div>
      </div>
    </div>
  `;
  document.body.insertAdjacentHTML('beforeend', modalHtml);
}

// --- PAYMENTS MODAL MATCHING STK PUSH & STATUS POLLING ---
window.openPaymentModal = function(itemCode, priceText, explicitAmount = null, explicitName = null, extraMeta = null) {
    const planInfo = PLANS_CATALOG[itemCode] || {
      amount: explicitAmount || 800,
      name: explicitName || itemCode
    };
    const displayAmount = explicitAmount ?? planInfo.amount;
    const displayName = explicitName ?? planInfo.name;

    const existing = document.getElementById('paymentModal');
    if (existing) existing.remove();

    const modalHtml = `
      <div id="paymentModal" class="modal-backdrop" style="position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.7);display:flex;align-items:center;justify-content:center;z-index:9999;">
        <div style="background:var(--bg-card, #1e293b);padding:2rem;border-radius:12px;max-width:420px;width:100%;color:#fff;box-shadow:0 20px 25px -5px rgba(0,0,0,0.5);">
          <div id="paymentFormContainer">
            <h3 style="margin-top:0;font-size:1.25rem;">Secure M-Pesa Checkout</h3>
            <p style="color:#94a3b8;font-size:0.9rem;margin-bottom:1rem;">Item: <strong>${escHtml(displayName)}</strong><br>Amount: <strong style="color:#38bdf8;">${displayAmount} KES</strong></p>

            <label style="display:block;margin:1rem 0 0.5rem;font-size:0.85rem;">Safaricom Phone Number:</label>
            <input type="text" id="mpesaPhone" value="0703250550" placeholder="0712345678 or 254712345678" style="width:100%;padding:0.75rem;border-radius:6px;border:1px solid #475569;background:#0f172a;color:#fff;margin-bottom:0.75rem;box-sizing:border-box;"/>
            <div id="paymentError" style="background:rgba(239, 68, 68, 0.1);border:1px solid #ef4444;color:#fca5a5;padding:10px;border-radius:6px;font-size:0.82rem;margin-bottom:1rem;display:none;"></div>
            <div id="paymentStatusText" style="background:rgba(59, 130, 246, 0.1);border:1px solid #3b82f6;color:#93c5fd;padding:10px;border-radius:6px;font-size:0.82rem;margin-bottom:1rem;display:none;"></div>

            <div style="display:flex;gap:1rem;justify-content:flex-end;">
              <button onclick="document.getElementById('paymentModal').remove()" style="padding:0.5rem 1rem;background:#64748b;border:none;border-radius:6px;color:#fff;cursor:pointer;">Cancel</button>
              <button id="confirmPayBtn" style="padding:0.5rem 1.25rem;background:#3b82f6;border:none;border-radius:6px;color:#fff;cursor:pointer;font-weight:600;">Pay Now</button>
            </div>
          </div>

          <div id="pollingUI" style="text-align:center;padding:1rem 0;display:none;">
            <div style="font-size: 2.5rem; margin-bottom: 10px;">📱</div>
            <h4 style="margin:0 0 8px 0;color:#f8fafc;">Check your phone</h4>
            <p id="pollingStatusMsg" style="color:#94a3b8;font-size:0.88rem;line-height:1.5;margin-bottom:1.5rem;">
              An M-Pesa prompt has been sent to your phone. Enter your PIN to complete the transaction.
            </p>
            <div id="pollingSpinner" style="display:flex;align-items:center;justify-content:center;gap:8px;color:#38bdf8;font-size:0.85rem;font-weight:600;margin-bottom:1.5rem;">
              <span class="spinner" style="width:16px;height:16px;border:2px solid #38bdf8;border-top-color:transparent;border-radius:50%;animation:spin 0.8s linear infinite;"></span> Waiting for confirmation...
            </div>
            <div id="actionButtons" style="display:none;gap:10px;justify-content:center;">
              <button onclick="window.afterPayment()" style="padding:0.5rem 1rem;background:#3b82f6;border:none;border-radius:6px;color:#fff;cursor:pointer;font-weight:600;">Done / Return</button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHtml);

    document.getElementById("confirmPayBtn").addEventListener("click", async () => {
      const phoneInput = document.getElementById("mpesaPhone").value.trim();
      const phone = cleanPhoneNumber(phoneInput);
      const errorEl = document.getElementById("paymentError");
      const payBtn = document.getElementById("confirmPayBtn");

      if (phone.length !== 12 || !phone.startsWith("254")) {
        if (errorEl) {
          errorEl.textContent = "Please enter a valid Safaricom phone number (e.g. 0703250550).";
          errorEl.style.display = "block";
        }
        return;
      }

      if (errorEl) errorEl.style.display = "none";
      payBtn.disabled = true;
      payBtn.textContent = "Processing...";

      try {
        const isSim = itemCode === "SIM_STATIC_20" || itemCode === "SIM_AI_50";
        const isBook = !PLANS_CATALOG[itemCode] && !!explicitName && !isSim;
        window._lastPayWasBook = isBook;
        window._lastPayWasSim = isSim;

        let payload;
        if (isBook) {
          payload = { phone_number: phone, plan_name: "BOOK", purchase_type: "BOOK", book_id: itemCode };
        } else if (isSim) {
          payload = {
            phone_number: phone,
            plan_name: itemCode,
            purchase_type: "SIM",
            sim_kind: extraMeta?.sim_kind || (itemCode === "SIM_AI_50" ? "AI" : "STATIC"),
            resource_key: extraMeta?.resource_key || ""
          };
        } else {
          payload = { phone_number: phone, plan_name: itemCode };
        }

        const res = await authedFetch("/payments/stk-push", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });

        let data = res;
        if (res.json) data = await res.json();

        if (res.ok === false) {
          throw new Error(data.detail || data.message || "Payment initiation failed.");
        }

        document.getElementById("paymentFormContainer").style.display = "none";
        document.getElementById("pollingUI").style.display = "block";

        startModalPolling(data.transaction_id);

      } catch (err) {
        if (errorEl) {
          errorEl.textContent = err.message || "Payment initiation failed. Please check your number.";
          errorEl.style.display = "block";
        }
        payBtn.disabled = false;
        payBtn.textContent = "Pay Now";
      }
    });
};

function startModalPolling(currentTxId) {
  let attempts = 0;

  const pollInterval = setInterval(async () => {
    attempts++;
    if (attempts > 60) {
      clearInterval(pollInterval);
      showModalCompletion("FAILED", "Payment confirmation timed out. Contact support if charged.");
      return;
    }

    try {
      const res = await authedFetch(`/payments/status/${currentTxId}`);
      let data = res;
      if (res.json) data = await res.json();

      if (data.status === "COMPLETED") {
        clearInterval(pollInterval);
        showModalCompletion("SUCCESS", "Payment Successful! Your account features have been updated.");
      }
      else if (data.status === "FAILED") {
        clearInterval(pollInterval);
        showModalCompletion("FAILED", "Payment was cancelled or rejected on M-Pesa.");
      }
    } catch (e) {
      console.error("Polling error:", e);
    }
  }, 5000);
}

function showModalCompletion(status, message) {
  const spinnerEl = document.getElementById("pollingSpinner");
  const msgEl = document.getElementById("pollingStatusMsg");
  const actionBtns = document.getElementById("actionButtons");

  if (spinnerEl) spinnerEl.style.display = "none";
  if (msgEl) {
    const color = status === "SUCCESS" ? "#10b981" : "#ef4444";
    msgEl.innerHTML = `<strong style="color: ${color}; font-size:1.1rem; display:block; margin-bottom:6px;">${status === "SUCCESS" ? "Payment Successful 🎉" : "Transaction Failed ❌"}</strong>${message}`;
  }
  if (actionBtns) {
    actionBtns.style.display = "flex";
  }

  if (status === "SUCCESS") {
    setTimeout(async () => {
      try {
        const authUser = await requireAuth();
        user = authUser;
        if (document.getElementById("userPlanBadge")) document.getElementById("userPlanBadge").textContent = `Plan: ${normalizePlan(user.plan)}`;
      } catch (e) {}
    }, 1000);
  }
}

// --- TAB & FEATURE ELIGIBILITY INTERCEPTOR ---
// Free-tier users can now open & browse the Simulators tab.
// Payment (KES 20 static / KES 50 AI) is enforced on launch/generation.
function verifyTabEligibility(tabName) {
  return true;
}

// --- REFERRALS LOGIC ---
async function loadReferralPanel() {
  try {
    const res = await authedFetch("/referrals/me");
    let data = res;
    if (res.json) data = await res.json();

    document.getElementById("referralOptInState").style.display = "none";
    document.getElementById("referralDashboardState").style.display = "block";

    document.getElementById("refCodeDisplay").textContent = data.referral_code;
    document.getElementById("refPendingAmount").textContent = `KES ${data.pending_balance.toFixed(2)}`;
    document.getElementById("refTotalAmount").textContent = `KES ${data.total_earned.toFixed(2)}`;

    const copyCodeBtn = document.getElementById("copyRefBtn");
    copyCodeBtn.textContent = "Copy Code";
    copyCodeBtn.onclick = () => {
      navigator.clipboard.writeText(data.referral_code);
      copyCodeBtn.textContent = "Code Copied!";
      setTimeout(() => copyCodeBtn.textContent = "Copy Code", 2000);
    };

    if (!document.getElementById("copyLinkBtn")) {
      const copyLinkBtn = document.createElement("button");
      copyLinkBtn.id = "copyLinkBtn";
      copyLinkBtn.className = copyCodeBtn.className || "btn-action";
      copyLinkBtn.style.cssText = copyCodeBtn.style.cssText;
      copyLinkBtn.style.marginLeft = "10px";
      copyLinkBtn.style.background = "#10b981";
      copyLinkBtn.textContent = "Copy Link";
      copyCodeBtn.parentNode.insertBefore(copyLinkBtn, copyCodeBtn.nextSibling);

      copyLinkBtn.onclick = () => {
        const referralLink = `${window.location.origin}/signup?ref=${data.referral_code}`;
        navigator.clipboard.writeText(referralLink);
        copyLinkBtn.textContent = "Link Copied!";
        setTimeout(() => copyLinkBtn.textContent = "Link Copied!", 2000);
      };
    }

  } catch (err) {
    document.getElementById("referralOptInState").style.display = "block";
    document.getElementById("referralDashboardState").style.display = "none";
  }
}

document.getElementById("referralOptInForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const mpesaNumber = document.getElementById("referralMpesa").value.trim();
  const acceptedTerms = document.getElementById("referralTerms").checked;
  const btn = e.target.querySelector("button[type='submit']");

  btn.disabled = true;
  btn.textContent = "Activating...";

  try {
    await authedFetch("/referrals/opt-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mpesa_number: cleanPhoneNumber(mpesaNumber), accepted_terms: acceptedTerms })
    });
    alert("Partner Code Activated!");
    loadReferralPanel();
  } catch (err) {
    alert(extractErrorMessage(err) || "Failed to activate referral account.");
  } finally {
    btn.disabled = false;
    btn.textContent = "Activate My Partner Code";
  }
});

// --- INIT ENGINE ---
async function init() {
  user = await requireAuth();

  initStoreFilters();

  // Warm the Store SWR cache immediately on login
  bookStoreEngine.loadCatalog(user?.id || user?.email, () => {}).catch(() => {});

  const normalizedPlan = normalizePlan(user.plan || 'FREE');
  if (document.getElementById("userName")) document.getElementById("userName").textContent = user.display_name || user.email;
  if (document.getElementById("userPlanBadge")) document.getElementById("userPlanBadge").textContent = `Plan: ${normalizedPlan}`;

  const tierDisplay = document.getElementById("currentTierDisplay");
  if (tierDisplay) {
    tierDisplay.textContent = normalizedPlan;
  }

  const extBtn = document.getElementById("installExtensionSidebarBtn");
  const extStatusText = document.getElementById("extStatusText");

  const isInstalled = await checkExtensionInstalled();
  if (isInstalled) {
    if (extBtn) extBtn.classList.add("active-installed");
    if (extStatusText) extStatusText.textContent = "✅ Extension Active & Synced";
    if (extBtn) {
      extBtn.href = "#";
      extBtn.target = "_self";
      extBtn.onclick = (e) => e.preventDefault();
    }
  } else {
    if (extBtn) {
      extBtn.onclick = () => {
        showExtensionInstallModal();
      };
    }
  }

  document.querySelectorAll(".nav-item").forEach(item => {
    item.addEventListener("click", () => {
      const tabName = item.getAttribute("data-tab");

      if (!verifyTabEligibility(tabName)) return;

      document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));
      document.querySelectorAll(".tab-pane").forEach(p => p.classList.remove("active"));

      item.classList.add("active");
      document.getElementById(`pane-${tabName}`)?.classList.add("active");

      if (tabName === "notes") loadVideos();
      if (tabName === "referrals") loadReferralPanel();
      if (tabName === "library") loadCustomerLibraryAndPurchases();
      if (tabName === "bookstore") loadBookStoreCatalog();
    });
  });

  const facultySelect = document.getElementById("facultySelect");
  const courseDropdown = document.getElementById("courseDropdown");
  const moduleDropdown = document.getElementById("moduleDropdown");
  const launchBtn = document.getElementById("launchStaticSimBtn");

  if (facultySelect) {
    facultySelect.addEventListener("change", (e) => {
      const faculty = e.target.value;
      courseDropdown.innerHTML = '<option value="">-- Select Course --</option>';
      moduleDropdown.innerHTML = '<option value="">-- Select Course First --</option>';
      courseDropdown.disabled = !faculty;
      moduleDropdown.disabled = true;
      launchBtn.disabled = true;

      if (faculty && FACULTY_DATA[faculty]) {
        FACULTY_DATA[faculty].forEach(course => {
          const opt = document.createElement("option");
          opt.value = course;

          if (COURSE_MODULES[course] && COURSE_MODULES[course].length > 0) {
              opt.textContent = course.replace(/_/g, " ");
          } else {
              opt.textContent = course.replace(/_/g, " ") + " (Coming Soon)";
              opt.disabled = true;
          }

          courseDropdown.appendChild(opt);
        });
      }
    });

    courseDropdown.addEventListener("change", (e) => {
      const course = e.target.value;
      moduleDropdown.innerHTML = '<option value="">-- Select Module --</option>';
      moduleDropdown.disabled = !course;
      launchBtn.disabled = true;

      if (course && COURSE_MODULES[course]) {
        COURSE_MODULES[course].forEach(mod => {
          const opt = document.createElement("option");
          opt.value = mod.file;
          opt.textContent = mod.name;
          moduleDropdown.appendChild(opt);
        });
      }
    });

    moduleDropdown.addEventListener("change", (e) => {
      launchBtn.disabled = !e.target.value;
    });

    launchBtn.addEventListener("click", async () => {
      const faculty = facultySelect.value;
      const course = courseDropdown.value;
      const moduleFile = moduleDropdown.value;

      if (!faculty || !course || !moduleFile) return alert("Please make a complete selection.");

      const resourceKey = `static:${faculty}/${course}/${moduleFile}`.toLowerCase();
      let allowed = canAccessSimulators(user?.plan);

      if (!allowed) {
        try {
          const accessRes = await authedFetch(
            `/diagrams/sim-access/?sim_kind=STATIC&resource_key=${encodeURIComponent(resourceKey)}`
          );
          const accessData = accessRes.json ? await accessRes.json() : accessRes;
          allowed = Boolean(accessData?.allowed);
        } catch (err) {
          allowed = false;
        }
      }

      if (!allowed) {
        window.openPaymentModal(
          "SIM_STATIC_20",
          "20 KES",
          20,
          `${course.replace(/_/g, " ")} — ${moduleFile.replace(".html", "")}`,
          { sim_kind: "STATIC", resource_key: resourceKey }
        );
        return;
      }

      const simPath = `/simulations/${faculty}/${course}/${moduleFile}`;
      const simWindow = window.open("about:blank", "_blank");
      if (simWindow) {
        simWindow.document.write("<html><head><title>Loading NoteCast Simulation...</title></head><body style='background:#070a14;color:#f8fafc;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;'><h2>⚡ Loading Interactive Module...</h2></body></html>");
      }

      authedFetch(`/videos/verify-entitlement?action=LAUNCH_STATIC_SIM`).then(() => {
        if (simWindow) simWindow.location.href = simPath;
      }).catch(() => {
        if (simWindow) simWindow.close();
      });
    });
  }

  const generateSimBtn = document.getElementById("generateSimBtn");
  if (generateSimBtn) {
    generateSimBtn.addEventListener("click", async () => {
      const topic = document.getElementById("simTopicInput").value.trim();
      if (!topic) return alert("Please enter a topic or unit name!");

      const resourceKey = `ai:${topic.toLowerCase().slice(0, 120)}`;
      let allowed = canAccessSimulators(user?.plan);

      if (!allowed) {
        try {
          const accessRes = await authedFetch(
            `/diagrams/sim-access/?sim_kind=AI&resource_key=${encodeURIComponent(resourceKey)}`
          );
          const accessData = accessRes.json ? await accessRes.json() : accessRes;
          allowed = Boolean(accessData?.allowed);
        } catch (err) {
          allowed = false;
        }
      }

      if (!allowed) {
        window.openPaymentModal(
          "SIM_AI_50",
          "50 KES",
          50,
          `AI Simulation: ${topic}`,
          { sim_kind: "AI", resource_key: resourceKey }
        );
        return;
      }

      generateSimBtn.disabled = true;
      generateSimBtn.textContent = "Synthesizing 3D Diagram...";

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 120000);

      try {
        const res = await authedFetch("/diagrams/generate-sim/", {
          method: "POST",
          body: JSON.stringify({ topic, style: "3D_DETAILED_ISOMETRIC" }),
          signal: controller.signal
        });

        let schema = res;
        if (res.json) schema = await res.json();

        clearTimeout(timeoutId);

        if (!schema || !schema.nodes) {
          schema = {
            topic: topic,
            type: "ISOMETRIC_3D_BREAKDOWN",
            nodes: [
              { id: "step1", name: `Phase 1: Input & Setup for ${topic}`, desc: "Establishes base state and operational parameters." },
              { id: "step2", name: "Phase 2: Core Dynamics & Flow Processing", desc: "Monitors real-time variable transformations and friction." },
              { id: "step3", name: "Phase 3: System Output & Equilibrium", desc: "Verifies conservation laws and steady-state results." }
            ]
          };
        }

        sessionStorage.setItem("active_sim_schema", JSON.stringify(schema));
        window.location.href = `/simulator?topic=${encodeURIComponent(topic)}`;
      } catch (err) {
        clearTimeout(timeoutId);
        console.error("Simulation Generation Error:", err);
      } finally {
        generateSimBtn.disabled = false;
        generateSimBtn.textContent = "Generate Live";
      }
    });
  }

  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      await bookStoreEngine.invalidate();
      await logout();
      window.location.href = "/login";
    });
  }

  loadVideos();
}

async function loadVideos() {
  try {
    const res = await authedFetch("/videos/");
    let videos = res;
    if (res.json) videos = await res.json();

    const list = document.getElementById("videoList");
    if (!list) return;

    if (!videos || !videos.length) {
      const emptyState = document.getElementById("emptyState");
      if (emptyState) emptyState.style.display = "block";
      return;
    }
    const emptyState = document.getElementById("emptyState");
    if (emptyState) emptyState.style.display = "none";

    list.innerHTML = videos.map(v => `
      <li>
        <a class="video-row" style="color: var(--text-main);" href="/video?id=${v.id}">
          <div>
            <div class="video-row-title">${v.title || 'Untitled Session'}</div>
            <div class="video-row-meta" style="color: var(--text-muted);">${new Date(v.created_at).toLocaleDateString()}</div>
          </div>
          <span class="status-chip ${v.status}">${v.status}</span>
        </a>
      </li>`).join("");
  } catch (err) {}
}

init();