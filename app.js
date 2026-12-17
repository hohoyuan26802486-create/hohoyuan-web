const GAS_API_URL = 'https://script.google.com/macros/s/AKfycbxGDFSi4XNxhJ4sNrEy31kPAnJhhLsUMqtriEKltzwivYQK5SWp4zyCSoZKaq_oB6Wr/exec';
const PANDA_CHAT_API_URL = 'https://script.google.com/macros/s/AKfycbxZlQsI6s-e5imclF2qkA0BgzLvzj2O0xJeAPH9crYPkka-9z4BRNvLl2PnfHCZpMk_/exec';

const CATEGORY_TREE = [
  { name: '中西點料理專區', subs: ['調味醬料', '辛香料', '油品', '乾貨南北貨'] },
  { name: '吧檯調飲專區', subs: ['茶葉咖啡', '糖漿果露', '乳品奶精'] },
  { name: '烘焙原料區', subs: ['麵粉預拌粉', '奶油起司', '堅果果乾'] },
  { name: '低溫食品', subs: ['冷凍海鮮肉品', '年節辦桌食材', '冷藏調理'] },
  { name: '耗材類及清潔用品', subs: ['廚房清潔用品', '餐飲包材耗材', '衛生紙與一次性用品'] }
];
const SPECIAL_FILTERS = [{ key: 'ALL', label: '所有商品' }, { key: 'PROMO', label: '限定優惠' }, { key: 'NEW', label: '新品上架' }, { key: 'CLEARANCE', label: '惜福商品' }];
const DEFAULT_PRODUCTS = [{ code: 'HHY-638999', name: '工研白醋', spec: '5L/罐', unit: '罐', mainCategory: '中西點料理專區', subCategory: '調味醬料', pricing6: 178, price: 223, isNew: true, published: true }];
const DEFAULT_BANNERS = [
  { id: 'hero_1', type: 'hero', subtitle: '「料理升級，只差這一味。」', title: 'TWIST OF TASTE', badge: '北北基桃新竹專業車隊直送', ctaText: '查看更多|禾禾園專營餐飲原物料與物流配送，大量或商用客戶請洽詢價格。', imageUrl: '', sortOrder: 1, active: true },
  { id: 'dm_1', type: 'dm', badge: '年節備貨', title: '尾牙宴・年節年菜頂級食材', subtitle: '烏魚子、鮑魚、厚魚皮強勢供應', imageUrl: '', sortOrder: 1, active: true },
  { id: 'dm_2', type: 'dm', badge: '商用熱銷', title: '餐飲常備醬料與乾貨', subtitle: '北北基桃新竹滿 $3,000 免運', imageUrl: '', sortOrder: 2, active: true },
  { id: 'dm_3', type: 'dm', badge: '大量優惠', title: '飯店／餐廳專案報價', subtitle: '歡迎透過 LINE 客服洽詢', imageUrl: '', sortOrder: 3, active: true }
];
const DEFAULT_SETTINGS = {
  pageSize: 12, imgProductWidth: 600, imgProductHeight: 600, imgHeroWidth: 1280, imgHeroHeight: 720, imgDmWidth: 960, imgDmHeight: 540, imgFitMode: 'contain', imgQuality: 0.82,
  companyName: '禾禾園國際貿易有限公司', companyAddress: '新北市樹林區柑園街一段196-13號', companyPhone: '02-2680-2486', companyFax: '02-2680-2488',
  companyLine: '@890wgfir', businessHours: '週一至週六 08:00–18:00', deliveryArea: '北北基桃新竹專業車隊直送', freeShippingThreshold: 3000, shippingFee: 250,
  shippingRuleNote: '單筆滿 $3,000 免運；未滿 $3,000 收取運費 $250'
};

// 共用工具與狀態
const $ = id => document.getElementById(id);
const toggleEl = (id, show) => $(id)?.classList.toggle('hidden', show === undefined ? undefined : !show);
const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const toBool = (v, d = false) => v === undefined || v === '' || v === null ? d : typeof v === 'boolean' ? v : String(v).toLowerCase() === 'true';
const calcPrice = p6 => (Number(p6) || 0) > 0 ? Math.ceil(Number(p6) * 1.25) : 0;
const showToast = msg => { const el = $('toast-banner'); if (!el) return; el.textContent = msg; el.classList.remove('hidden'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('hidden'), 3200); };
const loadJSON = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null || v === undefined ? def : v; } catch { return def; } };
const saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

const cachedProducts = loadJSON('hhy_cache_products', null);
const cachedBanners = loadJSON('hhy_cache_banners', null);
const cachedSettings = loadJSON('hhy_cache_settings', null);

let isCloudConnected = false, isSheetProductsEmpty = false, isSheetBannersEmpty = false;
let productsDB = Array.isArray(cachedProducts) && cachedProducts.length
  ? cachedProducts.map(normalizeProduct).filter(Boolean)
  : DEFAULT_PRODUCTS.map(normalizeProduct).filter(Boolean);
let bannersDB = Array.isArray(cachedBanners) && cachedBanners.length
  ? cachedBanners
  : JSON.parse(JSON.stringify(DEFAULT_BANNERS));
let settingsDB = { ...DEFAULT_SETTINGS, ...(cachedSettings && typeof cachedSettings === 'object' ? cachedSettings : {}) };
let ordersDB = [], membersDB = [], adminsDB = [];
let myInquiryHistory = loadJSON('hhy_my_inquiries', []);
let currentMember = loadJSON('hhy_current_member', null);
let lineSessionUpsold = false, activeMainCat = 'ALL', activeSubCat = 'ALL', expandedCats = new Set(['中西點料理專區']);
let searchKeyword = '', sortMode = 'default', currentPage = 1, heroIndex = 0, heroTimer = null;
let isSyncingCloud = false, lastCloudSyncAt = 0, lastOrderCopyText = '';
const cartMap = new Map();

function normalizeProduct(raw) {
  const code = String(raw.code || '').trim(), name = String(raw.name || '').trim();
  if (!code || !name || code.includes('~') || name.includes('~') || code === '000001') return null;
  const pricing6 = Number(raw.pricing6) || 0;
  const rawPrice = raw.price !== undefined && raw.price !== '' && raw.price !== null ? Number(raw.price) : NaN;
  return {
    code, name, spec: String(raw.spec || '').trim(), unit: String(raw.unit || '箱').trim(),
    mainCategory: CATEGORY_TREE.some(c => c.name === raw.mainCategory) ? raw.mainCategory : '中西點料理專區',
    subCategory: String(raw.subCategory || CATEGORY_TREE[0].subs[0]).trim(), pricing6, price: isNaN(rawPrice) ? calcPrice(pricing6) : rawPrice,
    isNew: toBool(raw.isNew), isPromo: toBool(raw.isPromo), isClearance: toBool(raw.isClearance), published: toBool(raw.published, true),
    imageUrl: String(raw.imageUrl || '').trim(), description: String(raw.description || '').trim()
  };
}

const gasGet = async act => (await fetch(`${GAS_API_URL}?action=${encodeURIComponent(act)}&_t=${Date.now()}`, { cache: 'no-store', redirect: 'follow' })).json();
const gasPost = async body => (await fetch(GAS_API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow' })).json();

function applySettingsFromMap(map) {
  if (!map) return;
  if (map.pageSize) settingsDB.pageSize = Number(map.pageSize) || 12;
  if (map.imgProductSize) settingsDB.imgProductWidth = settingsDB.imgProductHeight = Number(map.imgProductSize);
  if (map.imgHeroSize) { settingsDB.imgHeroWidth = Number(map.imgHeroSize); settingsDB.imgHeroHeight = Math.round(settingsDB.imgHeroWidth * 9 / 16); }
  if (map.imgDmSize) { settingsDB.imgDmWidth = Number(map.imgDmSize); settingsDB.imgDmHeight = Math.round(settingsDB.imgDmWidth * 9 / 16); }
  if (map.imgQuality) settingsDB.imgQuality = Number(map.imgQuality) || 0.82;
  ['companyName', 'companyAddress', 'companyPhone', 'companyFax', 'companyLine', 'businessHours', 'deliveryArea', 'shippingRuleNote'].forEach(k => { if (map[k]) settingsDB[k] = String(map[k]); });
  if (map.freeShippingThreshold) settingsDB.freeShippingThreshold = Number(map.freeShippingThreshold) || 3000;
  if (map.shippingFee) settingsDB.shippingFee = Number(map.shippingFee) || 250;
}

function renderCompanyInfo() {
  const s = settingsDB;
  [['header-company-name', s.companyName], ['footer-company-name', s.companyName], ['footer-address', s.companyAddress],
   ['footer-phone', `電話：${s.companyPhone}`], ['footer-fax', `傳真：${s.companyFax}`], ['footer-line', s.companyLine],
   ['footer-delivery-area', s.deliveryArea], ['footer-shipping-note', s.shippingRuleNote], ['service-delivery-area', s.deliveryArea],
   ['service-shipping-rule', s.shippingRuleNote], ['service-hours-badge', s.businessHours], ['cart-shipping-banner', s.shippingRuleNote]
  ].forEach(([id, v]) => { if ($(id)) $(id).textContent = v; });
  const lineUrl = `https://line.me/R/ti/p/@${encodeURIComponent(s.companyLine.replace(/^@/, ''))}`;
  if ($('floating-line-link')) $('floating-line-link').href = lineUrl;
  if ($('line-direct-jump-btn')) $('line-direct-jump-btn').href = lineUrl;
}

// 主視覺與 DM
function renderHero() {
  const slides = bannersDB.filter(b => b.type === 'hero' && toBool(b.active, true));
  const list = slides.length ? slides : DEFAULT_BANNERS.filter(b => b.type === 'hero');
  if (heroIndex >= list.length) heroIndex = 0;
  const s = list[heroIndex], [cta, desc] = String(s.ctaText || '查看更多|').split('|');
  $('hero-quote').textContent = s.subtitle || ''; $('hero-title').textContent = s.title || ''; $('hero-pill').textContent = s.badge || '';
  $('hero-desc').textContent = desc || ''; $('hero-cta').textContent = cta || '查看更多';
  $('hero-bg-img').src = s.imageUrl || ''; toggleEl('hero-bg-img', Boolean(s.imageUrl));
  $('hero-dots').innerHTML = list.map((_, i) => `<button onclick="heroIndex=${i};renderHero()" class="w-2.5 h-2.5 rounded-full ${i === heroIndex ? 'bg-brand-forest' : 'border border-neutral-400'}"></button>`).join('');
}

function renderDmRow() {
  const dms = bannersDB.filter(b => b.type === 'dm' && toBool(b.active, true));
  $('dm-carousel-row').innerHTML = (dms.length ? dms : DEFAULT_BANNERS.filter(b => b.type === 'dm')).map(dm => `
    <div class="bg-white rounded-2xl border border-brand-border p-3 flex items-center gap-3">
      <div class="w-16 h-14 rounded-xl bg-brand-cream overflow-hidden flex items-center justify-center shrink-0">${dm.imageUrl ? `<img src="${esc(dm.imageUrl)}" class="w-full h-full object-cover"/>` : '<i class="fa-solid fa-bullhorn text-brand-orange"></i>'}</div>
      <div class="min-w-0 flex-1"><span class="px-2 py-0.5 rounded-full bg-orange-50 text-brand-orange text-[10px] font-bold">${esc(dm.badge || '快訊')}</span><div class="font-bold text-xs truncate mt-0.5">${esc(dm.title)}</div><div class="text-[11px] text-neutral-500 truncate">${esc(dm.subtitle)}</div></div>
    </div>`).join('');
}

// 分類與商品目錄
function renderCategoryNavs() {
  const spHtml = SPECIAL_FILTERS.map(sf => `<button onclick="selectCatalogFilter('${sf.key}','ALL')" class="w-full text-left py-2.5 ${activeMainCat === sf.key ? 'font-bold text-brand-forest' : 'text-neutral-700'}">${sf.label}</button>`).join('');
  const catHtml = CATEGORY_TREE.map(c => {
    const open = expandedCats.has(c.name) || activeMainCat === c.name;
    return `<div class="py-1"><div class="flex justify-between items-center"><button onclick="selectCatalogFilter('${c.name}','ALL')" class="flex-1 text-left py-2 ${activeMainCat === c.name && activeSubCat === 'ALL' ? 'font-bold text-brand-forest' : ''}">${c.name}</button><button onclick="expandedCats.has('${c.name}')?expandedCats.delete('${c.name}'):expandedCats.add('${c.name}');renderCategoryNavs()" class="w-6 h-6 text-neutral-400"><i class="fa-solid fa-chevron-${open ? 'up' : 'down'} text-[10px]"></i></button></div>${open ? `<div class="pl-3 pb-1 space-y-1">${c.subs.map(s => `<button onclick="selectCatalogFilter('${c.name}','${s}')" class="block w-full text-left py-0.5 text-xs ${activeSubCat === s ? 'font-bold text-brand-orange' : 'text-neutral-500'}">${s}</button>`).join('')}</div>` : ''}</div>`;
  }).join('');
  $('desktop-category-tree').innerHTML = spHtml + catHtml;
  $('mobile-cat-pills').innerHTML = [...SPECIAL_FILTERS, ...CATEGORY_TREE.map(c => ({ key: c.name, label: c.name }))].map(p => `<button onclick="selectCatalogFilter('${p.key}','ALL')" class="px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap border ${activeMainCat === p.key ? 'bg-brand-forest text-white' : 'bg-white'}">${p.label}</button>`).join('');
}

function selectCatalogFilter(m, s) { activeMainCat = m; activeSubCat = s; currentPage = 1; renderCategoryNavs(); renderCatalog(); }
function resetCatalogFilter() { searchKeyword = ''; if ($('catalog-search-input')) $('catalog-search-input').value = ''; selectCatalogFilter('ALL', 'ALL'); }
function handleSearch(v) { searchKeyword = v.trim().toLowerCase(); currentPage = 1; renderCatalog(); }
function handleSortChange(v) { sortMode = v; currentPage = 1; renderCatalog(); }
function focusSearchInput() { $('catalog-search-input').scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => $('catalog-search-input').focus(), 250); }
function openRightNavDrawer() { $('right-drawer-body').innerHTML = $('desktop-category-tree').innerHTML; toggleEl('right-nav-drawer', true); }

function renderCatalog() {
  let list = productsDB.filter(p => p.published);
  if (activeMainCat === 'PROMO') list = list.filter(p => p.isPromo);
  else if (activeMainCat === 'NEW') list = list.filter(p => p.isNew);
  else if (activeMainCat === 'CLEARANCE') list = list.filter(p => p.isClearance);
  else if (activeMainCat !== 'ALL') list = list.filter(p => p.mainCategory === activeMainCat && (activeSubCat === 'ALL' || p.subCategory === activeSubCat));
  if (searchKeyword) list = list.filter(p => `${p.code} ${p.name} ${p.spec}`.toLowerCase().includes(searchKeyword));
  if (sortMode === 'price-asc') list.sort((a, b) => (a.price || 999999) - (b.price || 999999));
  else if (sortMode === 'price-desc') list.sort((a, b) => (b.price || 0) - (a.price || 0));
  else if (sortMode === 'code-asc') list.sort((a, b) => a.code.localeCompare(b.code));

  const sp = SPECIAL_FILTERS.find(s => s.key === activeMainCat);
  $('catalog-breadcrumb').textContent = `首頁 / ${sp ? sp.label : activeMainCat}${activeSubCat !== 'ALL' ? ' / ' + activeSubCat : ''}`;
  $('catalog-count').textContent = list.length;
  toggleEl('catalog-empty', !list.length);

  const perPage = Number(settingsDB.pageSize) || 12, totalPages = Math.max(1, Math.ceil(list.length / perPage));
  if (currentPage > totalPages) currentPage = totalPages;
  const items = list.slice((currentPage - 1) * perPage, currentPage * perPage);

  $('product-grid').innerHTML = items.map(p => `
    <article class="group flex flex-col">
      <div class="relative aspect-square bg-white border border-brand-border rounded-2xl overflow-hidden flex items-center justify-center p-3">
        <div onclick="openProductDetail('${esc(p.code)}')" class="w-full h-full flex items-center justify-center cursor-pointer">
          <div class="absolute top-2 left-2 flex gap-1">${p.isNew ? '<span class="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold">NEW</span>' : ''}${p.isPromo ? '<span class="px-1.5 py-0.5 rounded bg-brand-orange text-white text-[10px] font-bold">優惠</span>' : ''}${p.isClearance ? '<span class="px-1.5 py-0.5 rounded bg-amber-600 text-white text-[10px] font-bold">惜福</span>' : ''}</div>
          ${p.imageUrl ? `<img src="${esc(p.imageUrl)}" loading="lazy" class="w-full h-full object-contain group-hover:scale-105 transition"/>` : `<i class="fa-solid fa-box-open text-3xl text-neutral-300"></i>`}
        </div>
        <button onclick="addToCart('${esc(p.code)}',1,true)" class="absolute bottom-2 right-2 w-9 h-9 rounded-full bg-white hover:bg-brand-forest hover:text-white border shadow-md flex items-center justify-center"><i class="fa-solid fa-cart-plus text-xs"></i></button>
      </div>
      <div class="pt-2 flex-1 flex flex-col justify-between space-y-1">
        <div onclick="openProductDetail('${esc(p.code)}')" class="cursor-pointer"><h3 class="text-xs font-bold line-clamp-2 hover:text-brand-forest">${esc(p.name)}</h3><div class="text-[11px] text-neutral-400">${esc(p.spec || p.subCategory)}</div></div>
        <div class="pt-1 space-y-1.5">
          <div class="text-sm font-bold ${p.price > 0 ? '' : 'text-brand-orange'}">${p.price > 0 ? `售價 $${p.price.toLocaleString()} <span class="text-[11px] font-normal text-neutral-400">/${esc(p.unit)}</span>` : '洽詢報價'}</div>
          <button onclick="addToCart('${esc(p.code)}',1)" class="w-full py-1.5 rounded-xl bg-brand-cream hover:bg-brand-forest hover:text-white text-[11px] font-bold border transition">加入購物車</button>
        </div>
      </div>
    </article>`).join('');

  toggleEl('pagination-bar', totalPages > 1);
  $('pagination-bar').innerHTML = Array.from({ length: totalPages }, (_, i) => `<button onclick="currentPage=${i + 1};renderCatalog()" class="w-8 h-8 rounded-full font-bold ${i + 1 === currentPage ? 'bg-brand-forest text-white' : 'bg-brand-cream'}">${i + 1}</button>`).join('');
}

function openProductDetail(code) {
  const p = productsDB.find(x => x.code === code); if (!p) return;
  $('pd-name').textContent = p.name; $('pd-code').textContent = `品號：${p.code}｜${p.mainCategory}`;
  $('pd-price').textContent = p.price > 0 ? `售價 $${p.price.toLocaleString()} / ${p.unit}` : '洽詢報價';
  $('pd-desc').textContent = p.description || '禾禾園精選餐飲原物料，歡迎大量洽詢。';
  $('pd-spec-text').textContent = `${p.spec || '標準包裝'}（${p.unit}）`; $('pd-qty').value = 1;
  $('pd-photo-box').innerHTML = p.imageUrl ? `<img src="${esc(p.imageUrl)}" class="w-full h-full object-contain"/>` : '<i class="fa-solid fa-box-open text-4xl text-neutral-300"></i>';
  $('pd-add-btn').onclick = () => { addToCart(p.code, Math.max(1, Number($('pd-qty').value) || 1)); toggleEl('product-detail-modal', false); };
  toggleEl('product-detail-modal', true);
}

// 購物車與結帳（同步寫入「訂單主表」與「訂單明細」＋顯示訂單成立確認卡）
function addToCart(code, qty, openDrawer = false) {
  const p = productsDB.find(x => x.code === code); if (!p) return;
  const cur = cartMap.get(code) || { ...p, qty: 0 }; cur.qty += qty; cartMap.set(code, cur);
  renderCart();
  if (openDrawer) openCartDrawer(); else showToast(`已加入購物車：${p.name}`);
}
function updateCartQty(code, d) { const i = cartMap.get(code); if (!i) return; i.qty += d; if (i.qty <= 0) cartMap.delete(code); renderCart(); }
function getShip(sub) {
  const th = Number(settingsDB.freeShippingThreshold) || 3000, fee = Number(settingsDB.shippingFee) || 250;
  return sub <= 0 ? { fee: 0, text: '$0' } : sub >= th ? { fee: 0, text: '免運費' } : { fee, text: `$${fee}` };
}
function renderCart() {
  const items = Array.from(cartMap.values());
  const qty = items.reduce((s, i) => s + i.qty, 0), sub = items.reduce((s, i) => s + (i.price || 0) * i.qty, 0), ship = getShip(sub);
  $('header-cart-count').textContent = qty; $('cart-subtotal').textContent = `$${sub.toLocaleString()}`;
  $('cart-shipping-fee').textContent = ship.text; $('cart-grand-total').textContent = sub > 0 ? `$${(sub + ship.fee).toLocaleString()}` : '$0';
  $('cart-items-list').innerHTML = items.length ? items.map(i => `
    <div class="p-3 rounded-xl bg-brand-cream border flex justify-between items-center gap-2">
      <div class="min-w-0"><div class="font-bold truncate">${esc(i.name)}</div><div class="text-[11px] text-neutral-500">${esc(i.code)}｜${i.price > 0 ? `$${i.price.toLocaleString()}` : '洽詢'}</div></div>
      <div class="flex items-center gap-1.5"><button onclick="updateCartQty('${esc(i.code)}',-1)" class="w-6 h-6 rounded bg-white border font-bold">-</button><span class="w-5 text-center font-bold">${i.qty}</span><button onclick="updateCartQty('${esc(i.code)}',1)" class="w-6 h-6 rounded bg-white border font-bold">+</button></div>
    </div>`).join('') : '<div class="text-center text-neutral-400 py-10">購物車目前是空的</div>';
}
function openCartDrawer() { applyMemberToForm(); renderCart(); toggleEl('cart-drawer', true); }

function copyCheckoutText() {
  const items = Array.from(cartMap.values()); if (!items.length) return showToast('購物車為空');
  const sub = items.reduce((s, i) => s + (i.price || 0) * i.qty, 0), ship = getShip(sub);
  const txt = `【禾禾園結帳明細】\n${items.map(i => `• ${i.name} ×${i.qty}${i.unit}`).join('\n')}\n小計：$${sub.toLocaleString()}｜運費：${ship.text}｜總計：$${(sub + ship.fee).toLocaleString()}`;
  navigator.clipboard?.writeText(txt).catch(() => {});
  showToast('已複製明細，可貼上至官方 LINE');
}

function copyLastOrderDetail() {
  if (!lastOrderCopyText) return;
  navigator.clipboard?.writeText(lastOrderCopyText).catch(() => {});
  showToast('已複製訂單明細！');
}

function appendOrderConfirmCard(order) {
  const box = $('line-chat-messages');
  if (!box) return;
  const card = document.createElement('div');
  card.className = 'bg-white rounded-2xl border-2 border-[#06C755] shadow-md overflow-hidden text-xs';
  card.innerHTML = `
    <div class="bg-[#06C755] text-white px-3 py-2 flex items-center justify-between font-bold">
      <span><i class="fa-solid fa-circle-check mr-1"></i>訂單已成立</span>
      <span class="font-mono text-[11px]">${esc(order.orderId)}</span>
    </div>
    <div class="p-3 space-y-1.5 text-neutral-700">
      <div><span class="text-neutral-400">店家聯絡：</span><strong>${esc(order.companyName)}</strong>（${esc(order.customerName)} ${esc(order.phone)}）</div>
      <div><span class="text-neutral-400">訂購品項：</span>${esc(order.summary)}</div>
      <div><span class="text-neutral-400">送貨地址：</span>${esc(order.note || '待業務確認')}</div>
      <div class="pt-1.5 border-t flex justify-between items-center">
        <span class="text-neutral-500">含運總計（${esc(order.shipText)}）</span>
        <strong class="text-sm text-brand-orange">$${Number(order.totalAmount || 0).toLocaleString()}</strong>
      </div>
      <div class="pt-1 flex items-center justify-between gap-2">
        <span class="px-2 py-0.5 rounded-full bg-emerald-50 text-brand-forest border border-emerald-200 text-[10px] font-bold">已送出至訂單中樞（待排車）</span>
        <button type="button" onclick="copyLastOrderDetail()" class="px-2.5 py-1 rounded-lg bg-brand-cream hover:bg-brand-creamDark border text-[11px] font-bold">複製明細</button>
      </div>
    </div>`;
  box.appendChild(card);
  box.scrollTop = box.scrollHeight;
}

async function submitCheckout() {
  const items = Array.from(cartMap.values()); if (!items.length) return showToast('請先加入商品');
  const companyName = $('inq-company').value.trim(), customerName = $('inq-contact').value.trim(), phone = $('inq-phone').value.trim(), lineId = $('inq-line').value.trim(), note = $('inq-note').value.trim();
  if (!companyName || !customerName || !phone) return showToast('請填寫店家名稱、聯絡人與電話');

  const btn = $('inq-submit-btn'); btn.disabled = true; btn.textContent = '結帳建單中...';
  const sub = items.reduce((s, i) => s + (i.price || 0) * i.qty, 0), ship = getShip(sub), totalAmount = sub + ship.fee;
  const summary = items.map(i => `${i.name} ×${i.qty}${i.unit}`).join('、');
  let orderId = `ORD-${String(Date.now()).slice(-6)}`;

  try {
    // 1. 寫入「統一訂單中樞」（訂單主表 + 訂單明細 + 自動推播業務群與 LINE 測試群）
    try {
      const hubRes = await (await fetch(PANDA_CHAT_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'createOrder',
          source: '官網自助',
          customerName: companyName,
          deliveryAddress: note,
          contactInfo: `${customerName} ${phone}${lineId ? ' / LINE:' + lineId : ''}`,
          subtotal: sub,
          items: items.map(i => ({ code: i.code, name: i.name, spec: i.spec || '', unit: i.unit || '', qty: i.qty, price: i.price }))
        }),
        redirect: 'follow'
      })).json();
      if (hubRes?.ok && hubRes.orderId) orderId = hubRes.orderId;
    } catch {}

    // 2. 同步保留原本官網後台訂單紀錄
    try {
      await gasPost({ action: 'submitOrder', data: { orderId, companyName, customerName, phone, lineId, note: `${note} [運費:${ship.text}]`.trim(), totalAmount, items: items.map(i => ({ code: i.code, name: i.name, qty: i.qty, price: i.price })) } });
    } catch {}

    const rec = { orderId, companyName, customerName, phone, summary, totalAmount, note, status: '待排車 / LINE確認中', createdAt: new Date().toLocaleString('zh-TW') };
    myInquiryHistory.unshift(rec); saveJSON('hhy_my_inquiries', myInquiryHistory);
    ordersDB.unshift({ ...rec, itemsJson: JSON.stringify(items.map(i => ({ code: i.code, name: i.name, qty: i.qty, price: i.price }))) });

    lastOrderCopyText = `【禾禾園訂單明細】\n單號：${orderId}\n店家：${companyName}（${customerName} ${phone}）\n品項：${summary}\n含運總計：$${totalAmount.toLocaleString()}（${ship.text}）\n地址／備註：${note || '待確認'}`;
    const oaId = (settingsDB.companyLine || '@890wgfir').replace(/^@/, '');
    if ($('line-direct-jump-btn')) $('line-direct-jump-btn').href = `https://line.me/R/ti/p/@${encodeURIComponent(oaId)}`;

    cartMap.clear(); renderCart(); renderMemberHistory(); toggleEl('cart-drawer', false);
    showToast(`結帳單 ${orderId} 已成立並寫入訂單中樞！`);

    $('line-sim-name').value = `${companyName}（${customerName}）`;
    toggleLineChat(true);
    appendOrderConfirmCard({ orderId, companyName, customerName, phone, summary, note, totalAmount, shipText: ship.text });
    lineSessionUpsold = false;
    await sendLineMsg(`我剛在官網送出結帳單 ${orderId}：${summary}，含運總計 $${totalAmount.toLocaleString()}（${ship.text}），地址備註：${note || '尚未填寫'}。請幫我確認品項、說明配送與售後服務。`);
  } finally {
    btn.disabled = false; btn.innerHTML = '<i class="fa-brands fa-line mr-1"></i>立即結帳(LINE確認)';
  }
}

// 會員系統
function renderMemberBadge() { const b = $('header-member-badge'); if (!b) return; if (currentMember?.companyName) { b.textContent = currentMember.companyName; b.classList.remove('hidden'); } else b.classList.add('hidden'); }
function applyMemberToForm() {
  if (!currentMember) return;
  if ($('inq-company') && !$('inq-company').value) $('inq-company').value = currentMember.companyName || '';
  if ($('inq-contact') && !$('inq-contact').value) $('inq-contact').value = currentMember.name || '';
  if ($('inq-phone') && !$('inq-phone').value) $('inq-phone').value = currentMember.phone || '';
  if ($('inq-note') && !$('inq-note').value && currentMember.address) $('inq-note').value = currentMember.address;
  if ($('line-sim-name') && !$('line-sim-name').value) $('line-sim-name').value = `${currentMember.companyName}（${currentMember.name}）`;
}
function renderMemberHistory() {
  if (!$('member-order-history') || !currentMember) return;
  const list = myInquiryHistory.filter(i => i.phone === currentMember.phone || i.companyName === currentMember.companyName);
  $('member-order-history').innerHTML = list.length ? list.slice(0, 8).map(i => `<div class="p-2.5 rounded-xl bg-brand-cream border"><div class="flex justify-between font-bold"><span class="font-mono">${esc(i.orderId)}</span><span class="text-brand-forest text-[10px]">${esc(i.status)}</span></div><div class="text-[11px] text-neutral-600 truncate">${esc(i.summary)}</div><div class="text-[10px] text-neutral-400">${esc(i.createdAt)}｜$${Number(i.totalAmount || 0).toLocaleString()}</div></div>`).join('') : '<div class="text-neutral-400">尚無紀錄</div>';
}
function setMember(m) { currentMember = m; saveJSON('hhy_current_member', m); renderMemberBadge(); applyMemberToForm(); openMemberModal(); showToast(`歡迎 ${m.companyName}！`); }
function logoutMember() { currentMember = null; localStorage.removeItem('hhy_current_member'); renderMemberBadge(); openMemberModal(); showToast('已登出會員'); }
function switchMemberTab(m) {
  toggleEl('member-login-form', m === 'login'); toggleEl('member-register-form', m === 'register');
  $('mem-tab-login').className = m === 'login' ? 'py-2 rounded-lg bg-brand-forest text-white' : 'py-2 rounded-lg';
  $('mem-tab-register').className = m === 'register' ? 'py-2 rounded-lg bg-brand-forest text-white' : 'py-2 rounded-lg';
}
function openMemberModal() {
  const logged = Boolean(currentMember?.companyName);
  toggleEl('member-logged-in-panel', logged); toggleEl('member-auth-panel', !logged);
  if (logged) {
    $('mem-view-id').textContent = currentMember.memberId || ''; $('mem-view-company').textContent = currentMember.companyName;
    $('mem-view-contact').textContent = `${currentMember.name}｜${currentMember.phone}`; $('mem-view-address').textContent = currentMember.address || '未填寫地址';
    renderMemberHistory();
  }
  toggleEl('member-modal', true);
}
async function submitMemberLogin(e) {
  e.preventDefault();
  const acc = $('mem-login-account').value.trim(), comp = $('mem-login-company').value.trim();
  let m = null;
  if (isCloudConnected) {
    try {
      const loginRes = await gasPost({ action: 'memberLogin', account: acc, company: comp });
      if (loginRes?.ok && loginRes.member) m = loginRes.member;
    } catch {}
  }
  if (!m) {
    m = membersDB.find(x => x.phone === acc || (x.email && x.email.toLowerCase() === acc.toLowerCase()));
  }
  if (m) { setMember(m); toggleEl('member-modal', false); } else { $('mem-login-error').textContent = '查無此會員，請先註冊或確認電話／Email'; toggleEl('mem-login-error', true); }
}
async function submitMemberRegister(e) {
  e.preventDefault();
  const data = { memberId: `M-${String(Date.now()).slice(-6)}`, companyName: $('mem-company').value.trim(), name: $('mem-name').value.trim(), phone: $('mem-phone').value.trim(), taxId: $('mem-taxid').value.trim(), email: $('mem-email').value.trim(), address: $('mem-address').value.trim() };
  try { const r = await gasPost({ action: 'registerMember', data }); if (r?.memberId) data.memberId = r.memberId; } catch {}
  membersDB.unshift(data); setMember(data); toggleEl('member-modal', false); $('member-register-form').reset();
}

// LINE 客服視窗
function toggleLineChat(force) { toggleEl('line-chat-modal', force); if (!$('line-chat-modal').classList.contains('hidden')) { applyMemberToForm(); setTimeout(() => $('line-chat-input')?.focus(), 120); } }
function appendLineBubble(type, txt) {
  const box = $('line-chat-messages'), row = document.createElement('div');
  row.className = type === 'user' ? 'flex justify-end' : 'flex items-start gap-2';
  row.innerHTML = type === 'user' ? `<div class="bg-[#95EC69] rounded-2xl rounded-tr-none px-3 py-2 max-w-[82%] whitespace-pre-line">${esc(txt)}</div>` : `<div class="w-7 h-7 rounded-full bg-[#06C755] text-white flex items-center justify-center shrink-0">🐼</div><div class="bg-white rounded-2xl rounded-tl-none px-3 py-2 max-w-[82%] whitespace-pre-line">${esc(txt)}</div>`;
  box.appendChild(row); box.scrollTop = box.scrollHeight;
}
async function sendLineMsg(txt) {
  const msg = String(txt || '').trim(); if (!msg) return;
  const name = $('line-sim-name').value.trim() || (currentMember ? `${currentMember.companyName}（${currentMember.name}）` : '官網客戶');
  appendLineBubble('user', msg); $('line-chat-send-btn').disabled = true;
  try {
    const res = await (await fetch(PANDA_CHAT_API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'webChat', message: msg, customerName: name, allowUpsell: !lineSessionUpsold }), redirect: 'follow' })).json();
    if (res?.ok) { lineSessionUpsold = true; appendLineBubble('bot', res.reply); } else appendLineBubble('bot', '剛剛訊號卡了一下，麻煩再傳一次喔！');
  } catch { appendLineBubble('bot', '目前連線忙碌，歡迎直接撥打 02-2680-2486 或點上方「轉官方 LINE 群」！'); }
  finally { $('line-chat-send-btn').disabled = false; }
}
function handleLineChatSubmit(e) { e.preventDefault(); const v = $('line-chat-input').value.trim(); $('line-chat-input').value = ''; sendLineMsg(v); }

// 背景自動同步雲端最新資料（有異動才更新畫面，不中斷操作）
async function syncCloudData(isAuto = false) {
  if (isSyncingCloud) return;
  if (isAuto && (window.__hhyAdminSaving || (window.__hhyLastAdminSaveAt && Date.now() - window.__hhyLastAdminSaveAt < 15000))) return;
  if (isAuto && Date.now() - lastCloudSyncAt < 5000) return;
  isSyncingCloud = true;
  try {
    const res = await gasGet('init');
    lastCloudSyncAt = Date.now();
    if (res?.ok) {
      isCloudConnected = true;
      let changed = false;

      if (res.products?.length) {
        const normalized = res.products.map(normalizeProduct).filter(Boolean);
        if (normalized.length) {
          if (JSON.stringify(normalized) !== JSON.stringify(productsDB)) {
            productsDB = normalized;
            saveJSON('hhy_cache_products', normalized);
            changed = true;
          }
        }
      } else {
        isSheetProductsEmpty = true;
      }

      if (res.banners?.length) {
        if (JSON.stringify(res.banners) !== JSON.stringify(bannersDB)) {
          bannersDB = res.banners;
          saveJSON('hhy_cache_banners', res.banners);
          changed = true;
        }
      } else {
        isSheetBannersEmpty = true;
      }

      if (res.settings) {
        const prevSettings = JSON.stringify(settingsDB);
        applySettingsFromMap(res.settings);
        if (JSON.stringify(settingsDB) !== prevSettings) {
          saveJSON('hhy_cache_settings', settingsDB);
          changed = true;
        }
      }

      if (changed || !isAuto) {
        renderCompanyInfo(); renderHero(); renderDmRow(); renderCatalog(); renderCart();
        if (isAuto && changed) showToast('🔄 已自動同步最新商品資料');
      }
    }
  } catch {
    if (!isAuto) isCloudConnected = false;
  } finally {
    isSyncingCloud = false;
  }
}

// 初始化（先用本機快取秒開，並啟動切回分頁秒同步 + 每 30 秒背景輪詢）
async function initStorefront() {
  renderMemberBadge(); applyMemberToForm(); renderCompanyInfo(); renderHero(); renderDmRow(); renderCategoryNavs(); renderCatalog(); renderCart();
  heroTimer = setInterval(() => { heroIndex++; renderHero(); }, 5500);
  await syncCloudData(false);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncCloudData(true);
  });
  window.addEventListener('focus', () => syncCloudData(true));
  setInterval(() => {
    if (!document.hidden) syncCloudData(true);
  }, 30000);
}
initStorefront();
