// ─────────────────────────────────────────
//  PS STORE — script.js
// ─────────────────────────────────────────

// ── State ──────────────────────────────────
let cart              = [];
let allProducts       = [];
let wishlist          = [];
let isAdminAuth       = false;
let editProductId     = null;
let appliedCoupon     = null;
let deferredPWAPrompt = null;
let currentLat        = null;
let currentLng        = null;
let currentLocText    = "";
let locDebounce       = null;
let darkMode          = localStorage.getItem("psDark") === "1";
let allOrdersVisible  = false;

const DELIVERY_FREE_THRESHOLD = 1500;
const AUTO_COUPONS = [
    { minOrder: 2500, code: "SAVE4",   type: "percent", value: 4   },
    { minOrder: 2000, code: "SAVE2.5", type: "percent", value: 2.5 },
];

// ─────────────────────────────────────────
//  API BASE URL
// ─────────────────────────────────────────
const API = "https://mini-mart-liard.vercel.app";


window.addEventListener("DOMContentLoaded", () => {
    updateUserUI();
    requestNotificationPermission();
    if (darkMode) applyDarkMode(true);

    setTimeout(() => {
        const splash = document.getElementById("splash-screen");
        if (splash) splash.style.display = "none";
        const nav = document.querySelector(".bottom-nav");
        if (nav) nav.style.display = "flex";
    }, 1500);

    loadAllData();
    startBannerRotation();
    checkStoreStatus();
    setTimeout(updateSocialProof, 3000);
    // Init notifications if already logged in
    if (getUser()) setTimeout(initPushNotifications, 2000);

    window.addEventListener("scroll", () => {
        const btn = document.getElementById("scrollTopBtn");
        if (!btn) return;
        if (window.scrollY > 300) btn.classList.add("visible");
        else btn.classList.remove("visible");
    });

    // Close search suggestions on outside click
    document.addEventListener("click", e => {
        if (!e.target.closest(".header-search")) {
            const sug = document.getElementById("searchSuggestions");
            if (sug) sug.style.display = "none";
        }
    });
});

function requestNotificationPermission() {
    if (Notification && Notification.permission === "default") {
        Notification.requestPermission();
    }
}

// ─────────────────────────────────────────
//  LOAD PRODUCTS
// ─────────────────────────────────────────
function loadAllData() {
    renderSkeleton("productList", 6);

    fetch(API + "/products")
        .then(r => r.json())
        .then(products => {
            allProducts = products;
            loadWishlist();
            const deals = allProducts.filter(p => p.discount > 0);
            renderProducts(deals, "productList");
            generateCategories(allProducts);
            if (isAdminAuth) {
                renderAdminInventory();
                loadAdminOrders();
            }
        })
        .catch(err => {
            console.error("Error loading products:", err);
            document.getElementById("productList").innerHTML =
                `<p style="text-align:center;color:#e53935;padding:20px;">Failed to load products. Check server.</p>`;
        });
}

// ─────────────────────────────────────────
//  RENDER PRODUCTS
// ─────────────────────────────────────────
function renderProducts(list, targetId) {
    if (!list.length) {
        document.getElementById(targetId).innerHTML =
            `<p style="text-align:center;color:#999;padding:30px;">No products found.</p>`;
        return;
    }
    let html = "";
    list.forEach(p => {
        const hasVariants = p.variants && p.variants.length > 0;
        const finalPrice  = hasVariants
            ? p.variants[0].price
            : (p.discount ? Math.round(p.price - p.price * p.discount / 100) : p.price);
        const isWishlisted = wishlist.includes(p._id);
        const heartColor   = isWishlisted ? "#e53935" : "#ccc";
        const heartIcon    = isWishlisted ? "fa-solid fa-heart" : "fa-regular fa-heart";
        const unitLabel    = hasVariants ? p.variants[0].unit : (p.unit || "");

        html += `
        <div class="card" onclick="openProductDetail('${p._id}')">
            <div class="card-img-wrap">
                <img src="${productImg(p)}" alt="${p.name}" onerror="this.src='images/default.png'">
                ${p.discount && !hasVariants ? `<span class="offer">${p.discount}% OFF</span>` : ""}
                ${hasVariants && p.discount ? `<span class="offer">${p.discount}% OFF</span>` : ""}
                <button class="wish-btn" onclick="event.stopPropagation();toggleWishlist('${p._id}',this)">
                    <i class="${heartIcon}" style="color:${heartColor};"></i>
                </button>
            </div>
            ${unitLabel ? `<div class="card-unit-tag">${unitLabel}</div>` : ""}
            <h2>${p.name}</h2>
            <div class="card-price-row">
                <span class="card-price">Rs.${finalPrice}</span>
                ${p.discount && !hasVariants ? `<span class="card-mrp">Rs.${p.price}</span>` : ""}
            </div>
            <button class="card-add-quick" onclick="event.stopPropagation();quickAdd('${p._id}')">
                + Add
            </button>
        </div>`;
    });
    document.getElementById(targetId).innerHTML = html;
}

// ─────────────────────────────────────────
//  CATEGORIES
// ─────────────────────────────────────────
const CATEGORY_ORDER = [
    "Grocery","Cosmetics","Dry Fruits","Dairy Products",
    "Cold Drinks","Stationery","Plastic Items","Undergarments","Cleaning"
];

function generateCategories(products) {
    const present = CATEGORY_ORDER.filter(c => products.some(p => p.category === c));
    if (!present.length) return;

    let html = "";
    present.forEach((cat, i) => {
        const img = cat.toLowerCase().replace(/\s+/g, "-") + ".png";
        html += `
        <div class="store-card ${i === 0 ? "active-cat" : ""}"
             onclick="filterCategory('${cat}', this)">
            <img src="images/categories/${img}"
                 onerror="this.src='images/categories/default.png'"
                 class="category-img" alt="${cat}">
            <p>${cat}</p>
        </div>`;
    });
    document.getElementById("categoryTabs").innerHTML = html;
    filterCategory(present[0]);
}

function filterCategory(name, el) {
    if (el) {
        document.querySelectorAll(".store-card")
            .forEach(c => c.classList.remove("active-cat"));
        el.classList.add("active-cat");
    }
    const title = document.getElementById("categoryTitle");
    if (title) title.textContent = name;
    renderProducts(allProducts.filter(p => p.category === name), "categoryProductList");
}

// ─────────────────────────────────────────
//  HINDI → ENGLISH WORD MAP (voice search)
// ─────────────────────────────────────────
const HINDI_MAP = {
    "दूध":"milk","दुध":"milk","दूद":"milk",
    "आटा":"atta","अटा":"atta","गेहूं":"wheat",
    "चीनी":"sugar","शक्कर":"sugar",
    "चावल":"rice","राइस":"rice",
    "तेल":"oil","सरसों":"mustard",
    "साबुन":"soap","सोप":"soap",
    "शैम्पू":"shampoo","शैंपू":"shampoo",
    "टूथपेस्ट":"toothpaste","पेस्ट":"toothpaste",
    "बिस्कुट":"biscuit","कुकीज":"cookies",
    "नमक":"salt","हल्दी":"turmeric",
    "मिर्च":"chilli","धनिया":"coriander",
    "कोल्ड ड्रिंक":"cold drink","कोक":"coke","कोला":"cola",
    "जूस":"juice","पानी":"water",
    "मक्खन":"butter","घी":"ghee",
    "दही":"curd","पनीर":"paneer",
    "चाय":"tea","कॉफी":"coffee","काफी":"coffee",
    "ब्रेड":"bread","पाव":"bread",
    "अंडे":"egg","अंडा":"egg",
    "चॉकलेट":"chocolate","टॉफी":"toffee",
    "चिप्स":"chips","नमकीन":"namkeen","कुरकुरे":"kurkure",
    "डिटर्जेंट":"detergent","वाशिंग":"washing",
    "झाड़ू":"broom","पोछा":"mop",
    "फिनाइल":"phenyl","हार्पिक":"harpic",
    "लोशन":"lotion","क्रीम":"cream",
    "डियो":"deo","परफ्यूम":"perfume",
    "फेस वाश":"face wash","टॉनर":"toner"
};

function translateHindiToEnglish(text) {
    let translated = text.toLowerCase();
    Object.keys(HINDI_MAP).forEach(hindi => {
        translated = translated.replace(new RegExp(hindi, "g"), HINDI_MAP[hindi]);
    });
    return translated;
}
function searchProducts() {
    const raw      = document.getElementById("searchInput").value.trim();
    const kw       = translateHindiToEnglish(raw).toLowerCase();
    const rawLow   = raw.toLowerCase();

    const homeVisible  = document.getElementById("home-view").style.display !== "none";
    const catVisible   = document.getElementById("category-view").style.display !== "none";
    const adminVisible = document.getElementById("admin-view").style.display !== "none";

    if (!kw) {
        if (homeVisible) {
            const deals = allProducts.filter(p => p.discount > 0);
            renderProducts(deals.length ? deals : allProducts, "productList");
            const t = document.querySelector("#home-view .sec-title");
            if (t) t.textContent = "Best Deals";
        }
        if (catVisible)   renderProducts(allProducts, "categoryProductList");
        if (adminVisible) renderAdminInventory(allProducts);
        return;
    }

    const filtered = allProducts.filter(p => {
        const name = p.name.toLowerCase();
        const cat  = (p.category || "").toLowerCase();
        const unit = (p.unit || "").toLowerCase();
        return name.includes(kw) || cat.includes(kw) ||
               name.includes(rawLow) || cat.includes(rawLow) ||
               unit.includes(kw);
    });

    if (homeVisible) {
        const t = document.querySelector("#home-view .sec-title");
        if (filtered.length) {
            if (t) t.textContent = `"${raw}" — ${filtered.length} results`;
            renderProducts(filtered, "productList");
        } else {
            if (t) t.textContent = `"${raw}" — koi product nahi mila`;
            // Show related products
            const related = allProducts.filter(p => p.discount > 0).slice(0, 6);
            renderProductsWithMsg("productList", raw, related);
        }
    }
    if (catVisible)   renderProducts(filtered.length ? filtered : allProducts, "categoryProductList");
    if (adminVisible) renderAdminInventory(filtered.length ? filtered : allProducts);
}

function renderProductsWithMsg(targetId, query, related) {
    const el = document.getElementById(targetId);
    if (!el) return;
    let html = `
    <div style="grid-column:1/-1;text-align:center;padding:16px 0 8px;">
        <div style="font-size:36px;margin-bottom:8px;">🔍</div>
        <p style="font-weight:700;color:#333;font-size:14px;">"${query}" nahi mila</p>
        <p style="color:#999;font-size:12px;margin-top:4px;">Ye products dekh sakte hain:</p>
    </div>`;
    related.forEach(p => {
        const fp = p.discount ? Math.round(p.price - p.price * p.discount / 100) : p.price;
        const isW = wishlist.includes(p._id);
        const hc  = isW ? "#e53935" : "#ccc";
        const hi  = isW ? "fa-solid fa-heart" : "fa-regular fa-heart";
        const unit = p.unit ? `<span class="product-unit">${p.unit}</span>` : "";
        html += `<div class="card">
            <div class="card-img-wrap">
                <img src="${productImg(p)}" alt="${p.name}" onerror="this.src='images/default.png'">
                ${p.discount ? `<span class="offer">${p.discount}% OFF</span>` : ""}
                <button class="wish-btn" onclick="toggleWishlist('${p._id}',this)"><i class="${hi}" style="color:${hc};"></i></button>
            </div>
            <h2>${p.name}</h2>${unit}
            <div class="card-price-row">
                <span class="card-price">Rs.${fp}</span>
                ${p.discount ? `<span class="card-mrp">Rs.${p.price}</span>` : ""}
            </div>
            <p class="card-stock">Stock: ${p.stock}</p>
            <input type="number" value="1" min="1" max="${p.stock}" class="qty">
            <div class="card-btn-row">
                <button class="card-add-btn" onclick="addToCart('${p._id}','${p.name.replace(/'/g,"\\'")}',${fp},${p.price},'${p.image}',${p.discount||0},this)">Add</button>
                <button class="card-buy-btn" onclick="buyNow('${p._id}','${p.name.replace(/'/g,"\\'")}',${fp},${p.price},'${p.image}',${p.discount||0})">Buy Now</button>
            </div>
        </div>`;
    });
    el.innerHTML = html;
}

function searchAdminProducts(kw) {
    const filtered = kw
        ? allProducts.filter(p => p.name.toLowerCase().includes(kw.toLowerCase()))
        : allProducts;
    renderAdminInventory(filtered);
}

// ─────────────────────────────────────────
//  VARIANT SELECTOR
// ─────────────────────────────────────────
function selectVariant(productId, variantIndex, btn) {
    // Update active button
    const row = document.getElementById(`vr-${productId}`);
    if (row) row.querySelectorAll(".variant-btn").forEach(b => b.classList.remove("active-variant"));
    if (btn) btn.classList.add("active-variant");

    // Update price, stock, qty
    const price = btn.dataset.price;
    const stock = btn.dataset.stock;

    const priceEl = document.getElementById(`price-${productId}`);
    const stockEl = document.getElementById(`stock-${productId}`);
    const qtyEl   = document.getElementById(`qty-${productId}`);

    if (priceEl) priceEl.textContent = `Rs.${price}`;
    if (stockEl) stockEl.textContent = `Stock: ${stock}`;
    if (qtyEl)   qtyEl.max = stock;

    // Update add to cart / buy now buttons with new price
    const card = document.getElementById(`card-${productId}`);
    if (card) {
        const addBtn = card.querySelector(".card-add-btn");
        const buyBtn = card.querySelector(".card-buy-btn");
        const name   = card.querySelector("h2").textContent;
        const img    = card.querySelector("img").src.split("/images/")[1] || "default.png";

        if (addBtn) addBtn.setAttribute("onclick",
            `addToCart('${productId}','${name.replace(/'/g,"\\'")}',${price},${price},'${img}',0,this)`);
        if (buyBtn) buyBtn.setAttribute("onclick",
            `buyNow('${productId}','${name.replace(/'/g,"\\'")}',${price},${price},'${img}',0)`);
    }
}

// ─────────────────────────────────────────
//  CART
// ─────────────────────────────────────────
function addToCart(id, name, price, originalPrice, image, discount, btn) {
    const card     = btn.closest(".card");
    const qtyInput = card ? card.querySelector(".qty") : null;
    const qty      = qtyInput ? (parseInt(qtyInput.value) || 1) : 1;

    const existing = cart.find(i => i.id === id);
    if (existing) {
        existing.qty += qty;
    } else {
        cart.push({ id, name, price, originalPrice, image, discount, qty });
    }

    // Animate button
    btn.textContent = "Added ✓";
    btn.style.background = "#0c831f";
    btn.style.color = "#fff";
    setTimeout(() => {
        btn.textContent = "Add to Cart";
        btn.style.background = "";
        btn.style.color = "";
    }, 1000);

    updateCartUI();
    showToast(`${name} added to cart`);
}

function removeFromCart(index) {
    cart.splice(index, 1);
    // re-check auto coupon after removal
    checkAutoCoupon();
    updateCartUI();
}

function updateCartUI() {
    const cartList    = document.getElementById("cartList");
    const cartSummary = document.getElementById("cartSummary");
    const emptyCart   = document.getElementById("emptyCart");
    const badge       = document.getElementById("cartBadge");

    let totalItems   = 0;
    let itemsTotal   = 0;
    let productDisc  = 0;
    let html         = "";

    cart.forEach((item, i) => {
        totalItems  += item.qty;
        itemsTotal  += item.originalPrice * item.qty;
        productDisc += (item.originalPrice - item.price) * item.qty;

        html += `
        <div class="cart-item">
            <img src="${productImg(item)}" onerror="this.src='images/default.png'" alt="${item.name}">
            <div class="cart-details">
                <h4>${item.name}</h4>
                <p>₹${item.price} × ${item.qty} = <b>₹${item.price * item.qty}</b></p>
                ${item.discount ? `<span class="cart-discount-tag">${item.discount}% OFF</span>` : ""}
            </div>
            <div class="cart-qty-controls">
                <button onclick="changeQty(${i},-1)">−</button>
                <span>${item.qty}</span>
                <button onclick="changeQty(${i},1)">+</button>
            </div>
            <button class="remove-btn" onclick="removeFromCart(${i})"><i class="fa-solid fa-trash"></i></button>
        </div>`;
    });

    if (cart.length === 0) {
        if (cartList)    cartList.innerHTML = "";
        if (cartSummary) cartSummary.style.display = "none";
        if (emptyCart)   emptyCart.style.display = "block";
        badge.style.display = "none";
        badge.textContent   = "0";
        return;
    }

    if (cartList)  cartList.innerHTML = html;
    if (emptyCart) emptyCart.style.display = "none";
    if (cartSummary) cartSummary.style.display = "block";

    badge.textContent   = totalItems;
    badge.style.display = "flex";

    checkAutoCoupon(itemsTotal - productDisc);
    updateSummaryUI(itemsTotal, productDisc);
}

function changeQty(index, delta) {
    cart[index].qty += delta;
    if (cart[index].qty <= 0) cart.splice(index, 1);
    checkAutoCoupon();
    updateCartUI();
}

// ─────────────────────────────────────────
//  ORDER SUMMARY & COUPONS
// ─────────────────────────────────────────
function checkAutoCoupon(subtotal) {
    if (subtotal === undefined) {
        subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
    }
    // Only auto-apply if no manual coupon
    if (appliedCoupon && appliedCoupon.manual) return;

    let best = null;
    for (const c of AUTO_COUPONS) {
        if (subtotal >= c.minOrder) { best = c; break; }
    }
    if (best) {
        appliedCoupon = { ...best, manual: false };
    } else if (appliedCoupon && !appliedCoupon.manual) {
        appliedCoupon = null;
    }
}

function updateSummaryUI(itemsTotal, productDisc) {
    const subtotal       = itemsTotal - productDisc;
    const delivery       = subtotal >= DELIVERY_FREE_THRESHOLD ? 0 : 40;
    let   couponDisc     = 0;

    if (appliedCoupon) {
        couponDisc = appliedCoupon.type === "percent"
            ? Math.round(subtotal * appliedCoupon.value / 100)
            : appliedCoupon.value;
    }

    const grandTotal = Math.max(0, subtotal - couponDisc + delivery);

    // Cart page
    setEl("itemsTotal",     `₹${itemsTotal}`);
    setEl("productDiscount",`-₹${productDisc}`);
    setEl("deliveryCharge", delivery === 0 ? "FREE 🎉" : `₹${delivery}`);
    setEl("grandTotal",     `₹${grandTotal}`);

    const couponRow  = document.getElementById("couponDiscountRow");
    const couponCode = document.getElementById("couponCodeApplied");
    const couponAmt  = document.getElementById("couponDiscount");
    if (appliedCoupon) {
        if (couponRow)  couponRow.style.display  = "flex";
        if (couponCode) couponCode.textContent   = appliedCoupon.code;
        if (couponAmt)  couponAmt.textContent    = `-₹${couponDisc}`;
        const inp = document.getElementById("couponInput");
        if (inp && !appliedCoupon.manual) inp.value = appliedCoupon.code;
    } else {
        if (couponRow) couponRow.style.display = "none";
    }

    // Progress bar
    updateProgressBar(subtotal);

    // Sync checkout page
    syncCheckoutSummary(itemsTotal, productDisc, delivery, couponDisc, grandTotal);
}

function syncCheckoutSummary(itemsTotal, productDisc, delivery, couponDisc, grandTotal) {
    setEl("coItemsTotal",     `₹${itemsTotal}`);
    setEl("coProductDiscount",`-₹${productDisc}`);
    setEl("coDelivery",       delivery === 0 ? "FREE 🎉" : `₹${delivery}`);
    setEl("coGrandTotal",     `₹${grandTotal}`);

    const coCouponRow = document.getElementById("coCouponRow");
    if (appliedCoupon && coCouponRow) {
        coCouponRow.style.display = "flex";
        setEl("coCouponCode",     appliedCoupon.code);
        setEl("coCouponDiscount", `-₹${couponDisc}`);
    } else if (coCouponRow) {
        coCouponRow.style.display = "none";
    }
}

function updateProgressBar(subtotal) {
    const fill = document.getElementById("progressFill");
    const text = document.getElementById("progressText");
    if (!fill || !text) return;

    const pct  = Math.min(100, (subtotal / DELIVERY_FREE_THRESHOLD) * 100);
    fill.style.width = pct + "%";

    if (subtotal >= DELIVERY_FREE_THRESHOLD) {
        text.innerHTML = "🎉 You got <b>FREE Delivery!</b>";
        fill.style.background = "#0c831f";
    } else {
        const need = DELIVERY_FREE_THRESHOLD - subtotal;
        text.innerHTML = `Add <b>₹${need}</b> more for FREE Delivery 🚚`;
        fill.style.background = "";
    }
}

function setEl(id, val) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = val;
}

// Manual coupon
function applyCoupon() {
    const code = (document.getElementById("couponInput").value || "").trim().toUpperCase();
    if (!code) { showCouponMsg("Enter a coupon code", "error"); return; }

    const subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);

    fetch(API + "/coupons/validate", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ code, orderTotal: subtotal })
    })
    .then(r => r.json())
    .then(data => {
        if (!data.success) {
            showCouponMsg(data.message, "error");
            appliedCoupon = null;
        } else {
            appliedCoupon = { ...data.coupon, discount: data.discount, manual: true };
            showCouponMsg(`✅ ${code} applied! You save ₹${data.discount}`, "success");
            updateCartUI();
        }
    })
    .catch(() => showCouponMsg("Server error. Try again.", "error"));
}

function showCouponMsg(msg, type) {
    const el = document.getElementById("couponMsg");
    if (!el) return;
    el.textContent  = msg;
    el.className    = "coupon-msg " + type;
}

// ─────────────────────────────────────────
//  LOCATION
// ─────────────────────────────────────────
function openLocationModal() {
    document.getElementById("locationModal").style.display = "flex";
    loadSavedAddresses();
}

function closeLocationModal() {
    document.getElementById("locationModal").style.display = "none";
}

function setLocStatus(msg, isError) {
    const el = document.getElementById("locStatus");
    if (!el) return;
    el.textContent  = msg;
    el.style.color  = isError ? "#e53935" : "#0c831f";
}

function detectLocation() {
    if (!navigator.geolocation) {
        setLocStatus("Geolocation not supported by your browser.", true);
        return;
    }
    setLocStatus("📡 Detecting your location...", false);

    navigator.geolocation.getCurrentPosition(
        async (pos) => {
            currentLat = pos.coords.latitude;
            currentLng = pos.coords.longitude;
            setLocStatus("📍 Location detected! Fetching address...", false);
            await reverseGeocode(currentLat, currentLng);
        },
        (err) => {
            const msgs = {
                1: "Location permission denied. Please allow location in browser settings.",
                2: "Location unavailable. Try manual search.",
                3: "Location request timed out. Try again."
            };
            setLocStatus(msgs[err.code] || "Location error.", true);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
}

async function reverseGeocode(lat, lng) {
    try {
        // Try Google Maps Geocoding first (most accurate)
        const googleRes = await fetch(
            `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=AIzaSyD-9tSrke72PouQMnMX-a7eZSW0jkFMBWY&language=en&region=IN`
        );
        const googleData = await googleRes.json();

        if (googleData.status === "OK" && googleData.results.length > 0) {
            const addr = googleData.results[0].formatted_address;
            currentLocText = addr;
            showSelectedAddress(addr);
            showMapPreview(lat, lng);
            setLocStatus("✅ Location found!", false);
            return;
        }
    } catch (e) { /* fallback to nominatim */ }

    // Fallback: Nominatim
    try {
        const res  = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
            { headers: { "Accept-Language": "en" } }
        );
        const data = await res.json();
        // Build a clean address from parts
        const a    = data.address || {};
        const parts = [
            a.house_number,
            a.road || a.pedestrian || a.footway,
            a.suburb || a.neighbourhood || a.quarter,
            a.city || a.town || a.village || a.county,
            a.state,
            a.postcode
        ].filter(Boolean);
        const addr = parts.length > 2 ? parts.join(", ") : data.display_name;
        currentLocText = addr;
        showSelectedAddress(addr);
        showMapPreview(lat, lng);
        setLocStatus("✅ Location found!", false);
    } catch {
        currentLocText = `${lat}, ${lng}`;
        showSelectedAddress(currentLocText);
        showMapPreview(lat, lng);
        setLocStatus("Address lookup failed, using coordinates.", true);
    }
}

function showMapPreview(lat, lng) {
    const box    = document.getElementById("mapPreview");
    const iframe = document.getElementById("mapIframe");
    const coords = document.getElementById("mapCoords");
    if (!box || !iframe) return;

    iframe.src   = `https://maps.google.com/maps?q=${lat},${lng}&z=16&output=embed`;
    box.style.display = "block";
    if (coords) coords.textContent = `📌 ${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

function showSelectedAddress(addr) {
    const box  = document.getElementById("selectedAddressBox");
    const text = document.getElementById("selectedAddressText");
    if (!box || !text) return;
    text.textContent = addr;
    box.style.display = "flex";
    const inp = document.getElementById("locInput");
    if (inp) inp.value = addr;
}

// Manual search with Nominatim
let searchDebounce = null;
function onLocSearchInput() {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
        const q = document.getElementById("locInput").value.trim();
        if (q.length > 2) searchLocationByText(q);
    }, 600);
}

function searchLocationByText(q) {
    if (!q) q = document.getElementById("locInput").value.trim();
    if (!q) return;

    fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=5&countrycodes=in&accept-language=en`)
        .then(r => r.json())
        .then(results => {
            const box = document.getElementById("locSuggestions");
            if (!box) return;
            if (!results.length) { box.innerHTML = `<div class="loc-sug-item">No results found</div>`; return; }
            box.innerHTML = results.map(r =>
                `<div class="loc-sug-item" onclick="selectSuggestion('${r.display_name.replace(/'/g,"\\'")}',${r.lat},${r.lon})">
                    <i class="fa-solid fa-map-pin" style="color:#df4b0b;margin-right:8px;"></i>${r.display_name}
                </div>`
            ).join("");
        })
        .catch(() => {});
}

function selectSuggestion(name, lat, lng) {
    currentLat      = parseFloat(lat);
    currentLng      = parseFloat(lng);
    currentLocText  = name;
    document.getElementById("locSuggestions").innerHTML = "";
    document.getElementById("locInput").value = name;
    showSelectedAddress(name);
    showMapPreview(currentLat, currentLng);
    setLocStatus("✅ Location selected!", false);
}

function saveLocation() {
    const addr = currentLocText || document.getElementById("locInput").value.trim();
    if (!addr) { setLocStatus("Please select or search a location first.", true); return; }

    localStorage.setItem("psLoc",     addr);
    localStorage.setItem("psLat",     currentLat || "");
    localStorage.setItem("psLng",     currentLng || "");

    document.getElementById("userLocation").textContent = addr;

    // Update checkout location display
    const coLoc = document.getElementById("checkoutLocationText");
    if (coLoc) coLoc.textContent = addr;
    const coCoords = document.getElementById("checkoutMapCoords");
    if (coCoords && currentLat) {
        coCoords.style.display  = "block";
        coCoords.textContent    = `📌 ${currentLat.toFixed(5)}, ${currentLng.toFixed(5)}`;
    }

    // Save to DB if logged in
    const user = getUser();
    if (user) {
        fetch(API + `/users/${user.email}/location`, {
            method:  "PUT",
            headers: { "Content-Type": "application/json" },
            body:    JSON.stringify({ location: addr, latitude: currentLat, longitude: currentLng })
        }).catch(() => {});
    }

    closeLocationModal();
    showToast("📍 Location saved!");
}

function loadSavedAddresses() {
    const user = getUser();
    if (!user) return;

    fetch(API + `/users/${user.email}`)
        .then(r => r.json())
        .then(data => {
            const addrs = data.savedAddresses || [];
            const box   = document.getElementById("savedAddressesBox");
            const list  = document.getElementById("savedAddressesList");
            if (!box || !list || !addrs.length) return;
            box.style.display = "block";
            list.innerHTML = addrs.map(a =>
                `<div class="saved-addr-item" onclick="useSavedAddress('${a.replace(/'/g,"\\'")}')">
                    <i class="fa-solid fa-location-dot"></i> ${a}
                </div>`
            ).join("");
        })
        .catch(() => {});
}

function useSavedAddress(addr) {
    currentLocText = addr;
    document.getElementById("locInput").value = addr;
    showSelectedAddress(addr);
    setLocStatus("✅ Saved address selected!", false);
}

// Load saved location on startup
window.addEventListener("load", () => {
    const loc = localStorage.getItem("psLoc");
    if (loc) {
        document.getElementById("userLocation").textContent = loc;
        currentLocText = loc;
        currentLat     = parseFloat(localStorage.getItem("psLat")) || null;
        currentLng     = parseFloat(localStorage.getItem("psLng")) || null;
        const coLoc    = document.getElementById("checkoutLocationText");
        if (coLoc) coLoc.textContent = loc;
    }
});

// ─────────────────────────────────────────
//  CHECKOUT & PLACE ORDER
// ─────────────────────────────────────────
function showCheckoutPage() {
    if (!cart.length) { showToast("Your cart is empty!"); return; }

    // Pre-fill name/mobile if logged in
    const user = getUser();
    if (user) {
        const nameEl   = document.getElementById("custName");
        const mobileEl = document.getElementById("custMobile");
        if (nameEl   && !nameEl.value)   nameEl.value   = user.name  || "";
        if (mobileEl && !mobileEl.value) mobileEl.value = user.mobile || "";
    }

    switchPage("checkout");
}

function placeOrder() {
    const user    = getUser();
    if (!user) { openGoogleLogin(); return; }

    const name    = document.getElementById("custName").value.trim();
    const mobile  = document.getElementById("custMobile").value.trim();
    const address = document.getElementById("custAddress").value.trim();

    if (!name)    { showToast("Please enter your name"); return; }
    if (!mobile || mobile.length < 10) { showToast("Please enter valid mobile number"); return; }
    if (!address) { showToast("Please enter delivery address"); return; }

    const payment = document.querySelector('input[name="payment"]:checked')?.value || "COD";
    const txnId   = (window._txnId || document.getElementById("txnId")?.value || "").trim();

    // UPI validation — transaction ID zaroori hai
    if (payment === "UPI" && !txnId) {
        showToast("Please enter Transaction ID after UPI payment");
        document.getElementById("txnId")?.focus();
        const btn2 = document.getElementById("placeOrderBtn");
        if (btn2) { btn2.disabled = false; btn2.innerHTML = `<i class="fa-solid fa-check-circle"></i> Place Order`; }
        return;
    }

    // Recalculate totals
    let itemsTotal   = cart.reduce((s, i) => s + i.originalPrice * i.qty, 0);
    let productDisc  = cart.reduce((s, i) => s + (i.originalPrice - i.price) * i.qty, 0);
    let subtotal     = itemsTotal - productDisc;
    let delivery     = subtotal >= DELIVERY_FREE_THRESHOLD ? 0 : 40;
    let couponDisc   = 0;
    let couponCode   = "";

    if (appliedCoupon) {
        couponDisc = appliedCoupon.type === "percent"
            ? Math.round(subtotal * appliedCoupon.value / 100)
            : appliedCoupon.value;
        couponCode = appliedCoupon.code;
    }

    const grandTotal = Math.max(0, subtotal - couponDisc + delivery);
    const orderId    = "ORD-" + Date.now();

    const btn = document.getElementById("placeOrderBtn");
    if (btn) { btn.disabled = true; btn.innerHTML = `<div class="btn-spinner"></div> Placing Order...`; }

    fetch(API + "/orders", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            orderId,
            userEmail:      user.email,
            userName:       name,
            mobile,
            items:          cart,
            total:          itemsTotal,
            productDiscount: productDisc,
            couponDiscount:  couponDisc,
            couponCode,
            deliveryCharge:  delivery,
            grandTotal,
            paymentMethod:   payment + (txnId ? ` (TxnID: ${txnId})` : ""),
            address,
            location:        currentLocText || "",
            latitude:        currentLat,
            longitude:       currentLng
        })
    })
    .then(r => r.json())
    .then(data => {
        if (data.success) {
            const savedOrderId = orderId;
            const savedTotal   = grandTotal;
            cart          = [];
            appliedCoupon = null;
            updateCartUI();
            // Show popup FIRST, then switch page after popup closes
            showOrderSuccess(savedOrderId, savedTotal, () => {
                switchPage("home", document.querySelector(".nav-item"));
            });
        } else {
            throw new Error(data.message || "Order failed");
        }
    })
    .catch(err => {
        showToast("❌ Order failed: " + err.message);
    })
    .finally(() => {
        if (btn) { btn.disabled = false; btn.innerHTML = `<i class="fa-solid fa-check-circle"></i> Place Order`; }
    });
}

function showOrderSuccess(orderId, total, onClose) {
    // Switch to home first so popup shows over home
    switchPage("home", document.querySelector(".nav-item"));

    const popup = document.getElementById("orderSuccessPopup");
    const idEl  = document.getElementById("successOrderId");
    if (idEl) idEl.textContent = "Order ID: " + orderId;

    if (popup) {
        // Reset animations
        const box    = popup.querySelector(".order-success-box");
        const circle = popup.querySelector(".tick-circle");
        const check  = popup.querySelector(".tick-check");

        if (box)    { box.style.animation    = "none"; box.offsetHeight;    box.style.animation    = "popUp .5s cubic-bezier(.34,1.56,.64,1)"; }
        if (circle) { circle.style.animation = "none"; circle.offsetHeight; circle.style.animation = "drawCircle .7s ease forwards"; }
        if (check)  { check.style.animation  = "none"; check.offsetHeight;  check.style.animation  = "drawTick .5s ease .6s forwards"; }

        popup.style.display = "flex";

        // Auto close after 3.5s
        setTimeout(() => {
            popup.style.display = "none";
            if (onClose) onClose();
        }, 3500);
    }

    // Play success sound
    try {
        const ctx  = new (window.AudioContext || window.webkitAudioContext)();
        [523, 659, 784].forEach((freq, i) => {
            const osc  = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.type = "sine";
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.3, ctx.currentTime + i * 0.15);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.15 + 0.3);
            osc.start(ctx.currentTime + i * 0.15);
            osc.stop(ctx.currentTime + i * 0.15 + 0.3);
        });
    } catch(e) {}
}

// ─────────────────────────────────────────
//  MY ORDERS
// ─────────────────────────────────────────
function showMyOrders() {
    const user = getUser();
    if (!user) { openGoogleLogin(); return; }

    switchPage("orders");
    document.getElementById("ordersList").innerHTML =
        `<div style="text-align:center;padding:40px;"><div class="spinner"></div></div>`;

    fetch(API + `/orders/user/${encodeURIComponent(user.email)}`)
        .then(r => r.json())
        .then(orders => {
            if (!orders.length) {
                document.getElementById("ordersList").innerHTML =
                    `<div style="text-align:center;padding:40px;color:#999;">
                        <div style="font-size:50px;">📦</div>
                        <p style="margin-top:12px;">No orders yet</p>
                    </div>`;
                return;
            }

            const statusColors = {
                "Pending":          "#ff9800",
                "Accepted":         "#2196f3",
                "Packed":           "#9c27b0",
                "Out for Delivery": "#03a9f4",
                "Delivered":        "#4caf50"
            };
            const statusIcons = {
                "Pending":          "fa-clock",
                "Accepted":         "fa-check",
                "Packed":           "fa-box",
                "Out for Delivery": "fa-truck",
                "Delivered":        "fa-circle-check"
            };

            let html = "";
            orders.forEach(o => {
                const color = statusColors[o.status] || "#999";
                const icon  = statusIcons[o.status]  || "fa-circle";
                const date  = new Date(o.createdAt).toLocaleString("en-IN");
                const items = Array.isArray(o.items)
                    ? o.items.map(i => `${i.name} ×${i.qty}`).join(", ")
                    : o.items || "";

                html += `
                <div class="order-card">
                    <div class="order-card-header">
                        <div>
                            <span class="order-id">${o.orderId}</span>
                            <span class="order-date">${date}</span>
                        </div>
                        <span class="order-status-badge" style="background:${color}20;color:${color};">
                            <i class="fa-solid ${icon}"></i> ${o.status}
                        </span>
                    </div>
                    <p class="order-items">${items}</p>
                    <div class="order-card-footer">
                        <span class="order-total">Rs.${o.grandTotal}</span>
                        <span class="order-payment">${o.paymentMethod || "COD"}</span>
                    </div>
                    <div class="order-card-actions">
                        <button class="reorder-btn" onclick="reorder('${o.orderId}')">
                            <i class="fa-solid fa-rotate-right"></i> Reorder
                        </button>
                        <button class="bill-btn" onclick="downloadBillPDF(${JSON.stringify(o).replace(/"/g,"&quot;")})">
                            <i class="fa-solid fa-file-invoice"></i> Bill
                        </button>
                    </div>
                    <div class="order-progress">
                        ${["Pending","Accepted","Packed","Out for Delivery","Delivered"].map(s =>
                            `<div class="op-step ${isStatusReached(o.status, s) ? "done" : ""}">
                                <div class="op-dot"></div>
                                <span>${s}</span>
                            </div>`
                        ).join("")}
                    </div>
                </div>`;
            });
            document.getElementById("ordersList").innerHTML = html;
        })
        .catch(() => {
            document.getElementById("ordersList").innerHTML =
                `<p style="text-align:center;color:#e53935;padding:20px;">Failed to load orders.</p>`;
        });
}

const STATUS_STEPS = ["Pending","Accepted","Packed","Out for Delivery","Delivered"];
function isStatusReached(current, step) {
    return STATUS_STEPS.indexOf(current) >= STATUS_STEPS.indexOf(step);
}

// ─────────────────────────────────────────
//  ADMIN
// ─────────────────────────────────────────
function handleAdminTabClick(element) {
    if (isAdminAuth) { switchPage("admin", element); }
    else {
        document.getElementById("adminPasswordInput").value = "";
        document.getElementById("adminAuthModal").style.display = "flex";
    }
}

function verifyAdminPassword() {
    if (document.getElementById("adminPasswordInput").value === "psstore@4313") {
        isAdminAuth = true;
        closeAuthModal();
        switchPage("admin", document.getElementById("adminNavItem"));
    } else {
        alert("Incorrect password!");
        document.getElementById("adminPasswordInput").value = "";
    }
}

function closeAuthModal() {
    document.getElementById("adminAuthModal").style.display = "none";
}

function logoutAdmin() {
    isAdminAuth   = false;
    editProductId = null;
    resetProductForm();
    switchPage("home", document.querySelector(".nav-item"));
}

// ── Admin Orders ────────────────────────
function loadAdminOrders() {
    const container = document.getElementById("adminOrdersList");
    if (!container) return;
    container.innerHTML = `<div style="text-align:center;padding:20px;"><div class="spinner"></div></div>`;

    fetch(API + "/orders")
        .then(r => r.json())
        .then(orders => {
            loadAdminStats(orders);
            const container  = document.getElementById("adminOrdersList");
            const expanded   = document.getElementById("adminOrdersExpanded");
            const seeAllBtn  = document.getElementById("seeAllOrdersBtn");
            if (!container) return;

            if (!orders.length) {
                container.innerHTML = `<p style="color:#999;text-align:center;padding:20px;">No orders yet.</p>`;
                return;
            }

            // Show top 3 only
            const top3 = orders.slice(0, 3);
            const rest  = orders.slice(3);

            container.innerHTML = top3.map(o => renderAdminOrderCard(o)).join("");

            if (rest.length > 0) {
                if (expanded) expanded.innerHTML = rest.map(o => renderAdminOrderCard(o)).join("");
                if (seeAllBtn) {
                    seeAllBtn.style.display = "flex";
                    seeAllBtn.innerHTML = `<i class="fa-solid fa-chevron-down"></i> See All ${orders.length} Orders`;
                }
            }
        })
        .catch(() => {
            const c = document.getElementById("adminOrdersList");
            if (c) c.innerHTML = `<p style="color:#e53935;">Failed to load orders.</p>`;
        });
}

function renderAdminOrderCard(o) {
    const date  = new Date(o.createdAt).toLocaleString("en-IN");
    const items = Array.isArray(o.items) ? o.items.map(i => `${i.name} ×${i.qty}`).join(", ") : o.items || "";
    const mapsLink = (o.latitude && o.longitude) ? `https://www.google.com/maps?q=${o.latitude},${o.longitude}` : null;
    const waMsg = encodeURIComponent(`Hi ${o.userName}! Your PS STORE order ${o.orderId} status: *${o.status}*. Delivery in 20-30 mins. Thank you! 🛒`);
    return `
    <div class="admin-order-card">
        <div class="admin-order-header">
            <b>${o.orderId}</b>
            <span style="font-size:11px;color:#999;">${date}</span>
        </div>
        <p><i class="fa-solid fa-user"></i> ${o.userName} | ${o.mobile}</p>
        <p><i class="fa-solid fa-location-dot"></i> ${o.address}</p>
        ${mapsLink ? `<a href="${mapsLink}" target="_blank" class="maps-link"><i class="fa-solid fa-map"></i> Open on Google Maps</a>` : ""}
        <p class="admin-order-items"><i class="fa-solid fa-box"></i> ${items}</p>
        <div class="admin-order-footer">
            <b style="color:#df4b0b;">Rs.${o.grandTotal}</b>
            <div style="display:flex;gap:8px;align-items:center;">
                <select onchange="updateOrderStatus('${o._id}','${o.orderId}','${o.userName}','${o.mobile}',this.value)" class="status-select">
                    ${STATUS_STEPS.map(s => `<option value="${s}" ${o.status === s ? "selected" : ""}>${s}</option>`).join("")}
                </select>
                ${o.mobile ? `<a href="https://wa.me/91${o.mobile}?text=${waMsg}" target="_blank" class="wa-btn"><i class="fa-brands fa-whatsapp"></i></a>` : ""}
            </div>
        </div>
    </div>`;
}

function toggleAllOrders() {
    const expanded = document.getElementById("adminOrdersExpanded");
    const btn      = document.getElementById("seeAllOrdersBtn");
    allOrdersVisible = !allOrdersVisible;
    if (expanded) expanded.style.display = allOrdersVisible ? "block" : "none";
    if (btn) btn.innerHTML = allOrdersVisible
        ? `<i class="fa-solid fa-chevron-up"></i> Show Less`
        : `<i class="fa-solid fa-chevron-down"></i> See All Orders`;
}

function updateOrderStatus(id, orderId, userName, mobile, status) {
    fetch(API + `/orders/${id}/status`, {
        method:  "PUT",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ status })
    })
    .then(r => r.json())
    .then(() => {
        showToast(`Status updated: ${status}`);
        // Send WhatsApp to customer
        if (mobile) {
            const msg = `Hi ${userName}! Your *PS STORE* order *${orderId}* has been updated.\n\n*Status: ${status}*\n\n${status === "Out for Delivery" ? "Your order is on the way! 🚚" : status === "Delivered" ? "Order delivered! Thank you for shopping with us 🙏" : status === "Accepted" ? "Your order has been accepted! We are preparing it 📦" : status === "Packed" ? "Your order is packed and ready for delivery! 📦" : "Your order has been received!"}\n\nThank you for shopping with PS STORE Jodhpur! 🛒\npsstorelive.in`;
            window.open(`https://wa.me/91${mobile}?text=${encodeURIComponent(msg)}`, "_blank");
        }
        loadAdminOrders();
    })
    .catch(() => showToast("Failed to update status"));
}

// ── Admin Inventory ────────────────────
function renderAdminInventory(products) {
    products = products || allProducts;
    const container = document.getElementById("adminInventoryGrid");
    if (!container) return;

    if (!products.length) {
        container.innerHTML = `<p style="color:#999;text-align:center;padding:20px;">No products found.</p>`;
        return;
    }

    let html = "";
    products.forEach(p => {
        const finalPrice = p.discount
            ? Math.round(p.price - (p.price * p.discount / 100))
            : p.price;
        html += `
        <div class="cart-item">
            <img src="${productImg(p)}" onerror="this.src='images/default.png'" alt="${p.name}">
            <div class="cart-details">
                <h4>${p.name}</h4>
                <p>${p.category} | Stock: ${p.stock}</p>
                <p>₹${finalPrice} ${p.discount ? `<del>₹${p.price}</del> <b style="color:#0c831f;">${p.discount}% OFF</b>` : ""}</p>
            </div>
            <button onclick="populateEditForm('${p._id}')" class="remove-btn" style="background:#e8f5e9;color:#0c831f;margin-right:6px;">
                <i class="fa-solid fa-pen"></i>
            </button>
            <button onclick="deleteProduct('${p._id}')" class="remove-btn">
                <i class="fa-solid fa-trash"></i>
            </button>
        </div>`;
    });
    container.innerHTML = html;
}

function populateEditForm(id) {
    const p = allProducts.find(x => x._id === id);
    if (!p) return;
    editProductId = id;

    document.getElementById("pName").value     = p.name;
    document.getElementById("pCategory").value = p.category;
    document.getElementById("pPrice").value    = p.price;
    document.getElementById("pDiscount").value = p.discount;
    document.getElementById("pStock").value    = p.stock;
    document.getElementById("pIdentity").value = p.image;

    document.getElementById("saveProductBtn").innerHTML = `<i class="fa-solid fa-floppy-disk"></i> Update Product`;
    document.getElementById("formTitle").innerHTML      = `<i class="fa-solid fa-pen"></i> Edit Product`;
    document.getElementById("cancelEditBtn").style.display = "block";

    window.scrollTo({ top: 0, behavior: "smooth" });
}

function saveProductAction() {
    const variantRows = document.querySelectorAll(".variant-row-input");
    const variants = [];
    variantRows.forEach(row => {
        const unit  = row.querySelector(".v-unit").value.trim();
        const price = parseFloat(row.querySelector(".v-price").value);
        const stock = parseInt(row.querySelector(".v-stock").value) || 0;
        if (unit && price) variants.push({ unit, price, stock });
    });

    const payload = {
        name:     document.getElementById("pName").value.trim(),
        category: document.getElementById("pCategory").value,
        price:    parseFloat(document.getElementById("pPrice").value) || 0,
        discount: parseFloat(document.getElementById("pDiscount").value) || 0,
        stock:    parseInt(document.getElementById("pStock").value) || 0,
        image:    document.getElementById("pIdentity").value.trim(),
        unit:     (document.getElementById("pUnit") ? document.getElementById("pUnit").value.trim() : ""),
        variants
    };

    if (!payload.name || !payload.price) { showToast("Name and Price are required"); return; }

    const url    = editProductId ? `/products/${editProductId}` : "/products";
    const method = editProductId ? "PUT" : "POST";

    fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
        .then(r => r.json())
        .then(() => {
            showToast(editProductId ? "Product updated ✅" : "Product added ✅");
            resetProductForm();
            loadAllData();
        })
        .catch(() => showToast("Failed to save product"));
}

function resetProductForm() {
    editProductId = null;
    ["pName","pPrice","pStock","pIdentity","pUnit"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = "";
    });
    document.getElementById("pCategory").value = "";
    document.getElementById("pDiscount").value = "0";
    document.getElementById("variantRows").innerHTML = "";
    document.getElementById("saveProductBtn").innerHTML = `<i class="fa-solid fa-floppy-disk"></i> Save to Database`;
    document.getElementById("formTitle").innerHTML      = `<i class="fa-solid fa-plus-circle"></i> Add New Product`;
    document.getElementById("cancelEditBtn").style.display = "none";
}

function deleteProduct(id) {
    if (!confirm("Delete this product?")) return;
    fetch(API + `/products/${id}`, { method: "DELETE" })
        .then(r => r.json())
        .then(() => { showToast("Product deleted"); loadAllData(); })
        .catch(() => showToast("Failed to delete"));
}

// ─────────────────────────────────────────
//  BACK-BUTTON HISTORY LAYER (app/PWA me proper back)
//  Page ya modal khulne par ek history entry ban jaati hai,
//  back dabane par modal band / pichla page khulta hai, app bahar nahi jaati.
// ─────────────────────────────────────────
(function () {
    let currentPage = "home";

    // switchPage ko wrap karo — page change par history push
    const originalSwitchPage = switchPage;
    switchPage = function (pageId, element) {
        if (pageId !== currentPage) {
            try { history.pushState({ page: pageId }, "", location.pathname + "#" + pageId); } catch (e) {}
            currentPage = pageId;
        }
        originalSwitchPage(pageId, element);
    };

    // Modal/open-overlay functions ko wrap karo — khulne par history push
    const modalOpeners = [
        "openProductDetail", "openGoogleLogin", "openLocationModal",
        "openSettings", "openAboutModal", "openHelpSupport",
        "showPrivacyPolicy", "openNotifications", "openWishlist", "showMyOrders"
    ];
    modalOpeners.forEach(name => {
        if (typeof window[name] === "function") {
            const orig = window[name];
            window[name] = function () {
                try { history.pushState({ page: currentPage, overlay: name }, "", location.pathname + "#" + name); } catch (e) {}
                return orig.apply(this, arguments);
            };
        }
    });

    // Back dabane par: pehle khula modal band karo, warna history ke page par jao
    const OVERLAY_IDS = [
        "productDetailModal", "googleLoginModal", "locationModal",
        "settingsModal", "privacyModal", "aboutModal", "helpModal",
        "adminAuthModal", "notifPanel", "wishlistModal"
    ];
    window.addEventListener("popstate", function () {
        let closedOverlay = false;
        OVERLAY_IDS.forEach(id => {
            const el = document.getElementById(id);
            if (el && el.style.display !== "none") { el.style.display = "none"; closedOverlay = true; }
        });
        if (closedOverlay) return;

        const st = (history.state && history.state.page) ? history.state.page : "home";
        currentPage = st;
        originalSwitchPage(st, null);
        const activeMap = { home: 0, category: 1, cart: 2, orders: 3, wishlist: 4, admin: 5 };
        const idx = activeMap[st];
        const items = document.querySelectorAll(".nav-item");
        items.forEach(n => n.classList.remove("active"));
        if (idx !== undefined && items[idx]) items[idx].classList.add("active");
    });
})();

// Image helper — filename bhi, direct https URL bhi chale
function productImg(p) {
    if (!p || !p.image) return "images/default.png";
    return /^https?:\/\//i.test(p.image) ? p.image : "images/" + p.image;
}

// ─────────────────────────────────────────
//  GOOGLE AUTH
// ─────────────────────────────────────────
const GOOGLE_CLIENT_ID = "217168067871-t4bhfqeqmin2klhgrt6p2h0c9ajfq7qh.apps.googleusercontent.com";

function openGoogleLogin()  { document.getElementById("googleLoginModal").style.display = "flex"; }
function closeGoogleLogin() { document.getElementById("googleLoginModal").style.display = "none"; }

function startGoogleOAuth() {
    const redirectUri = window.location.origin;
    const scope       = "openid email profile";
    const url = `https://accounts.google.com/o/oauth2/v2/auth` +
        `?client_id=${GOOGLE_CLIENT_ID}` +
        `&redirect_uri=${encodeURIComponent(redirectUri)}` +
        `&response_type=token` +
        `&scope=${encodeURIComponent(scope)}` +
        `&prompt=select_account`;

    const popup = window.open(url, "googleLogin", "width=500,height=600,left=200,top=100");

    // Fallback: popup blocker ne window.block ki to same tab me redirect kar do
    if (!popup) {
        showToast("Popup blocked — Google login isi page par khulega.");
        setTimeout(() => { window.location.href = url; }, 800);
        return;
    }

    const timer = setInterval(() => {
        try {
            if (!popup || popup.closed) {
                clearInterval(timer);
                showToast("Login window band ho gayi. Dobra try karo.");
                return;
            }
            const popupUrl = popup.location.href;
            if (popupUrl.includes(window.location.origin)) {
                const hash   = new URL(popupUrl).hash.substring(1);
                const params = new URLSearchParams(hash);
                const token  = params.get("access_token");
                if (token) {
                    clearInterval(timer);
                    popup.close();
                    fetchGoogleProfile(token);
                }
            }
        } catch (e) { /* cross-origin, ignore */ }
    }, 500);
}

async function fetchGoogleProfile(accessToken) {
    try {
        const res  = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        const data = await res.json();
        const user = { uid: data.sub, name: data.name, email: data.email, picture: data.picture };
        localStorage.setItem("psUser", JSON.stringify(user));
        updateUserUI();
        closeGoogleLogin();
        showToast(`Welcome, ${user.name}! ✅`);
        setTimeout(initPushNotifications, 1000);

        // Sync to DB
        fetch(API + "/users/sync", {
            method:  "POST",
            headers: { "Content-Type": "application/json" },
            body:    JSON.stringify(user)
        }).catch(() => {});
    } catch (e) {
        showToast("Login failed. Try again.");
    }
}

// Login complete karna jab Google wapas hash me access_token laaye (popup ya redirect dono cases)
function completeGoogleLoginFromHash() {
    const h = window.location.hash || "";
    if (!h.includes("access_token=")) return;
    const params = new URLSearchParams(h.substring(1));
    const token  = params.get("access_token");
    // Hash hata do taaki URL saaf rahe aur dobara process na ho
    try { window.history.replaceState(null, "", window.location.pathname + window.location.search); } catch (e) {}
    if (token) fetchGoogleProfile(token);
}
completeGoogleLoginFromHash();

// Legacy GIS callback (kept for backward compat)
function handleGoogleCredential(response) {
    try {
        const data = JSON.parse(atob(response.credential.split(".")[1]));
        const user = { uid: data.sub, name: data.name, email: data.email, picture: data.picture };
        localStorage.setItem("psUser", JSON.stringify(user));
        updateUserUI();
        closeGoogleLogin();
        showToast(`Welcome, ${user.name}! ✅`);
        fetch(API + "/users/sync", {
            method:  "POST",
            headers: { "Content-Type": "application/json" },
            body:    JSON.stringify(user)
        }).catch(() => {});
    } catch(e) { showToast("Login failed."); }
}

function updateUserUI() {
    const user        = getUser();
    const guestEl     = document.getElementById("profileGuest");
    const userEl      = document.getElementById("profileUser");
    if (!guestEl || !userEl) return;

    // Default silhouette avatar
    const defaultAvatar = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ccircle cx='50' cy='50' r='50' fill='%23e0e0e0'/%3E%3Ccircle cx='50' cy='38' r='18' fill='%23bdbdbd'/%3E%3Cellipse cx='50' cy='85' rx='30' ry='22' fill='%23bdbdbd'/%3E%3C/svg%3E";

    if (user) {
        guestEl.style.display = "none";
        userEl.style.display  = "block";
        setEl("pmName",  user.name  || "User");
        setEl("pmEmail", user.email || "");
        const avatar = user.picture || defaultAvatar;
        const pmAvatar = document.getElementById("pmAvatar");
        const profileAvatar = document.getElementById("profileAvatar");
        if (pmAvatar) pmAvatar.src = avatar;
        if (profileAvatar) profileAvatar.src = avatar;
    } else {
        guestEl.style.display = "block";
        userEl.style.display  = "none";
        const profileAvatar = document.getElementById("profileAvatar");
        if (profileAvatar) profileAvatar.src = defaultAvatar;
    }
}

function signOutUser() {
    localStorage.removeItem("psUser");
    location.reload();
}

function getUser() {
    try { return JSON.parse(localStorage.getItem("psUser")) || null; }
    catch { return null; }
}

function openWishlist() {
    showToast("Wishlist coming soon!");
}

// ─────────────────────────────────────────
//  PROFILE MENU
// ─────────────────────────────────────────
function toggleProfileMenu() {
    document.getElementById("profileMenu").classList.toggle("open");
}
document.addEventListener("click", e => {
    const menu = document.getElementById("profileMenu");
    const btn  = document.getElementById("profileBtn");
    if (menu && btn && !menu.contains(e.target) && !btn.contains(e.target)) {
        menu.classList.remove("open");
    }
});

// ─────────────────────────────────────────
//  PAGE NAVIGATION
// ─────────────────────────────────────────
const PAGES = ["home","category","cart","checkout","orders","wishlist","admin"];

function switchPage(pageId, element) {
    PAGES.forEach(id => {
        const el = document.getElementById(id + "-view");
        if (el) el.style.display = "none";
    });

    const target = document.getElementById(pageId + "-view");
    if (target) target.style.display = "block";

    // Show footer only on home page
    const footer = document.getElementById("siteFooter");
    if (footer) footer.style.display = pageId === "home" ? "block" : "none";

    // Scroll to top on every page switch
    window.scrollTo({ top: 0, behavior: "instant" });

    if (element) {
        document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));
        element.classList.add("active");
    }

    if (pageId === "admin" && isAdminAuth) {
        renderAdminInventory();
        loadAdminOrders();
    }
    if (pageId === "cart") updateCartUI();
}

// ─────────────────────────────────────────
//  BANNER SLIDER
// ─────────────────────────────────────────
let currentSlide = 0;
const TOTAL_SLIDES = 3;

function startBannerRotation() {
    setInterval(() => {
        currentSlide = (currentSlide + 1) % TOTAL_SLIDES;
        goToSlide(currentSlide);
    }, 4000);
}

function goToSlide(index) {
    currentSlide = index;
    const track = document.getElementById("bannerTrack");
    if (track) track.style.transform = `translateX(-${index * 100}%)`;
    document.querySelectorAll(".dot").forEach((d, i) => {
        d.classList.toggle("active", i === index);
    });
}

function filterAndGo(category, el) {
    // Update active chip on home page if clicked from chips
    if (el) {
        document.querySelectorAll(".cat-chip")
            .forEach(c => c.classList.remove("active-chip"));
        el.classList.add("active-chip");
    }
    switchPage("category", document.querySelectorAll(".nav-item")[1]);
    setTimeout(() => filterCategory(category), 100);
}

// ─────────────────────────────────────────
//  TOAST
// ─────────────────────────────────────────
function showToast(msg) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 2500);
}

// ─────────────────────────────────────────
//  PWA
// ─────────────────────────────────────────
// Service Worker disabled — causes caching issues
// if ("serviceWorker" in navigator) {
//     window.addEventListener("load", () => {
//         navigator.serviceWorker.register("/sw.js").catch(() => {});
//     });
// }

window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault();
    deferredPWAPrompt = e;
    const btn = document.getElementById("pwaInstallBtn");
    if (btn) btn.style.display = "flex";
});

window.addEventListener("appinstalled", () => {
    deferredPWAPrompt = null;
    const btn = document.getElementById("pwaInstallBtn");
    if (btn) btn.style.display = "none";
    showToast("PS STORE app installed! 🎉");
});

function installPWA() {
    if (!deferredPWAPrompt) {
        showToast("Open in browser to install app");
        return;
    }
    deferredPWAPrompt.prompt();
    deferredPWAPrompt.userChoice.then(choice => {
        if (choice.outcome === "accepted") showToast("Installing PS STORE app... 🚀");
        deferredPWAPrompt = null;
    });
}

// ─────────────────────────────────────────
//  SKELETON LOADING
// ─────────────────────────────────────────
function renderSkeleton(targetId, count = 6) {
    const el = document.getElementById(targetId);
    if (!el) return;
    let html = "";
    for (let i = 0; i < count; i++) {
        html += `
        <div class="card skeleton-card">
            <div class="skel skel-img"></div>
            <div class="skel skel-title"></div>
            <div class="skel skel-price"></div>
            <div class="skel skel-btn"></div>
        </div>`;
    }
    el.innerHTML = html;
}

// ─────────────────────────────────────────
//  SORT PRODUCTS
// ─────────────────────────────────────────
function sortProducts(type, el) {
    document.querySelectorAll(".sort-btn").forEach(b => b.classList.remove("active-sort"));
    if (el) el.classList.add("active-sort");

    let sorted = [...allProducts];
    if (type === "discount") sorted = sorted.sort((a, b) => (b.discount || 0) - (a.discount || 0));
    else if (type === "low")  sorted = sorted.sort((a, b) => {
        const pa = a.discount ? Math.round(a.price - a.price * a.discount / 100) : a.price;
        const pb = b.discount ? Math.round(b.price - b.price * b.discount / 100) : b.price;
        return pa - pb;
    });
    else if (type === "high") sorted = sorted.sort((a, b) => {
        const pa = a.discount ? Math.round(a.price - a.price * a.discount / 100) : a.price;
        const pb = b.discount ? Math.round(b.price - b.price * b.discount / 100) : b.price;
        return pb - pa;
    });
    else sorted = sorted.filter(p => p.discount > 0);

    renderProducts(sorted, "productList");
}

// ─────────────────────────────────────────
//  WISHLIST
// ─────────────────────────────────────────
function loadWishlist() {
    const user = getUser();
    if (user) {
        fetch(API + `/users/${user.email}`)
            .then(r => r.json())
            .then(data => { wishlist = data.wishlist || []; })
            .catch(() => {});
    } else {
        wishlist = JSON.parse(localStorage.getItem("psWishlist") || "[]");
    }
}

function toggleWishlist(productId, btn) {
    const idx = wishlist.indexOf(productId);
    if (idx === -1) {
        wishlist.push(productId);
        if (btn) { btn.style.color = "#e53935"; btn.innerHTML = `<i class="fa-solid fa-heart"></i>`; }
        showToast("Added to Wishlist ❤️");
    } else {
        wishlist.splice(idx, 1);
        if (btn) { btn.style.color = "#ccc"; btn.innerHTML = `<i class="fa-regular fa-heart"></i>`; }
        showToast("Removed from Wishlist");
    }

    const user = getUser();
    if (user) {
        fetch(API + `/users/${user.email}/wishlist`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ wishlist })
        }).catch(() => {});
    } else {
        localStorage.setItem("psWishlist", JSON.stringify(wishlist));
    }
}

function openWishlist() {
    document.getElementById("profileMenu").classList.remove("open");
    switchPage("wishlist");
    const wishlistProducts = allProducts.filter(p => wishlist.includes(p._id));
    const grid = document.getElementById("wishlistGrid");
    if (!wishlistProducts.length) {
        grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:40px;color:#999;">
            <div style="font-size:50px;margin-bottom:12px;">❤️</div>
            <p>Your wishlist is empty</p>
            <button class="checkout-btn" style="max-width:200px;margin-top:16px;" onclick="switchPage('home',document.querySelector('.nav-item'))">Shop Now</button>
        </div>`;
        return;
    }
    renderProducts(wishlistProducts, "wishlistGrid");
}

// ─────────────────────────────────────────
//  BUY NOW
// ─────────────────────────────────────────
function buyNow(id, name, price, originalPrice, image, discount) {
    const user = getUser();
    if (!user) { openGoogleLogin(); return; }

    cart = [{ id, name, price, originalPrice, image, discount, qty: 1 }];
    updateCartUI();
    showCheckoutPage();
}

// ─────────────────────────────────────────
//  ADMIN DASHBOARD STATS
// ─────────────────────────────────────────
function loadAdminStats(orders) {
    const today = new Date().toDateString();
    const todayOrders = orders.filter(o => new Date(o.createdAt).toDateString() === today);
    const revenue     = todayOrders.reduce((s, o) => s + (o.grandTotal || 0), 0);
    const lowStock    = allProducts.filter(p => p.stock <= 5).length;

    setEl("statTodayOrders", todayOrders.length);
    setEl("statRevenue",     `Rs.${revenue}`);
    setEl("statTotalOrders", orders.length);
    setEl("statLowStock",    lowStock > 0 ? `<span style="color:#e53935;">${lowStock}</span>` : "0");
}

// ─────────────────────────────────────────
//  REORDER
// ─────────────────────────────────────────
function reorder(orderId) {
    const user = getUser();
    if (!user) { openGoogleLogin(); return; }

    fetch(API + `/orders/user/${encodeURIComponent(user.email)}`)
        .then(r => r.json())
        .then(orders => {
            const order = orders.find(o => o.orderId === orderId);
            if (!order || !order.items.length) { showToast("Order not found"); return; }

            cart = order.items.map(i => ({
                id:            i.id || i._id || "",
                name:          i.name,
                price:         i.price,
                originalPrice: i.originalPrice || i.price,
                image:         i.image || "default.png",
                discount:      i.discount || 0,
                qty:           i.qty
            }));
            updateCartUI();
            switchPage("cart", document.querySelectorAll(".nav-item")[2]);
            showToast("Items added to cart! 🛒");
        })
        .catch(() => showToast("Failed to reorder"));
}

// ─────────────────────────────────────────
//  VOICE SEARCH (MIC)
// ─────────────────────────────────────────
function startVoiceSearch() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { showToast("Voice search not supported on this browser"); return; }

    const mic = document.querySelector(".mic-icon");
    if (mic) mic.classList.add("listening");

    const recognition = new SpeechRecognition();
    recognition.lang = "hi-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.start();
    showToast("Listening... Boliye");

    recognition.onresult = (e) => {
        const transcript = e.results[0][0].transcript;
        const input = document.getElementById("searchInput");
        if (input) {
            // Show original Hindi text but search with translation
            input.value = transcript;
            searchProducts();
            showSearchSuggestions(transcript);
        }
        if (mic) mic.classList.remove("listening");
    };

    recognition.onerror = (e) => {
        if (mic) mic.classList.remove("listening");
        if (e.error === "not-allowed") showToast("Mic permission denied. Allow mic in browser.");
        else showToast("Voice search failed. Try again.");
    };

    recognition.onend = () => {
        if (mic) mic.classList.remove("listening");
    };
}

// ─────────────────────────────────────────
//  PRIVACY POLICY & ADMIN HELPERS
// ─────────────────────────────────────────
function showPrivacyPolicy() {
    document.getElementById("privacyModal").style.display = "flex";
}

function openAboutModal() {
    document.getElementById("aboutModal").style.display = "flex";
}

function openHelpSupport() {
    document.getElementById("profileMenu").classList.remove("open");
    document.getElementById("helpModal").style.display = "flex";
}

function toggleFaq(el) {
    el.classList.toggle("open");
}

function scrollToAdminForm() {
    const form = document.getElementById("adminProductForm");
    if (form) form.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ─────────────────────────────────────────
//  SETTINGS
// ─────────────────────────────────────────
function openSettings() {
    document.getElementById("settingsModal").style.display = "flex";
    // Sync toggle states
    const dm = document.getElementById("darkModeToggle");
    if (dm) dm.classList.toggle("on", darkMode);
    const notif = document.getElementById("notifToggle");
    if (notif) notif.classList.toggle("on", Notification.permission === "granted");
}

function toggleDarkMode() {
    darkMode = !darkMode;
    localStorage.setItem("psDark", darkMode ? "1" : "0");
    applyDarkMode(darkMode);
    const dm = document.getElementById("darkModeToggle");
    if (dm) dm.classList.toggle("on", darkMode);
}

function applyDarkMode(on) {
    document.body.classList.toggle("dark-mode", on);
}

function toggleNotifications() {
    if (Notification.permission === "granted") {
        showToast("Notifications already enabled");
    } else {
        Notification.requestPermission().then(p => {
            const notif = document.getElementById("notifToggle");
            if (notif) notif.classList.toggle("on", p === "granted");
            showToast(p === "granted" ? "Notifications enabled!" : "Permission denied");
        });
    }
}

// ─────────────────────────────────────────
//  SMART SEARCH AUTOCOMPLETE
// ─────────────────────────────────────────
function showSearchSuggestions(val) {
    const box = document.getElementById("searchSuggestions");
    if (!box) return;
    const q = val.trim().toLowerCase();
    if (!q || q.length < 1) { box.style.display = "none"; return; }

    const matches = allProducts
        .filter(p => p.name.toLowerCase().includes(q))
        .slice(0, 6);

    if (!matches.length) { box.style.display = "none"; return; }

    box.innerHTML = matches.map(p => {
        const price = p.discount ? Math.round(p.price - p.price * p.discount / 100) : p.price;
        return `<div class="sug-item" onclick="selectSuggestionProduct('${p.name.replace(/'/g,"\\'")}')">
            <img src="${productImg(p)}" onerror="this.src='images/default.png'" alt="">
            <div>
                <div class="sug-name">${p.name}</div>
                <div class="sug-price">Rs.${price}</div>
            </div>
        </div>`;
    }).join("");
    box.style.display = "block";
}

function selectSuggestionProduct(name) {
    const input = document.getElementById("searchInput");
    if (input) { input.value = name; searchProducts(); }
    const box = document.getElementById("searchSuggestions");
    if (box) box.style.display = "none";
}

// ─────────────────────────────────────────
//  BILL PDF
// ─────────────────────────────────────────
function downloadBillPDF(order) {
    // Build bill HTML for PDF
    const items = Array.isArray(order.items)
        ? order.items.map(i => `
            <tr>
                <td>${i.name}${i.unit ? ` (${i.unit})` : ""}</td>
                <td style="text-align:center;">${i.qty}</td>
                <td style="text-align:right;">Rs.${i.price}</td>
                <td style="text-align:right;">Rs.${i.price * i.qty}</td>
            </tr>`).join("")
        : `<tr><td colspan="4">${order.items}</td></tr>`;

    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>Bill - ${order.orderId}</title>
<style>
  body{font-family:Arial,sans-serif;max-width:400px;margin:0 auto;padding:20px;color:#111;}
  .header{text-align:center;border-bottom:2px solid #df4b0b;padding-bottom:12px;margin-bottom:12px;}
  .header h2{margin:0;color:#df4b0b;font-size:20px;}
  .header p{margin:3px 0;font-size:12px;color:#555;}
  .info{font-size:12px;margin-bottom:12px;}
  .info tr td{padding:2px 4px;}
  .info td:first-child{font-weight:700;color:#444;}
  table.items{width:100%;border-collapse:collapse;font-size:12px;margin-bottom:12px;}
  table.items th{background:#df4b0b;color:#fff;padding:7px 6px;text-align:left;}
  table.items th:not(:first-child){text-align:center;}
  table.items th:last-child{text-align:right;}
  table.items td{padding:6px;border-bottom:1px solid #eee;}
  .totals{font-size:13px;border-top:1px dashed #ccc;padding-top:10px;}
  .totals tr td{padding:3px 4px;}
  .totals td:last-child{text-align:right;font-weight:600;}
  .grand{font-size:15px;font-weight:900;color:#df4b0b;border-top:2px solid #df4b0b;padding-top:6px;}
  .footer{text-align:center;margin-top:20px;padding-top:12px;border-top:1px solid #eee;}
  .footer p{font-size:11px;color:#777;margin:3px 0;}
  .computer-bill{font-size:10px;color:#999;text-align:center;margin-top:16px;
    border-top:1px dashed #ddd;padding-top:8px;font-style:italic;}
  @media print{body{padding:0;}}
</style>
</head>
<body>
<div class="header">
  <h2>PS STORE JODHPUR</h2>
  <p>Devi Road, Chandana Bhaker, Jodhpur, Rajasthan 342001</p>
  <p>📞 9784721900 | 🌐 psstorelive.in</p>
  <p>📧 psmegamartmart@gmail.com</p>
</div>

<table class="info">
  <tr><td>Order ID</td><td>: ${order.orderId}</td></tr>
  <tr><td>Date</td><td>: ${new Date(order.createdAt).toLocaleString("en-IN")}</td></tr>
  <tr><td>Customer</td><td>: ${order.userName}</td></tr>
  <tr><td>Mobile</td><td>: ${order.mobile}</td></tr>
  <tr><td>Address</td><td>: ${order.address}</td></tr>
  <tr><td>Payment</td><td>: ${order.paymentMethod || "COD"}</td></tr>
  <tr><td>Status</td><td>: ${order.status}</td></tr>
</table>

<table class="items">
  <thead>
    <tr>
      <th>Item</th>
      <th style="text-align:center;">Qty</th>
      <th style="text-align:right;">Price</th>
      <th style="text-align:right;">Amount</th>
    </tr>
  </thead>
  <tbody>${items}</tbody>
</table>

<table class="totals" width="100%">
  <tr><td>Items Total</td><td>Rs.${order.total}</td></tr>
  ${order.productDiscount > 0 ? `<tr><td>Product Discount</td><td>- Rs.${order.productDiscount}</td></tr>` : ""}
  ${order.couponDiscount > 0 ? `<tr><td>Coupon (${order.couponCode})</td><td>- Rs.${order.couponDiscount}</td></tr>` : ""}
  <tr><td>Delivery Charge</td><td>Rs.${order.deliveryCharge || 0}</td></tr>
  <tr class="grand"><td><b>GRAND TOTAL</b></td><td><b>Rs.${order.grandTotal}</b></td></tr>
</table>

<div class="footer">
  <p>Thank you for shopping with <b>PS STORE Jodhpur!</b></p>
  <p>Visit us again at <b>psstorelive.in</b></p>
  <p>🛒 Ghar Ki Zaroorat, Ghar Ke Dwar Tak!</p>
</div>

<div class="computer-bill">
  This is a computer generated bill and does not require a signature.
</div>
</body>
</html>`;

    // Open in new window and trigger print/save as PDF
    const win = window.open("", "_blank", "width=480,height=700");
    if (win) {
        win.document.write(html);
        win.document.close();
        win.onload = () => {
            win.print();
        };
    }
    showToast("Bill opened — Save as PDF!");
}

// ─────────────────────────────────────────
//  GOOGLE ANALYTICS TRACKER
// ─────────────────────────────────────────
function trackEvent(action, category, label) {
    if (typeof gtag !== "undefined") {
        gtag("event", action, { event_category: category, event_label: label });
    }
}

// ─────────────────────────────────────────
//  KEEP SERVER WARM — ping every 4 minutes
// ─────────────────────────────────────────
setInterval(() => {
    fetch(API + "/test").catch(() => {});
}, 4 * 60 * 1000);

// ─────────────────────────────────────────
//  VARIANT ADMIN HELPERS
// ─────────────────────────────────────────
function addVariantRow(unit = "", price = "", stock = "") {
    const container = document.getElementById("variantRows");
    if (!container) return;
    const div = document.createElement("div");
    div.className = "variant-row-input";
    div.style.cssText = "display:flex;gap:8px;align-items:center;";
    div.innerHTML = `
        <input type="text" class="v-unit" placeholder="Unit e.g. 500ml" value="${unit}"
            style="flex:1.5;padding:10px;border:1.5px solid #e5e7eb;border-radius:8px;font-size:13px;">
        <input type="number" class="v-price" placeholder="Price" value="${price}"
            style="flex:1;padding:10px;border:1.5px solid #e5e7eb;border-radius:8px;font-size:13px;">
        <input type="number" class="v-stock" placeholder="Stock" value="${stock}"
            style="flex:1;padding:10px;border:1.5px solid #e5e7eb;border-radius:8px;font-size:13px;">
        <button type="button" onclick="this.parentElement.remove()"
            style="background:#ffebee;color:#e53935;border:none;padding:10px 12px;border-radius:8px;cursor:pointer;font-size:14px;font-weight:700;">✕</button>
    `;
    container.appendChild(div);
}

// populateEditForm — load variants
const _origPopulateEditForm = populateEditForm;
function populateEditForm(id) {
    const p = allProducts.find(x => x._id === id);
    if (!p) return;
    editProductId = id;

    document.getElementById("pName").value     = p.name;
    document.getElementById("pCategory").value = p.category;
    document.getElementById("pPrice").value    = p.price;
    document.getElementById("pDiscount").value = p.discount;
    document.getElementById("pStock").value    = p.stock;
    document.getElementById("pIdentity").value = p.image;
    const unitEl = document.getElementById("pUnit");
    if (unitEl) unitEl.value = p.unit || "";

    // Load variants
    const variantRows = document.getElementById("variantRows");
    if (variantRows) {
        variantRows.innerHTML = "";
        if (p.variants && p.variants.length) {
            p.variants.forEach(v => addVariantRow(v.unit, v.price, v.stock));
        }
    }

    document.getElementById("saveProductBtn").innerHTML = `<i class="fa-solid fa-floppy-disk"></i> Update Product`;
    document.getElementById("formTitle").innerHTML      = `<i class="fa-solid fa-pen"></i> Edit Product`;
    document.getElementById("cancelEditBtn").style.display = "block";
    window.scrollTo({ top: 0, behavior: "smooth" });
}

// ─────────────────────────────────────────
//  PRODUCT DETAIL — Blinkit style
// ─────────────────────────────────────────
let pdProduct      = null;
let pdVariantIdx   = 0;
let pdQtyVal       = 1;

function openProductDetail(productId) {
    const p = allProducts.find(x => x._id === productId);
    if (!p) return;
    pdProduct    = p;
    pdVariantIdx = 0;
    pdQtyVal     = 1;

    // Image
    document.getElementById("pdImage").src = productImg(p);
    document.getElementById("pdImage").onerror = function(){ this.src = "images/default.png"; };

    // Category + Name
    document.getElementById("pdCategory").textContent = p.category || "";
    document.getElementById("pdName").textContent     = p.name;

    // Discount badge
    const offerEl = document.getElementById("pdOffer");
    if (p.discount) {
        offerEl.textContent     = `${p.discount}% OFF`;
        offerEl.style.display   = "block";
    } else {
        offerEl.style.display   = "none";
    }

    // Variants
    const hasVariants = p.variants && p.variants.length > 0;
    const variantsEl  = document.getElementById("pdVariants");
    const unitLabel   = document.getElementById("pdUnitLabel");

    if (hasVariants) {
        unitLabel.style.display = "block";
        variantsEl.innerHTML = p.variants.map((v, i) => `
            <button class="pd-variant-btn ${i === 0 ? "pd-variant-active" : ""}"
                onclick="selectPdVariant(${i}, this)">
                <span class="pdv-unit">${v.unit}</span>
                <span class="pdv-price">Rs.${v.price}</span>
            </button>`).join("");
    } else {
        unitLabel.style.display = "none";
        variantsEl.innerHTML    = p.unit
            ? `<span class="pd-single-unit">${p.unit}</span>`
            : "";
    }

    updatePdPrice();
    document.getElementById("pdQty").textContent = 1;
    document.getElementById("productDetailModal").style.display = "flex";
    document.body.style.overflow = "hidden";
}

function selectPdVariant(idx, btn) {
    pdVariantIdx = idx;
    pdQtyVal     = 1;
    document.getElementById("pdQty").textContent = 1;
    document.querySelectorAll(".pd-variant-btn").forEach(b => b.classList.remove("pd-variant-active"));
    if (btn) btn.classList.add("pd-variant-active");
    updatePdPrice();
}

function updatePdPrice() {
    if (!pdProduct) return;
    const hasVariants = pdProduct.variants && pdProduct.variants.length > 0;
    let price, mrp, stock;

    if (hasVariants) {
        const v = pdProduct.variants[pdVariantIdx];
        price   = v.price;
        mrp     = null;
        stock   = v.stock;
    } else {
        price = pdProduct.discount
            ? Math.round(pdProduct.price - pdProduct.price * pdProduct.discount / 100)
            : pdProduct.price;
        mrp   = pdProduct.discount ? pdProduct.price : null;
        stock = pdProduct.stock;
    }

    document.getElementById("pdPrice").textContent = `Rs.${price}`;

    const mrpEl  = document.getElementById("pdMrp");
    const saveEl = document.getElementById("pdSave");
    if (mrp) {
        mrpEl.textContent    = `Rs.${mrp}`;
        mrpEl.style.display  = "inline";
        saveEl.textContent   = `Save Rs.${mrp - price}`;
        saveEl.style.display = "inline";
    } else {
        mrpEl.style.display  = "none";
        saveEl.style.display = "none";
    }

    const stockEl = document.getElementById("pdStock");
    if (stock <= 0) {
        stockEl.textContent   = "Out of Stock";
        stockEl.style.color   = "#e53935";
        document.getElementById("pdAddBtn").disabled = true;
    } else if (stock <= 5) {
        stockEl.textContent   = `Only ${stock} left!`;
        stockEl.style.color   = "#e53935";
        document.getElementById("pdAddBtn").disabled = false;
    } else {
        stockEl.textContent   = `In Stock`;
        stockEl.style.color   = "#0c831f";
        document.getElementById("pdAddBtn").disabled = false;
    }
}

function changePdQty(delta) {
    pdQtyVal = Math.max(1, pdQtyVal + delta);
    document.getElementById("pdQty").textContent = pdQtyVal;
}

function addFromDetail() {
    if (!pdProduct) return;
    const hasVariants = pdProduct.variants && pdProduct.variants.length > 0;
    const v     = hasVariants ? pdProduct.variants[pdVariantIdx] : null;
    const price = v ? v.price : (pdProduct.discount ? Math.round(pdProduct.price - pdProduct.price * pdProduct.discount / 100) : pdProduct.price);
    const unit  = v ? v.unit : (pdProduct.unit || "");
    const name  = unit ? `${pdProduct.name} (${unit})` : pdProduct.name;

    const existing = cart.find(i => i.id === pdProduct._id && i.unit === unit);
    if (existing) {
        existing.qty += pdQtyVal;
    } else {
        cart.push({
            id:            pdProduct._id,
            name,
            price,
            originalPrice: price,
            image:         pdProduct.image,
            discount:      pdProduct.discount || 0,
            unit,
            qty:           pdQtyVal
        });
    }
    updateCartUI();
    showToast(`${pdProduct.name} added to cart 🛒`);
    closeProductDetail();
}

function quickAdd(productId) {
    const p = allProducts.find(x => x._id === productId);
    if (!p) return;
    const hasVariants = p.variants && p.variants.length > 0;
    // If variants exist, open detail modal to pick unit
    if (hasVariants && p.variants.length > 1) {
        openProductDetail(productId);
        return;
    }
    const v     = hasVariants ? p.variants[0] : null;
    const price = v ? v.price : (p.discount ? Math.round(p.price - p.price * p.discount / 100) : p.price);
    const unit  = v ? v.unit : (p.unit || "");
    const name  = unit ? `${p.name} (${unit})` : p.name;

    const existing = cart.find(i => i.id === p._id && i.unit === unit);
    if (existing) existing.qty++;
    else cart.push({ id:p._id, name, price, originalPrice:price, image:p.image, discount:p.discount||0, unit, qty:1 });

    updateCartUI();
    showToast(`${p.name} added! 🛒`);
}

function closeProductDetail(e) {
    if (e && e.target !== document.getElementById("productDetailModal")) return;
    document.getElementById("productDetailModal").style.display = "none";
    document.body.style.overflow = "";
    pdProduct = null;
}

// ─────────────────────────────────────────
//  STORE OPEN/CLOSED STATUS
// ─────────────────────────────────────────
const STORE_OPEN_HOUR  = 8;   // 8 AM
const STORE_CLOSE_HOUR = 22;  // 10 PM

function checkStoreStatus() {
    const now  = new Date();
    const hour = now.getHours();
    const banner = document.getElementById("storeStatusBanner");
    if (!banner) return;

    const isOpen = hour >= STORE_OPEN_HOUR && hour < STORE_CLOSE_HOUR;

    if (!isOpen) {
        banner.style.display = "block";
        const opensAt = hour >= STORE_CLOSE_HOUR
            ? "tomorrow at 8:00 AM"
            : "today at 8:00 AM";
        banner.innerHTML = `
        <div class="store-closed-banner">
            <span class="store-closed-icon">🔴</span>
            <div>
                <b>PS STORE is currently closed</b>
                <p>We open ${opensAt} — You can still browse & place orders</p>
            </div>
        </div>`;
    } else {
        // Show open status with closing time
        const hoursLeft = STORE_CLOSE_HOUR - hour;
        if (hoursLeft <= 1) {
            banner.style.display = "block";
            banner.innerHTML = `
            <div class="store-closing-banner">
                <span>⚠️</span>
                <span>PS STORE closes in less than 1 hour — Order now!</span>
            </div>`;
        } else {
            banner.style.display = "none";
        }
    }
}

// ─────────────────────────────────────────
//  SOCIAL PROOF — "X people ordered today"
// ─────────────────────────────────────────
function updateSocialProof() {
    const el = document.getElementById("socialProofText");
    if (!el) return;

    // Get today's order count from API
    fetch(API + "/orders")
        .then(r => r.json())
        .then(orders => {
            const today = new Date().toDateString();
            const todayCount = orders.filter(o =>
                new Date(o.createdAt).toDateString() === today
            ).length;

            // Add realistic base number for social proof
            const displayCount = todayCount + Math.floor(Math.random() * 20) + 85;
            const viewing      = Math.floor(Math.random() * 8) + 3;

            el.textContent = `${displayCount} people ordered today • ${viewing} people viewing now`;
        })
        .catch(() => {
            const count = Math.floor(Math.random() * 30) + 90;
            el.textContent = `${count} people ordered today`;
        });
}

// Update social proof every 30 seconds
setInterval(updateSocialProof, 30000);

// ─────────────────────────────────────────
//  NOTIFICATION BELL
// ─────────────────────────────────────────
let notifications = JSON.parse(localStorage.getItem("psNotifs") || "[]");

function openNotifications() {
    const modal = document.getElementById("notifModal");
    const list  = document.getElementById("notifList");
    const dot   = document.getElementById("notifDot");
    if (!modal || !list) return;

    // Mark all as read
    notifications.forEach(n => n.read = true);
    localStorage.setItem("psNotifs", JSON.stringify(notifications));
    if (dot) dot.style.display = "none";

    if (!notifications.length) {
        list.innerHTML = `
        <div style="text-align:center;padding:30px 0;">
            <div style="font-size:40px;margin-bottom:10px;">🔔</div>
            <p style="color:#999;font-size:14px;">No notifications yet</p>
            <p style="color:#bbb;font-size:12px;margin-top:4px;">Order status updates will appear here</p>
        </div>`;
    } else {
        list.innerHTML = notifications.slice().reverse().map(n => `
        <div class="notif-item ${n.read ? "" : "notif-unread"}">
            <div class="notif-icon">${n.icon || "📦"}</div>
            <div class="notif-body">
                <p class="notif-title">${n.title}</p>
                <p class="notif-msg">${n.message}</p>
                <p class="notif-time">${new Date(n.time).toLocaleString("en-IN")}</p>
            </div>
        </div>`).join("");
    }

    modal.style.display = "flex";
}

function addNotification(title, message, icon) {
    const n = { title, message, icon: icon || "📦", time: Date.now(), read: false };
    notifications.push(n);
    localStorage.setItem("psNotifs", JSON.stringify(notifications));

    // Show dot on bell
    const dot = document.getElementById("notifDot");
    if (dot) dot.style.display = "block";

    showToast(title);
}

// Call on startup
window.addEventListener("DOMContentLoaded", () => {
    // Check unread notifications
    const unread = notifications.filter(n => !n.read).length;
    const dot    = document.getElementById("notifDot");
    if (dot && unread > 0) dot.style.display = "block";
});

// ─────────────────────────────────────────
//  UPI PAYMENT SYSTEM
// ─────────────────────────────────────────
const UPI_ID   = "prakashgehlot94@axl";  // PhonePe UPI ID
const UPI_NAME = "PS STORE Jodhpur";  // Payee name

function showUpiSection() {
    const sec = document.getElementById("upiSection");
    if (sec) {
        sec.style.display = "block";
        generateUpiQR();
    }
}

function hidUpiSection() {
    const sec = document.getElementById("upiSection");
    if (sec) sec.style.display = "none";
}

function generateUpiQR() {
    // Get current grand total
    const totalEl = document.getElementById("coGrandTotal");
    const amount  = totalEl ? totalEl.textContent.replace(/[^0-9.]/g, "") : "0";

    // Get customer name from form
    const nameEl  = document.getElementById("custName");
    const name    = nameEl ? (nameEl.value.trim() || "Customer") : "Customer";

    // Update amount text
    const amtText = document.getElementById("upiAmountText");
    if (amtText) amtText.textContent = `Amount: Rs.${amount}`;

    // Generate QR using free API
    const upiString = `upi://pay?pa=${UPI_ID}&pn=${encodeURIComponent(UPI_NAME)}&am=${amount}&cu=INR&tn=${encodeURIComponent("PS STORE Order by " + name)}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(upiString)}&bgcolor=ffffff&color=000000&margin=10`;

    const qrImg = document.getElementById("upiQrImg");
    if (qrImg) qrImg.src = qrUrl;

    // Update deep links for UPI apps
    updateUpiDeepLinks(amount, name);
}

function updateUpiDeepLinks(amount, name) {
    const note = encodeURIComponent("PS STORE Order by " + name);
    const base = `pa=${UPI_ID}&pn=${encodeURIComponent(UPI_NAME)}&am=${amount}&cu=INR&tn=${note}`;

    const phonepeBtn = document.getElementById("phonepayBtn");
    const gpayBtn    = document.getElementById("gpayBtn");
    const paytmBtn   = document.getElementById("paytmBtn");

    if (phonepeBtn) phonepeBtn.href = `phonepe://pay?${base}`;
    if (gpayBtn)    gpayBtn.href    = `tez://upi/pay?${base}`;
    if (paytmBtn)   paytmBtn.href   = `paytmmp://upi/pay?${base}`;
}

function openUpiApp(app) {
    // Get current grand total
    const totalEl = document.getElementById("coGrandTotal");
    const amount  = totalEl ? totalEl.textContent.replace(/[^0-9.]/g, "") : "0";
    const nameEl  = document.getElementById("custName");
    const name    = nameEl ? (nameEl.value.trim() || "Customer") : "Customer";
    const note    = encodeURIComponent("PS STORE Order by " + name);
    const base    = `pa=${UPI_ID}&pn=${encodeURIComponent(UPI_NAME)}&am=${amount}&cu=INR&tn=${note}`;

    let url = "";
    if (app === "phonepe") url = `phonepe://pay?${base}`;
    else if (app === "gpay") url = `tez://upi/pay?${base}`;
    else if (app === "paytm") url = `paytmmp://upi/pay?${base}`;
    else url = `upi://pay?${base}`;  // generic UPI

    window.location.href = url;

    // Show txn ID input with reminder after 2 sec
    setTimeout(() => {
        showToast("Payment done? Enter Transaction ID below");
        document.getElementById("txnId")?.scrollIntoView({ behavior: "smooth" });
        document.getElementById("txnId")?.focus();
    }, 2000);
}

function openUpiApp(app) {
    const totalEl = document.getElementById("coGrandTotal");
    const amount  = totalEl ? totalEl.textContent.replace(/[^0-9.]/g, "") : "0";
    const nameEl  = document.getElementById("custName");
    const name    = nameEl ? (nameEl.value.trim() || "Customer") : "Customer";
    const note    = encodeURIComponent("PS STORE Order by " + name);
    const base    = `pa=${UPI_ID}&pn=${encodeURIComponent(UPI_NAME)}&am=${amount}&cu=INR&tn=${note}`;

    let url = "";
    if (app === "phonepe") url = `phonepe://pay?${base}`;
    else if (app === "gpay") url = `tez://upi/pay?${base}`;
    else if (app === "paytm") url = `paytmmp://upi/pay?${base}`;
    else url = `upi://pay?${base}`;

    // Try to open app — if fails, show QR
    const win = window.open(url, "_self");

    // After 2 sec check if payment done
    setTimeout(() => {
        showPaymentConfirmPopup(amount, name);
    }, 2500);
}

// ── PAYMENT CONFIRM/STATUS POPUP ────────
function showPaymentConfirmPopup(amount, name) {
    const modal = document.getElementById("paymentConfirmModal");
    if (!modal) return;

    const amtEl = document.getElementById("pcAmount");
    if (amtEl) amtEl.textContent = `Rs.${amount}`;

    modal.style.display = "flex";
}

function paymentSuccess() {
    const modal = document.getElementById("paymentConfirmModal");
    if (modal) modal.style.display = "none";

    // Get txn ID
    const txnEl = document.getElementById("txnId");
    const txnId = txnEl ? txnEl.value.trim() : "";

    if (!txnId) {
        showPaymentStatusPopup("error", "Please enter Transaction ID", "Transaction ID missing. Enter the ID from your payment app.");
        return;
    }

    // Store txn ID and proceed to place order
    window._txnId = txnId;
    showPaymentStatusPopup("success", "Payment Successful!", `Transaction ID: ${txnId}\nPlacing your order now...`);

    setTimeout(() => {
        const statusModal = document.getElementById("paymentStatusModal");
        if (statusModal) statusModal.style.display = "none";
        placeOrder();
    }, 2000);
}

function paymentFailed() {
    const modal = document.getElementById("paymentConfirmModal");
    if (modal) modal.style.display = "none";

    showPaymentStatusPopup("error", "Payment Failed", "Koi baat nahi! Aap COD (Cash on Delivery) se order place kar sakte hain.");

    // Switch to COD
    setTimeout(() => {
        const codRadio = document.querySelector('input[name="payment"][value="COD"]');
        if (codRadio) {
            codRadio.checked = true;
            hidUpiSection();
        }
        const statusModal = document.getElementById("paymentStatusModal");
        if (statusModal) statusModal.style.display = "none";
    }, 3000);
}

function showPaymentStatusPopup(type, title, message) {
    const modal    = document.getElementById("paymentStatusModal");
    const iconEl   = document.getElementById("psIcon");
    const titleEl  = document.getElementById("psTitle");
    const msgEl    = document.getElementById("psMessage");

    if (!modal) return;

    if (type === "success") {
        iconEl.innerHTML  = `<div class="ps-success-icon">✓</div>`;
        titleEl.textContent = title;
        titleEl.style.color = "#0c831f";
    } else {
        iconEl.innerHTML  = `<div class="ps-error-icon">✗</div>`;
        titleEl.textContent = title;
        titleEl.style.color = "#e53935";
    }
    msgEl.textContent = message;
    modal.style.display = "flex";
}

// Auto-update QR when name is typed
document.addEventListener("DOMContentLoaded", () => {
    const nameInput = document.getElementById("custName");
    if (nameInput) {
        nameInput.addEventListener("input", () => {
            const upiSec = document.getElementById("upiSection");
            if (upiSec && upiSec.style.display !== "none") {
                generateUpiQR();
            }
        });
    }
});

// ─────────────────────────────────────────
//  ONBOARDING (first time only)
// ─────────────────────────────────────────
function checkOnboarding() {
    const done = localStorage.getItem("psOnboarded");
    if (!done) {
        const overlay = document.getElementById("onboardingOverlay");
        if (overlay) overlay.style.display = "block";
    }
}

function nextOnboarding(current) {
    document.getElementById(`ob${current}`).classList.remove("active");
    document.getElementById(`ob${current + 1}`).classList.add("active");
}

function skipOnboarding() {
    const overlay = document.getElementById("onboardingOverlay");
    if (overlay) overlay.style.display = "none";
    localStorage.setItem("psOnboarded", "1");
}

// ─────────────────────────────────────────
//  FIREBASE PUSH NOTIFICATIONS
// ─────────────────────────────────────────
const FIREBASE_VAPID = "BAyB8k_zFCiMaD8zFAmkwklFWMx_UUzaXBq78L3fSuKwHUtsnf6bTOprND_3yEhWvJeSwqMHcKcEh8R-hqyTfJQ";

async function initPushNotifications() {
    const user = getUser();
    if (!user) return;
    if (!("Notification" in window)) return;

    try {
        // Request permission
        const permission = await Notification.requestPermission();
        if (permission !== "granted") return;

        // Register service worker for FCM
        const reg = await navigator.serviceWorker.register("/firebase-sw.js");

        // Import Firebase scripts dynamically
        const { initializeApp } = await import("https://www.gstatic.com/firebasejs/10.7.0/firebase-app.js");
        const { getMessaging, getToken } = await import("https://www.gstatic.com/firebasejs/10.7.0/firebase-messaging.js");

        const firebaseConfig = {
            apiKey: "AIzaSyAL16tFZmWvHoMmmHvD26g_0UJW-BZQrUc",
            authDomain: "ps-store-jodhpur.firebaseapp.com",
            projectId: "ps-store-jodhpur",
            storageBucket: "ps-store-jodhpur.firebasestorage.app",
            messagingSenderId: "66716451867",
            appId: "1:66716451867:web:79382824db9f9556c024be",
            measurementId: "G-ZMD54SS712"
        };

        const app  = initializeApp(firebaseConfig);
        const messaging = getMessaging(app);

        const token = await getToken(messaging, {
            vapidKey: FIREBASE_VAPID,
            serviceWorkerRegistration: reg
        });

        if (token) {
            // Save token to server
            await fetch(API + `/users/${user.email}/fcm-token`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token })
            });
            console.log("✅ FCM Token saved");
        }
    } catch(e) {
        console.log("FCM init:", e.message);
    }
}
