let adminAuth = (() => { try { return JSON.parse(sessionStorage.getItem('hhy_admin_auth')); } catch { return null; } })();
let activeAdminTab = 'products', pendingAdminTab = 'products', adminProdSearch = '';
// 🔒 進貨成本僅存於登入後之記憶體變數，絕不寫入 localStorage 或公開快取，登出即清除
let adminCostsMap = {};
let peImgRotation = 0;

const pandaPost = async body => (await fetch(PANDA_CHAT_API_URL, {
  method: 'POST',
  headers: { 'Content-Type': 'text/plain;charset=utf-8' },
  body: JSON.stringify(body),
  redirect: 'follow'
})).json();

function getAdminCostEntry(code) {
  const k = String(code || '').trim();
  if (!k) return null;
  if (adminCostsMap[k]) return adminCostsMap[k];
  const norm = k.toUpperCase().replace(/\s+/g, '');
  const stripped = norm.replace(/^HHY[-_]?/, '');
  for (const key of Object.keys(adminCostsMap)) {
    const kn = key.toUpperCase().replace(/\s+/g, '');
    if (kn === norm || kn === stripped || kn.replace(/^HHY[-_]?/, '') === stripped) return adminCostsMap[key];
  }
  return null;
}

function formatMarginBadgeHtml(cost, price) {
  const c = Number(cost) || 0, p = Number(price) || 0;
  if (c <= 0 || p <= 0) return '<span class="text-neutral-400">-</span>';
  const profit = Math.round((p - c) * 10) / 10;
  const pct = Math.round(((p - c) / p) * 1000) / 10;
  if (p <= c) {
    return `<span class="px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-bold whitespace-nowrap">⚠️ 虧 $${profit}</span>`;
  }
  const cls = pct < 15 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-50 text-emerald-700';
  return `<span class="px-1.5 py-0.5 rounded ${cls} font-bold whitespace-nowrap">+$${profit} (${pct}%)</span>`;
}

const ADMIN_TABS = [
  ['products', '商品管理'], ['banners', '主視覺與DM'], ['imageSpecs', '圖片規格'],
  ['company', '公司與配送'], ['orders', '結帳與會員'], ['admins', '權限帳號']
];

function openAdminGate(tab = 'products') {
  pendingAdminTab = tab;
  if (adminAuth?.email) openAdminStudio(tab);
  else { toggleEl('admin-login-error', false); toggleEl('admin-auth-modal', true); }
}

async function handleAdminLogin(e) {
  e.preventDefault();
  const email = $('admin-login-email').value.trim(), password = $('admin-login-passcode').value.trim();
  $('admin-login-btn').disabled = true;
  try {
    const res = await gasPost({ action: 'login', email, password });
    if (res?.ok) {
      isCloudConnected = true;
      adminAuth = res.token ? { email, token: res.token } : { email, password };
      sessionStorage.setItem('hhy_admin_auth', JSON.stringify(adminAuth));
      $('admin-login-passcode').value = '';
      toggleEl('admin-auth-modal', false);
      openAdminStudio(pendingAdminTab);
    } else {
      $('admin-login-error').textContent = res?.error || '帳密錯誤';
      toggleEl('admin-login-error', true);
    }
  } catch {
    $('admin-login-error').textContent = '雲端驗證連線失敗，請稍後再試';
    toggleEl('admin-login-error', true);
  } finally { $('admin-login-btn').disabled = false; }
}

async function openAdminStudio(tab = 'products') {
  $('admin-logged-in-info').textContent = `管理員：${adminAuth?.email || '-'}`;
  $('cloud-sync-badge').textContent = isCloudConnected ? 'Google 試算表已連線' : '本機預覽';
  toggleEl('admin-studio-modal', true);
  switchAdminTab(tab);
  await refreshAdminData();
}

function lockAndSignOutAdmin() { adminAuth = null; adminCostsMap = {}; peImgRotation = 0; sessionStorage.removeItem('hhy_admin_auth'); toggleEl('admin-studio-modal', false); showToast('已登出後台'); }

async function refreshAdminCosts() {
  if (!adminAuth || !productsDB.length) return;
  try {
    const r = await pandaPost({ action: 'getAdminProductCosts', auth: adminAuth, codes: productsDB.map(p => p.code) });
    if (r?.ok && r.costs && typeof r.costs === 'object') {
      adminCostsMap = r.costs;
      if (activeAdminTab === 'products') renderActiveAdminTab();
    }
  } catch {}
}

async function refreshAdminData() {
  if (!adminAuth) return;
  try {
    const res = await gasPost({ action: 'getAdminData', auth: adminAuth });
    if (res?.ok) {
      isCloudConnected = true;
      if (res.products?.length) { isSheetProductsEmpty = false; productsDB = res.products.map(normalizeProduct).filter(Boolean); }
      if (res.banners?.length) { isSheetBannersEmpty = false; bannersDB = res.banners; }
      if (res.settings) applySettingsFromMap(res.settings);
      ordersDB = res.orders || []; membersDB = res.members || []; if (res.admins?.length) adminsDB = res.admins;
      renderCompanyInfo(); renderHero(); renderDmRow(); renderCatalog(); renderCart(); renderActiveAdminTab();
      await refreshAdminCosts();
    }
  } catch {}
}

function switchAdminTab(tab) {
  activeAdminTab = tab;
  $('admin-tabs-bar').innerHTML = ADMIN_TABS.map(([k, l]) => `<button onclick="switchAdminTab('${k}')" class="px-3.5 py-2 rounded-xl whitespace-nowrap ${k === tab ? 'bg-brand-forest text-white' : 'bg-brand-cream text-neutral-700'}">${l}</button>`).join('');
  renderActiveAdminTab();
}

function renderActiveAdminTab() {
  const c = $('admin-tab-content');
  if (activeAdminTab === 'products') {
    const rows = productsDB.filter(p => !adminProdSearch || `${p.code} ${p.name}`.toLowerCase().includes(adminProdSearch.toLowerCase()));
    c.innerHTML = `<div class="space-y-4">
      <div class="bg-white p-4 rounded-2xl border flex flex-wrap justify-between gap-2">
        <div class="flex flex-wrap gap-2">
          <button onclick="openProductEditor()" class="px-3.5 py-2 rounded-xl bg-brand-orange text-white font-bold">+ 新增商品</button>
          <label class="px-3.5 py-2 rounded-xl bg-brand-cream border font-bold cursor-pointer">CSV 匯入<input type="file" accept=".csv,.txt" onchange="handleCsvImport(this)" class="hidden"/></label>
          <button onclick="pushAllProductsToSheet()" class="px-3.5 py-2 rounded-xl bg-emerald-50 text-brand-forest border border-emerald-200 font-bold">同步至試算表</button>
        </div>
        <input value="${esc(adminProdSearch)}" oninput="adminProdSearch=this.value;renderActiveAdminTab()" placeholder="搜尋料號、品名..." class="px-3 py-1.5 rounded-xl border w-56"/>
      </div>
      <div class="bg-white rounded-2xl border overflow-x-auto"><table class="w-full text-left"><thead class="bg-brand-cream border-b"><tr><th class="p-3">圖</th><th class="p-3">料號</th><th class="p-3">品名</th><th class="p-3 text-amber-900">🔒 成本（僅後台）</th><th class="p-3">售價（直接改價）</th><th class="p-3">毛利</th><th class="p-3 text-right">操作</th></tr></thead><tbody class="divide-y">
        ${rows.map(p => {
          const ce = getAdminCostEntry(p.code);
          const costVal = Number(ce?.cost) || 0;
          const costSub = ce && ce.costDivisor > 1 ? `<div class="text-[10px] text-neutral-400">原 $${ce.digiwinCost} ÷${ce.costDivisor}</div>` : '';
          return `<tr>
            <td class="p-2"><div data-code="${esc(p.code)}" onclick="openProductEditor(this.dataset.code)" title="點擊編輯或調整照片轉向" class="w-10 h-10 rounded border flex items-center justify-center overflow-hidden cursor-pointer hover:border-brand-orange">${p.imageUrl ? `<img src="${esc(p.imageUrl)}" class="w-full h-full object-contain"/>` : '-'}</div></td>
            <td class="p-2 font-mono font-bold whitespace-nowrap">${esc(p.code)}</td>
            <td class="p-2 font-bold">${esc(p.name)}<div class="text-[10px] text-neutral-400">${esc(p.spec)} ${esc(p.unit)}</div></td>
            <td class="p-2 font-mono font-bold text-amber-900 whitespace-nowrap">${costVal > 0 ? `$${costVal}${costSub}` : '<span class="text-neutral-400 font-normal">未建檔</span>'}</td>
            <td class="p-2 whitespace-nowrap"><div class="inline-flex items-center gap-1"><input type="number" min="0" step="any" value="${p.price || 0}" data-code="${esc(p.code)}" onkeydown="if(event.key==='Enter'){event.preventDefault();saveInlineProductPrice(this.dataset.code,this.value,this.nextElementSibling);}" class="w-20 px-2 py-1 rounded-lg border font-mono font-bold text-brand-orange bg-orange-50/40"/><button type="button" data-code="${esc(p.code)}" onclick="saveInlineProductPrice(this.dataset.code,this.previousElementSibling.value,this)" class="px-2 py-1 rounded-lg bg-brand-forest text-white font-bold text-[11px] hover:opacity-90">改價</button></div></td>
            <td class="p-2 text-[11px]">${formatMarginBadgeHtml(costVal, p.price)}</td>
            <td class="p-2 text-right whitespace-nowrap space-x-1"><button type="button" data-code="${esc(p.code)}" onclick="openProductEditor(this.dataset.code)" class="px-2.5 py-1 rounded bg-brand-ink text-white">編輯／轉圖</button><button type="button" data-code="${esc(p.code)}" onclick="deleteProduct(this.dataset.code)" class="px-2.5 py-1 rounded bg-red-50 text-red-700">刪除</button></td>
          </tr>`;
        }).join('')}
      </tbody></table></div></div>`;
  } else if (activeAdminTab === 'banners') {
    c.innerHTML = `<div class="space-y-4">
      <div class="bg-white p-4 rounded-2xl border flex justify-between items-center"><b class="text-sm">主視覺與促銷 DM 管理</b><button onclick="saveAllBannersToCloud()" class="px-4 py-2 rounded-xl bg-brand-forest text-white font-bold">儲存全部至雲端</button></div>
      <div class="grid md:grid-cols-3 gap-4">${bannersDB.map(b => `<div class="bg-white p-3.5 rounded-2xl border space-y-2">
        <div class="flex justify-between font-bold"><span>${b.type === 'hero' ? '主視覺' : '促銷 DM'} (${esc(b.id)})</span><label><input type="checkbox" ${toBool(b.active, true) ? 'checked' : ''} data-id="${esc(b.id)}" onchange="bField(this.dataset.id,'active',this.checked)"/> 啟用</label></div>
        <div class="aspect-video rounded-xl bg-brand-cream overflow-hidden flex items-center justify-center">${b.imageUrl ? `<img src="${esc(b.imageUrl)}" class="w-full h-full object-cover"/>` : '無圖'}</div>
        <div class="flex gap-1.5">
          <label class="flex-1 text-center py-1.5 rounded-xl bg-brand-forest text-white font-bold cursor-pointer">上傳壓縮<input type="file" accept="image/*" data-id="${esc(b.id)}" data-type="${esc(b.type)}" onchange="uploadBannerImg(this.dataset.id,this.dataset.type,this)" class="hidden"/></label>
          ${b.imageUrl ? `<button type="button" data-id="${esc(b.id)}" data-type="${esc(b.type)}" onclick="rotateBannerImg(this.dataset.id,this.dataset.type,-90,this)" class="px-2.5 py-1.5 rounded-xl bg-brand-cream border font-bold" title="左轉 90°">↺</button><button type="button" data-id="${esc(b.id)}" data-type="${esc(b.type)}" onclick="rotateBannerImg(this.dataset.id,this.dataset.type,90,this)" class="px-2.5 py-1.5 rounded-xl bg-brand-cream border font-bold" title="右轉 90°">↻</button>` : ''}
        </div>
        <input value="${esc(b.title)}" data-id="${esc(b.id)}" oninput="bField(this.dataset.id,'title',this.value)" placeholder="標題" class="w-full px-2 py-1 rounded border font-bold"/>
        <input value="${esc(b.subtitle)}" data-id="${esc(b.id)}" oninput="bField(this.dataset.id,'subtitle',this.value)" placeholder="副標" class="w-full px-2 py-1 rounded border"/>
        <input value="${esc(b.badge)}" data-id="${esc(b.id)}" oninput="bField(this.dataset.id,'badge',this.value)" placeholder="標籤" class="w-full px-2 py-1 rounded border"/>
      </div>`).join('')}</div></div>`;
  } else if (activeAdminTab === 'imageSpecs') {
    c.innerHTML = `<div class="bg-white p-5 rounded-2xl border space-y-4">
      <div class="flex justify-between"><b class="text-sm">圖片壓縮規格與每頁商品數</b><button onclick="saveImageSpecs()" class="px-4 py-2 rounded-xl bg-brand-forest text-white font-bold">儲存設定</button></div>
      <div class="grid sm:grid-cols-4 gap-3">
        <div><label>商品寬高(px)</label><input id="spec-pw" type="number" value="${settingsDB.imgProductWidth}" class="w-full px-2 py-1.5 rounded border mt-1"/></div>
        <div><label>主視覺寬(px)</label><input id="spec-hw" type="number" value="${settingsDB.imgHeroWidth}" class="w-full px-2 py-1.5 rounded border mt-1"/></div>
        <div><label>JPEG品質</label><input id="spec-q" type="number" step="0.05" value="${settingsDB.imgQuality}" class="w-full px-2 py-1.5 rounded border mt-1"/></div>
        <div><label>每頁商品數</label><input id="spec-ps" type="number" value="${settingsDB.pageSize}" class="w-full px-2 py-1.5 rounded border mt-1"/></div>
      </div></div>`;
  } else if (activeAdminTab === 'company') {
    const s = settingsDB;
    c.innerHTML = `<div class="bg-white p-5 rounded-2xl border space-y-4">
      <div class="flex justify-between items-center"><b class="text-sm">公司資訊、配送範圍與運費設定</b><button id="btn-save-company" type="button" onclick="saveCompanySettings()" class="px-4 py-2 rounded-xl bg-brand-forest text-white font-bold">儲存至雲端</button></div>
      <div class="grid md:grid-cols-2 gap-3">
        <input id="cfg-companyName" value="${esc(s.companyName)}" placeholder="公司名稱" class="px-3 py-2 rounded-xl border"/>
        <input id="cfg-companyAddress" value="${esc(s.companyAddress)}" placeholder="公司地址" class="px-3 py-2 rounded-xl border"/>
        <input id="cfg-companyPhone" value="${esc(s.companyPhone)}" placeholder="電話" class="px-3 py-2 rounded-xl border"/>
        <input id="cfg-companyFax" value="${esc(s.companyFax)}" placeholder="傳真" class="px-3 py-2 rounded-xl border"/>
        <input id="cfg-companyLine" value="${esc(s.companyLine)}" placeholder="官方 LINE ID" class="px-3 py-2 rounded-xl border"/>
        <input id="cfg-businessHours" value="${esc(s.businessHours)}" placeholder="營業時間" class="px-3 py-2 rounded-xl border"/>
        <input id="cfg-freeShippingThreshold" type="number" value="${s.freeShippingThreshold}" placeholder="免運門檻" class="px-3 py-2 rounded-xl border font-mono"/>
        <input id="cfg-shippingFee" type="number" value="${s.shippingFee}" placeholder="未滿運費" class="px-3 py-2 rounded-xl border font-mono"/>
        <textarea id="cfg-deliveryArea" rows="2" placeholder="配送範圍" class="px-3 py-2 rounded-xl border">${esc(s.deliveryArea)}</textarea>
        <textarea id="cfg-shippingRuleNote" rows="2" placeholder="運費規定文字" class="px-3 py-2 rounded-xl border">${esc(s.shippingRuleNote)}</textarea>
      </div></div>`;
  } else if (activeAdminTab === 'orders') {
    c.innerHTML = `<div class="space-y-4">
      <div class="bg-white p-4 rounded-2xl border space-y-2"><div class="flex justify-between"><b class="text-sm">結帳訂單（${ordersDB.length} 筆）</b><button onclick="exportCsv('結帳訂單.csv',[['單號','時間','公司','聯絡人','電話','狀態','備註'],...ordersDB.map(o=>[o.orderId,o.createdAt,o.companyName,o.customerName,o.phone,o.status,o.note])])" class="px-3 py-1 rounded-xl bg-brand-forest text-white font-bold">匯出 CSV</button></div>
        ${ordersDB.map(o => `<div class="p-3 rounded-xl bg-brand-cream border flex flex-wrap justify-between gap-2"><div><b>${esc(o.orderId)}｜${esc(o.companyName)}</b>（${esc(o.customerName)} ${esc(o.phone)}）<div class="text-[11px] text-neutral-500">${esc(o.note || '')}</div></div><select onchange="updateOrderStatus('${esc(o.orderId)}',this.value)" class="px-2 py-1 rounded border bg-white font-bold">${['LINE確認中', '已確認(待匯鼎新)', '已匯入鼎新', '已出貨', '已結案'].map(st => `<option ${o.status === st ? 'selected' : ''}>${st}</option>`).join('')}</select></div>`).join('') || '<div class="text-neutral-400">尚無訂單</div>'}
      </div>
      <div class="bg-white p-4 rounded-2xl border space-y-2"><div class="flex justify-between"><b class="text-sm">會員名單（${membersDB.length} 筆）</b><button onclick="exportCsv('會員名單.csv',[['公司','聯絡人','電話','地址'],...membersDB.map(m=>[m.companyName,m.name,m.phone,m.address])])" class="px-3 py-1 rounded-xl bg-brand-forest text-white font-bold">匯出 CSV</button></div>
        ${membersDB.map(m => `<div class="p-2 rounded bg-brand-cream border">${esc(m.companyName)}｜${esc(m.name)}｜${esc(m.phone)}</div>`).join('') || '<div class="text-neutral-400">尚無會員</div>'}
      </div></div>`;
  } else if (activeAdminTab === 'admins') {
    c.innerHTML = `<div class="bg-white p-5 rounded-2xl border max-w-md space-y-3"><b class="text-sm">新增管理員</b>
      <input id="new-adm-email" type="email" placeholder="Email *" class="w-full px-3 py-2 rounded-xl border"/>
      <input id="new-adm-pass" type="password" placeholder="密碼（6碼以上）*" class="w-full px-3 py-2 rounded-xl border"/>
      <button onclick="saveAdminAccount()" class="w-full py-2 rounded-xl bg-brand-forest text-white font-bold">儲存帳號</button>
      <div class="pt-2 space-y-1">${adminsDB.map(a => `<div class="px-3 py-1.5 rounded bg-brand-cream font-mono">${esc(a.email)}</div>`).join('')}</div></div>`;
  }
}

// 圖片壓縮與上傳
function compressImg(file, type) {
  return new Promise((res, rej) => {
    const r = new FileReader(); r.onerror = rej;
    r.onload = e => {
      const img = new Image(); img.onerror = rej;
      img.onload = () => {
        const w = type === 'hero' ? settingsDB.imgHeroWidth : type === 'dm' ? settingsDB.imgDmWidth : settingsDB.imgProductWidth;
        const h = type === 'hero' ? settingsDB.imgHeroHeight : type === 'dm' ? settingsDB.imgDmHeight : settingsDB.imgProductHeight;
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d'); ctx.fillStyle = '#FFF'; ctx.fillRect(0, 0, w, h);
        const ratio = type === 'product' ? Math.min(w / img.width, h / img.height) : Math.max(w / img.width, h / img.height);
        ctx.drawImage(img, (w - img.width * ratio) / 2, (h - img.height * ratio) / 2, img.width * ratio, img.height * ratio);
        res(cv.toDataURL('image/jpeg', settingsDB.imgQuality || 0.82));
      };
      img.src = e.target.result;
    };
    r.readAsDataURL(file);
  });
}

// 圖片旋轉與雲端上傳（支援本地新圖與 Google Drive 舊圖永久轉正）
function rotateImageDataUrl(dataUrl, deg, type = 'product') {
  const normDeg = ((Number(deg) || 0) % 360 + 360) % 360;
  return new Promise((res, rej) => {
    const img = new Image();
    img.onerror = rej;
    img.onload = () => {
      const swap = normDeg === 90 || normDeg === 270;
      const effW = swap ? img.height : img.width;
      const effH = swap ? img.width : img.height;
      const w = type === 'hero' ? settingsDB.imgHeroWidth : type === 'dm' ? settingsDB.imgDmWidth : settingsDB.imgProductWidth;
      const h = type === 'hero' ? settingsDB.imgHeroHeight : type === 'dm' ? settingsDB.imgDmHeight : settingsDB.imgProductHeight;
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#FFF';
      ctx.fillRect(0, 0, w, h);
      const ratio = type === 'product' ? Math.min(w / effW, h / effH) : Math.max(w / effW, h / effH);
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate((normDeg * Math.PI) / 180);
      ctx.drawImage(img, -(img.width * ratio) / 2, -(img.height * ratio) / 2, img.width * ratio, img.height * ratio);
      ctx.restore();
      res(cv.toDataURL('image/jpeg', settingsDB.imgQuality || 0.85));
    };
    img.src = dataUrl;
  });
}

async function loadEditableImageDataUrl(imgUrl) {
  const u = String(imgUrl || '').trim();
  if (!u) throw new Error('尚未設定商品圖片');
  if (u.startsWith('data:image/')) return u;
  if (!adminAuth) throw new Error('請先登入後台');
  const r = await pandaPost({ action: 'getAdminDriveImage', auth: adminAuth, url: u });
  if (!r?.ok || !r.dataUrl) throw new Error(r?.error || '無法讀取雲端圖片，請重新上傳後再轉向');
  return r.dataUrl;
}

async function uploadDataUrlToDrive(b64, prefix) {
  if (isCloudConnected && adminAuth) {
    try {
      const r = await gasPost({ action: 'uploadImage', auth: adminAuth, base64: b64, fileName: `${prefix}_${Date.now()}.jpg`, mimeType: 'image/jpeg' });
      if (r?.ok && r.url) return r.url;
    } catch {}
    try {
      const r2 = await pandaPost({ action: 'uploadAdminRotatedImage', auth: adminAuth, base64: b64, fileName: prefix });
      if (r2?.ok && r2.url) return r2.url;
    } catch {}
  }
  return b64;
}

async function uploadImgToDrive(file, type, prefix) {
  const b64 = await compressImg(file, type);
  return await uploadDataUrlToDrive(b64, prefix);
}

// 後台 CRUD 操作
function openProductEditor(code) {
  $('pe-main-cat').innerHTML = CATEGORY_TREE.map(c => `<option>${c.name}</option>`).join('');
  const p = code ? productsDB.find(x => x.code === code) : null;
  const ce = p ? getAdminCostEntry(p.code) : null;
  $('pe-title').textContent = p ? `編輯商品 (${p.code})` : '新增商品';
  $('pe-code').value = p?.code || ''; $('pe-unit').value = p?.unit || '箱'; $('pe-name').value = p?.name || ''; $('pe-spec').value = p?.spec || '';
  $('pe-desc').value = p?.description || ''; $('pe-main-cat').value = p?.mainCategory || CATEGORY_TREE[0].name; syncPeSubCats();
  if (p) $('pe-sub-cat').value = p.subCategory;
  if ($('pe-cost')) $('pe-cost').value = ce && ce.cost > 0 ? ce.cost : '';
  $('pe-pricing6').value = p?.pricing6 || 0; $('pe-display-price').value = p?.price || 0;
  $('pe-is-promo').checked = Boolean(p?.isPromo); $('pe-is-new').checked = Boolean(p?.isNew); $('pe-is-clearance').checked = Boolean(p?.isClearance);
  peImgRotation = 0;
  $('pe-img-url').value = p?.imageUrl || '';
  renderPeImgPreview(p?.imageUrl || '');
  updatePeRotateUi();
  updatePeMarginPreview();
  toggleEl('product-editor-modal', true);
}
function syncPeSubCats() { const c = CATEGORY_TREE.find(x => x.name === $('pe-main-cat').value) || CATEGORY_TREE[0]; $('pe-sub-cat').innerHTML = c.subs.map(s => `<option>${s}</option>`).join(''); }
function updatePePricePreview() { $('pe-display-price').value = calcPrice($('pe-pricing6').value); updatePeMarginPreview(); }
function applyCostMarkup(mult) {
  const cost = Number($('pe-cost')?.value) || 0;
  if (cost <= 0) return showToast('請先填入成本金額');
  $('pe-display-price').value = Math.ceil(cost * mult);
  updatePeMarginPreview();
}
function updatePeMarginPreview() {
  const txt = $('pe-margin-text');
  const bar = $('pe-margin-bar');
  if (!txt || !bar) return;
  const cost = Number($('pe-cost')?.value) || 0;
  const price = Number($('pe-display-price')?.value) || 0;
  bar.classList.remove('bg-red-50', 'border-red-300', 'bg-emerald-50', 'border-emerald-200', 'bg-amber-50', 'border-amber-200');
  if (cost > 0 && price > 0) {
    const profit = Math.round((price - cost) * 10) / 10;
    const pct = Math.round(((price - cost) / price) * 1000) / 10;
    if (price <= cost) {
      bar.classList.add('bg-red-50', 'border-red-300');
      txt.className = 'font-bold text-red-700';
      txt.textContent = `⚠️ 注意：售價低於成本（差 $${profit}），請調高售價！`;
    } else {
      bar.classList.add('bg-emerald-50', 'border-emerald-200');
      txt.className = 'font-bold text-emerald-800';
      txt.textContent = `✅ 預估毛利 $${profit}（毛利率 ${pct}%）｜成本僅後台可見`;
    }
  } else if (cost > 0) {
    bar.classList.add('bg-amber-50', 'border-amber-200');
    txt.className = 'font-bold text-amber-900';
    txt.textContent = `🔒 進貨成本 $${cost}（填入售價或點右側速算立即試算毛利）`;
  } else {
    bar.classList.add('bg-amber-50', 'border-amber-200');
    txt.className = 'font-bold text-amber-900';
    txt.textContent = '🔒 進貨成本僅後台顯示，前台購物網絕不曝光';
  }
}
function resetPeImgRotation() { peImgRotation = 0; updatePeRotateUi(); }
function updatePeRotateUi() {
  const badge = $('pe-rotate-badge');
  const btn = $('pe-apply-rotate-btn');
  if (badge) {
    badge.classList.toggle('hidden', peImgRotation === 0);
    if (peImgRotation !== 0) badge.textContent = `目前預覽旋轉 ${peImgRotation}°（按「套用轉向」或「儲存至雲端」即永久轉正）`;
  }
  if (btn) btn.classList.toggle('hidden', peImgRotation === 0);
}
function rotatePePreview(delta) {
  const u = ($('pe-img-url')?.value || '').trim();
  if (!u) return showToast('尚未設定商品圖片');
  peImgRotation = ((peImgRotation + delta) % 360 + 360) % 360;
  renderPeImgPreview(u);
  updatePeRotateUi();
}
function renderPeImgPreview(u) {
  const rotStyle = peImgRotation ? ` style="transform:rotate(${peImgRotation}deg);transition:transform .2s;"` : '';
  $('pe-img-preview').innerHTML = u ? `<img src="${esc(u)}"${rotStyle} class="w-full h-full object-contain"/>` : '-';
}
async function applyPeImgRotation(silent = false) {
  if (peImgRotation === 0) return true;
  const curUrl = ($('pe-img-url')?.value || '').trim();
  if (!curUrl) return false;
  const btn = $('pe-apply-rotate-btn');
  if (btn) { btn.disabled = true; btn.textContent = '轉向處理中...'; }
  try {
    if (!silent) showToast('正在轉正照片並更新雲端...');
    const srcDataUrl = await loadEditableImageDataUrl(curUrl);
    const rotatedB64 = await rotateImageDataUrl(srcDataUrl, peImgRotation, 'product');
    const newUrl = await uploadDataUrlToDrive(rotatedB64, $('pe-code').value || 'item');
    $('pe-img-url').value = newUrl;
    peImgRotation = 0;
    renderPeImgPreview(newUrl);
    updatePeRotateUi();
    if (!silent) showToast('✅ 照片方向已永久轉正！記得按「儲存至雲端」');
    return true;
  } catch (err) {
    showToast('照片轉向失敗：' + (err?.message || '請重新上傳照片後再試'));
    return false;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '✅ 套用轉向'; }
  }
}
async function handleProductPhotoUpload(inp) {
  if (!inp.files[0]) return;
  showToast('壓縮上傳中...');
  peImgRotation = 0;
  const u = await uploadImgToDrive(inp.files[0], 'product', $('pe-code').value || 'item');
  $('pe-img-url').value = u;
  renderPeImgPreview(u);
  updatePeRotateUi();
  showToast('照片上傳完成（若方向有誤可直接點旋轉調整）');
}
async function saveInlineProductPrice(code, rawPrice, btn) {
  const p = productsDB.find(x => x.code === code);
  if (!p) return;
  const newPrice = Math.max(0, Number(rawPrice) || 0);
  const oldPrice = p.price;
  p.price = newPrice;
  window.__hhyAdminSaving = true;
  window.__hhyLastAdminSaveAt = Date.now();
  if (btn) { btn.disabled = true; btn.textContent = '...'; }
  try {
    if (isCloudConnected) {
      await gasPost({ action: 'saveProduct', auth: adminAuth, data: p }).catch(() => null);
      const ce = getAdminCostEntry(p.code);
      const costRes = await pandaPost({
        action: 'saveAdminProductCost',
        auth: adminAuth,
        code: p.code,
        name: p.name,
        spec: p.spec,
        unit: p.unit,
        cost: Number(ce?.cost) || 0,
        costDivisor: Number(ce?.costDivisor) || 1,
        pricing6: p.pricing6,
        price: newPrice,
        syncSheetPrice: true
      });
      if (costRes && costRes.ok === false) throw new Error(costRes.error || '雲端儲存售價失敗');
    }
    window.__hhyLastAdminSaveAt = Date.now();
    saveJSON('hhy_cache_products', productsDB);
    renderCatalog();
    renderActiveAdminTab();
    showToast(`✅ ${p.name} 售價已永久更新為 $${newPrice}`);
  } catch (err) {
    p.price = oldPrice;
    showToast('更新售價失敗：' + (err?.message || '請稍後再試'));
    if (btn) { btn.disabled = false; btn.textContent = '改價'; }
  } finally {
    window.__hhyAdminSaving = false;
  }
}
async function saveProductFromEditor(e) {
  e.preventDefault();
  if (peImgRotation !== 0) {
    const ok = await applyPeImgRotation(true);
    if (!ok) return;
  }
  const item = normalizeProduct({ code: $('pe-code').value, name: $('pe-name').value, unit: $('pe-unit').value, spec: $('pe-spec').value, description: $('pe-desc').value, mainCategory: $('pe-main-cat').value, subCategory: $('pe-sub-cat').value, pricing6: $('pe-pricing6').value, price: $('pe-display-price').value, isPromo: $('pe-is-promo').checked, isNew: $('pe-is-new').checked, isClearance: $('pe-is-clearance').checked, imageUrl: $('pe-img-url').value, published: true });
  if (!item) return showToast('料號或品名無效');
  const editedCost = Math.max(0, Number($('pe-cost')?.value) || 0);
  const idx = productsDB.findIndex(x => x.code === item.code); if (idx >= 0) productsDB[idx] = item; else productsDB.unshift(item);
  if (editedCost > 0) {
    const prevCe = getAdminCostEntry(item.code);
    adminCostsMap[item.code] = { cost: editedCost, digiwinCost: prevCe?.digiwinCost || editedCost, costDivisor: prevCe?.costDivisor || 1, digiwinUnit: prevCe?.digiwinUnit || item.unit, source: '官網後台手動維護' };
  }
  window.__hhyAdminSaving = true;
  window.__hhyLastAdminSaveAt = Date.now();
  saveJSON('hhy_cache_products', productsDB);
  toggleEl('product-editor-modal', false); renderCatalog(); renderActiveAdminTab();
  try {
    if (isCloudConnected) {
      await gasPost({ action: 'saveProduct', auth: adminAuth, data: item });
      const costRes = await pandaPost({
        action: 'saveAdminProductCost',
        auth: adminAuth,
        code: item.code,
        name: item.name,
        spec: item.spec,
        unit: item.unit,
        cost: editedCost,
        pricing6: item.pricing6,
        price: item.price,
        syncSheetPrice: true
      });
      if (costRes && costRes.ok === false) {
        showToast('商品已儲存，售價同步提醒：' + (costRes.error || '請重新登入後台'));
        return;
      }
      window.__hhyLastAdminSaveAt = Date.now();
      showToast(`✅ 已儲存至試算表（售價 $${item.price} 已永久寫入）`);
    }
  } catch (err) {
    showToast('雲端儲存發生異常：' + (err?.message || '請稍後再試'));
  } finally {
    window.__hhyAdminSaving = false;
  }
}
async function deleteProduct(code) { productsDB = productsDB.filter(x => x.code !== code); renderCatalog(); renderActiveAdminTab(); if (isCloudConnected) await gasPost({ action: 'deleteProduct', auth: adminAuth, code }); showToast('已刪除'); }
async function pushAllProductsToSheet() { const r = await gasPost({ action: 'batchImportProducts', auth: adminAuth, items: productsDB }); if (r?.ok) showToast(`已同步 ${r.importedCount} 筆商品`); }
function handleCsvImport(inp) {
  const f = inp.files[0]; if (!f) return; const r = new FileReader();
  r.onload = async () => {
    const items = String(r.result).split(/\r?\n/).slice(1).map(l => l.split(',').map(s => s.replace(/^"|"$/g, '').trim())).map(c => normalizeProduct({ code: c[0], name: c[1], spec: c[2], unit: c[3] || '箱', pricing6: Number(c[4]) || 0, mainCategory: c[5], subCategory: c[6] })).filter(Boolean);
    if (!items.length) return showToast('無有效資料'); productsDB = items; renderCatalog(); renderActiveAdminTab();
    if (isCloudConnected) await gasPost({ action: 'batchImportProducts', auth: adminAuth, items }); showToast(`已匯入 ${items.length} 筆`);
  };
  r.readAsText(f, 'UTF-8');
}
function bField(id, k, v) { const b = bannersDB.find(x => x.id === id); if (b) b[k] = v; }
async function uploadBannerImg(id, type, inp) { if (!inp.files[0]) return; showToast('壓縮上傳中...'); bField(id, 'imageUrl', await uploadImgToDrive(inp.files[0], type, id)); renderHero(); renderDmRow(); renderActiveAdminTab(); showToast('已更新預覽'); }
async function rotateBannerImg(id, type, deg, btn) {
  const b = bannersDB.find(x => x.id === id);
  if (!b || !b.imageUrl) return;
  if (btn) btn.disabled = true;
  try {
    showToast('圖片轉向處理中...');
    const srcDataUrl = await loadEditableImageDataUrl(b.imageUrl);
    const rotatedB64 = await rotateImageDataUrl(srcDataUrl, deg, type);
    b.imageUrl = await uploadDataUrlToDrive(rotatedB64, id);
    renderHero(); renderDmRow(); renderActiveAdminTab();
    showToast('✅ 圖片已轉向！記得按「儲存全部至雲端」');
  } catch (err) {
    showToast('轉向失敗：' + (err?.message || '請重新上傳後再試'));
  } finally { if (btn) btn.disabled = false; }
}
async function saveAllBannersToCloud() { renderHero(); renderDmRow(); if (isCloudConnected) await gasPost({ action: 'saveBanners', auth: adminAuth, banners: bannersDB }); showToast('已儲存主視覺與 DM'); }
async function saveImageSpecs() {
  settingsDB.imgProductWidth = settingsDB.imgProductHeight = Number($('spec-pw').value) || 600;
  settingsDB.imgHeroWidth = Number($('spec-hw').value) || 1280; settingsDB.imgQuality = Number($('spec-q').value) || 0.82; settingsDB.pageSize = Number($('spec-ps').value) || 12;
  renderCatalog(); if (isCloudConnected) await gasPost({ action: 'saveSettings', auth: adminAuth, settings: { pageSize: String(settingsDB.pageSize), imgProductSize: String(settingsDB.imgProductWidth), imgHeroSize: String(settingsDB.imgHeroWidth), imgQuality: String(settingsDB.imgQuality) } }); showToast('設定已儲存');
}
async function saveCompanySettings() {
  const btn = $('btn-save-company');
  if (btn) { btn.disabled = true; btn.textContent = '儲存中...'; }
  try {
    ['companyName', 'companyAddress', 'companyPhone', 'companyFax', 'companyLine', 'businessHours', 'deliveryArea', 'shippingRuleNote'].forEach(k => {
      const el = $(`cfg-${k}`);
      if (el) settingsDB[k] = el.value.trim();
    });
    const thEl = $('cfg-freeShippingThreshold');
    const feeEl = $('cfg-shippingFee');
    if (thEl) settingsDB.freeShippingThreshold = Number(thEl.value) || 3000;
    if (feeEl) settingsDB.shippingFee = Number(feeEl.value) || 250;

    saveJSON('hhy_cache_settings', settingsDB);
    renderCompanyInfo();
    renderCart();

    if (isCloudConnected) {
      try {
        const r = await gasPost({
          action: 'saveSettings',
          auth: adminAuth,
          settings: Object.fromEntries(Object.entries(settingsDB).map(([k, v]) => [k, String(v)]))
        });
        if (r && r.ok === false) {
          showToast('本機已更新，雲端回報：' + (r.error || '請確認後端 saveSettings'));
          return;
        }
      } catch (err) {
        showToast('本機已更新，雲端同步暫時失敗');
        return;
      }
    }
    showToast('公司與配送設定已同步');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '儲存至雲端'; }
  }
}
async function updateOrderStatus(orderId, status) { const o = ordersDB.find(x => x.orderId === orderId); if (o) o.status = status; if (isCloudConnected) await gasPost({ action: 'updateOrderStatus', auth: adminAuth, orderId, status }); showToast('狀態已更新'); }
async function saveAdminAccount() { const email = $('new-adm-email').value.trim(), password = $('new-adm-pass').value.trim(); if (!email.includes('@') || password.length < 8) return showToast('請輸入有效 Email 與至少 8 碼密碼'); const r = await gasPost({ action: 'saveAdmin', auth: adminAuth, data: { email, password, role: 'admin', active: true } }); if (r?.ok === false) return showToast(r.error || '儲存失敗'); $('new-adm-pass').value = ''; showToast('已儲存管理員'); refreshAdminData(); }
function exportCsv(name, rows) { const safeCell = v => { const s = String(v ?? ''); return /^[=+\-@]/.test(s) ? `'${s}` : s; }; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(r => r.map(v => `"${safeCell(v).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv;charset=utf-8;' })); a.download = name; a.click(); }
