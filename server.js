require("dotenv").config();

// Fix TLS for Node.js v24 — use tlsInsecure in connection options instead of env var

// Force IPv4 DNS — only works in local/VPS, skip on Vercel serverless
try {
    const dns = require("dns");
    dns.setDefaultResultOrder("ipv4first");
    dns.setServers(["8.8.8.8", "8.8.4.4"]);
} catch (e) {}

const express        = require("express");
const cors           = require("cors");
const axios          = require("axios");
const { MongoClient, ObjectId } = require("mongodb");
const path           = require("path");

// ── Firebase Admin Init ────────────────
let firebaseAdmin = null;
try {
    const admin = require("firebase-admin");
    if (!admin.apps.length) {
        let serviceAccount;
        if (process.env.FIREBASE_SERVICE_ACCOUNT) {
            serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
        } else {
            serviceAccount = require("./serviceAccount.json");
        }
        admin.initializeApp({
            credential: admin.credential.cert(serviceAccount)
        });
    }
    firebaseAdmin = admin;
    console.log("✅ Firebase Admin Ready");
} catch(e) {
    console.log("⚠️ Firebase:", e.message);
}

const app = express();
app.use(cors({
    origin: ["https://psstorelive.in", "https://www.psstorelive.in", "https://mini-mart-liard.vercel.app", "https://mini-mart-kcoders.vercel.app", "http://localhost:3000"],
    methods: ["GET","POST","PUT","DELETE"],
    credentials: true
}));
app.use(express.json());
app.use(express.static(path.join(__dirname, "./")));

// ─────────────────────────────────────────
//  MONGODB CONNECTION — Vercel serverless optimized
//  Uses global cache to reuse connection across requests
// ─────────────────────────────────────────
const MONGO_URI = process.env.MONGO_URI;

// Cache client+db on global object — survives between serverless invocations
let cachedClient = global._mongoClient || null;
let cachedDb     = global._mongoDb     || null;

async function connectDB() {
    if (cachedDb) return cachedDb;

    const client = new MongoClient(MONGO_URI, {
        tls:                      true,
        tlsInsecure:              true,
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS:         10000,
        socketTimeoutMS:          30000,
        maxPoolSize:              10,
        minPoolSize:              1
    });

    await client.connect();
    cachedClient        = client;
    cachedDb            = client.db("mini-mrt");
    global._mongoClient = cachedClient;
    global._mongoDb     = cachedDb;
    console.log("✅ MongoDB Connected");
    return cachedDb;
}

// Warm up connection on startup
connectDB().catch(err => console.error("❌ MongoDB Error:", err));

// Helper: get collection
const col = (name) => cachedDb.collection(name);

// ─────────────────────────────────────────
//  STATIC ROUTES (always available)
// ─────────────────────────────────────────
const fs = require("fs");

app.get("/style.css", (req, res) => {
    fs.readFile(path.join(__dirname, "style.css"), "utf8", (err, data) => {
        if (err) return res.status(404).send("Not found");
        res.setHeader("Content-Type", "text/css");
        res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        res.send(data);
    });
});

app.get("/script.js", (req, res) => {
    fs.readFile(path.join(__dirname, "script.js"), "utf8", (err, data) => {
        if (err) return res.status(404).send("Not found");
        res.setHeader("Content-Type", "application/javascript");
        res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        res.send(data);
    });
});

app.get("/firebase-sw.js", (req, res) => {
    res.setHeader("Content-Type", "application/javascript");
    res.sendFile(path.join(__dirname, "firebase-sw.js"));
});

app.get("/favicon.ico", (req, res) => {
    res.setHeader("Content-Type", "image/x-icon");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.sendFile(path.join(__dirname, "favicon.ico"));
});

app.get("/.well-known/assetlinks.json", (req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.json([{
        "relation": ["delegate_permission/common.handle_all_urls"],
        "target": {
            "namespace": "android_app",
            "package_name": "in.psstorelive.app",
            "sha256_cert_fingerprints": [
                "F5:E0:D0:3B:EA:6C:26:FF:06:EF:93:4D:A3:91:46:EF:CC:7D:6C:D4:7A:1B:15:EC:39:44:71:0F:3F:AB:E3:32"
            ]
        }
    }]);
});

app.get("/", (req, res) => {
    const htmlPath = path.join(__dirname, "index.html");
    fs.readFile(htmlPath, "utf8", (err, data) => {
        if (err) return res.status(500).send("Cannot load page");
        res.setHeader("Content-Type", "text/html");
        res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        res.send(data);
    });
});

app.get("/promo-video", (req, res) => {
    const htmlPath = path.join(__dirname, "promo-video.html");
    fs.readFile(htmlPath, "utf8", (err, data) => {
        if (err) return res.status(404).send("Not found");
        res.setHeader("Content-Type", "text/html");
        res.send(data);
    });
});
app.get("/test", async (req, res) => {
    try {
        await connectDB();
        res.json({ success: true, message: "Server Running ✅", dbReady: true });
    } catch(e) {
        res.json({ success: true, message: "Server Running ✅", dbReady: false, error: e.message });
    }
});

// Middleware: ensure DB is ready before any API route
app.use(async (req, res, next) => {
    try {
        await connectDB();
        next();
    } catch (e) {
        res.status(503).json({ message: "Database connection failed: " + e.message });
    }
});

// ─────────────────────────────────────────
//  PUSH NOTIFICATIONS — FCM
// ─────────────────────────────────────────

// Save FCM token for user
app.post("/users/:email/fcm-token", async (req, res) => {
    try {
        const { token } = req.body;
        await col("users").updateOne(
            { email: req.params.email },
            { $set: { fcmToken: token } }
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
});

// Send notification helper
async function sendNotification(token, title, body, data = {}) {
    if (!firebaseAdmin || !token) return;
    try {
        const message = {
            token,
            notification: {
                title: `PS STORE — ${title}`,
                body
            },
            android: {
                notification: {
                    icon: "ic_launcher",
                    color: "#DF4B0B",
                    sound: "default",
                    channelId: "psstore_orders"
                },
                priority: "high"
            },
            webpush: {
                notification: {
                    title: `PS STORE — ${title}`,
                    body,
                    icon: "https://psstorelive.in/images/logo.png",
                    badge: "https://psstorelive.in/images/logo.png"
                },
                fcmOptions: { link: "https://psstorelive.in" }
            },
            data: { ...data, click_action: "https://psstorelive.in" }
        };
        await firebaseAdmin.messaging().send(message);
        console.log("✅ Notification sent:", title);
    } catch(e) {
        console.log("❌ Notification error:", e.message);
    }
}

// Broadcast notification to all users (admin)
app.post("/notifications/broadcast", async (req, res) => {
    try {
        const { title, body } = req.body;
        const users = await col("users").find({ fcmToken: { $exists: true, $ne: "" } }).toArray();
        let sent = 0;
        for (const user of users) {
            await sendNotification(user.fcmToken, title, body);
            sent++;
        }
        res.json({ success: true, sent });
    } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─────────────────────────────────────────
//  USERS
// ─────────────────────────────────────────
app.post("/users/sync", async (req, res) => {
    try {
        const { uid, name, email } = req.body;
        await col("users").updateOne(
            { email },
            { $set: { uid, name, email }, $setOnInsert: { savedAddresses: [], wishlist: [], currentLocation: {} } },
            { upsert: true }
        );
        const user = await col("users").findOne({ email });
        res.json({ success: true, user });
    } catch (e) { res.status(500).json({ message: e.message }); }
});

app.get("/users/:email", async (req, res) => {
    try {
        const user = await col("users").findOne({ email: req.params.email });
        if (!user) return res.status(404).json({ message: "User not found" });
        res.json(user);
    } catch (e) { res.status(500).json({ message: e.message }); }
});

app.put("/users/:email/address", async (req, res) => {
    try {
        await col("users").updateOne(
            { email: req.params.email },
            { $addToSet: { savedAddresses: req.body.address } }
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
});

app.put("/users/:email/location", async (req, res) => {
    try {
        const { location, latitude, longitude } = req.body;
        await col("users").updateOne(
            { email: req.params.email },
            { $set: { currentLocation: { location, latitude, longitude } } }
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
});

app.put("/users/:email/wishlist", async (req, res) => {
    try {
        const { wishlist } = req.body;
        await col("users").updateOne(
            { email: req.params.email },
            { $set: { wishlist } }
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─────────────────────────────────────────
//  PRODUCTS
// ─────────────────────────────────────────
app.get("/products", async (req, res) => {
    try {
        const products = await col("products").find().sort({ createdAt: -1 }).toArray();
        res.json(products);
    } catch (e) { res.status(500).json({ message: e.message }); }
});

app.post("/products", async (req, res) => {
    try {
        const { name, price, stock, image, discount, category, unit, variants } = req.body;
        const result = await col("products").insertOne({
            name, price, stock, image,
            discount: discount || 0,
            category,
            unit: unit || "",
            variants: variants || [],
            createdAt: new Date()
        });
        res.json({ success: true, id: result.insertedId });
    } catch (e) { res.status(500).json({ message: e.message }); }
});

app.post("/products/bulk", async (req, res) => {
    try {
        const rows = Array.isArray(req.body && req.body.products) ? req.body.products : [];
        const valid = rows.filter(r => r && r.name && r.price);
        if (!valid.length) return res.status(400).json({ message: "No valid rows (name and price required)" });

        const existing = await col("products").find({}, { projection: { name: 1 } }).toArray();
        const existingNames = new Set(existing.map(p => String(p.name).trim().toLowerCase()));

        const docs = valid
            .filter(r => !existingNames.has(String(r.name).trim().toLowerCase()))
            .map(r => ({
                name: String(r.name).trim(),
                price: Number(r.price) || 0,
                stock: Number(r.stock) || 0,
                image: r.image || "default.png",
                discount: Number(r.discount) || 0,
                category: r.category || "",
                unit: r.unit || "",
                variants: Array.isArray(r.variants) ? r.variants : [],
                createdAt: new Date()
            }));

        if (docs.length) await col("products").insertMany(docs);
        res.json({ success: true, added: docs.length, skipped: valid.length - docs.length });
    } catch (e) { res.status(500).json({ message: e.message }); }
});

app.put("/products/:id", async (req, res) => {
    try {
        await col("products").updateOne(
            { _id: new ObjectId(req.params.id) },
            { $set: req.body }
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
});

app.delete("/products/:id", async (req, res) => {
    try {
        await col("products").deleteOne({ _id: new ObjectId(req.params.id) });
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─────────────────────────────────────────
//  CATEGORIES
// ─────────────────────────────────────────
app.get("/categories", async (req, res) => {
    try {
        const cats = await col("categories").find().sort({ order: 1 }).toArray();
        res.json(cats);
    } catch (e) { res.status(500).json({ message: e.message }); }
});

app.post("/categories", async (req, res) => {
    try {
        const result = await col("categories").insertOne(req.body);
        res.json({ success: true, id: result.insertedId });
    } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─────────────────────────────────────────
//  COUPONS
// ─────────────────────────────────────────
app.get("/coupons", async (req, res) => {
    try {
        const coupons = await col("coupons").find({ active: true }).toArray();
        res.json(coupons);
    } catch (e) { res.status(500).json({ message: e.message }); }
});

app.post("/coupons/validate", async (req, res) => {
    try {
        const { code, orderTotal } = req.body;
        const coupon = await col("coupons").findOne({ code: code.toUpperCase(), active: true });
        if (!coupon) return res.status(404).json({ success: false, message: "Invalid coupon code" });
        if (orderTotal < (coupon.minOrder || 0)) {
            return res.status(400).json({ success: false, message: `Minimum order ₹${coupon.minOrder} required` });
        }
        const discount = coupon.type === "percent"
            ? Math.round(orderTotal * coupon.value / 100)
            : coupon.value;
        res.json({ success: true, coupon, discount });
    } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─────────────────────────────────────────
//  ORDERS
// ─────────────────────────────────────────
app.post("/orders", async (req, res) => {
    try {
        const {
            orderId, userEmail, userName, mobile,
            items, total, productDiscount, couponDiscount, couponCode,
            deliveryCharge, grandTotal, paymentMethod,
            address, location, latitude, longitude
        } = req.body;

        const order = {
            orderId, userEmail, userName, mobile,
            items, total, productDiscount: productDiscount || 0,
            couponDiscount: couponDiscount || 0, couponCode: couponCode || "",
            deliveryCharge: deliveryCharge || 0, grandTotal, paymentMethod: paymentMethod || "COD",
            address, location: location || "", latitude: latitude || null, longitude: longitude || null,
            status: "Pending", createdAt: new Date()
        };

        await col("orders").insertOne(order);

        // WhatsApp message
        const itemsList = Array.isArray(items)
            ? items.map(i => `  • ${i.name} x${i.qty} = ₹${i.price * i.qty}`).join("\n")
            : String(items);
        const mapsLink = (latitude && longitude)
            ? `https://www.google.com/maps?q=${latitude},${longitude}`
            : "Not provided";

        const waMsg =
`🛒 *NEW ORDER — PS STORE*

👤 *Customer:* ${userName}
📞 *Mobile:* ${mobile}

📍 *Address:* ${address}
🗺️ *Location:* ${location || "—"}
📌 *Maps:* ${mapsLink}

📦 *Items:*
${itemsList}

━━━━━━━━━━━━━━━━━
💰 Items Total:      ₹${total}
🏷️ Product Discount: -₹${productDiscount || 0}
🎟️ Coupon (${couponCode || "—"}):  -₹${couponDiscount || 0}
🚚 Delivery:         ₹${deliveryCharge || 0}
━━━━━━━━━━━━━━━━━
🧾 *Grand Total:     ₹${grandTotal}*
💳 Payment: ${paymentMethod || "COD"}`;

        try {
            await axios.post(
                "https://api.greenapi.com/waInstance7107659215/sendMessage/4a155d0f286649eba8885e48cf7e28fd9422d2703c1f4df0a8",
                { chatId: "919784721900@c.us", message: waMsg }
            );
            console.log("✅ WhatsApp sent");
        } catch (waErr) { console.log("❌ WhatsApp error:", waErr.message); }

        res.json({ success: true, orderId });
    } catch (e) {
        console.error("ORDER ERROR:", e);
        res.status(500).json({ message: e.message });
    }
});

app.get("/orders", async (req, res) => {
    try {
        const orders = await col("orders").find().sort({ createdAt: -1 }).toArray();
        res.json(orders);
    } catch (e) { res.status(500).json({ message: e.message }); }
});

app.get("/orders/user/:email", async (req, res) => {
    try {
        const orders = await col("orders").find({ userEmail: req.params.email }).sort({ createdAt: -1 }).toArray();
        res.json(orders);
    } catch (e) { res.status(500).json({ message: e.message }); }
});

app.put("/orders/:id/status", async (req, res) => {
    try {
        const { status } = req.body;
        await col("orders").updateOne(
            { _id: new ObjectId(req.params.id) },
            { $set: { status } }
        );

        // Send push notification to customer
        const order = await col("orders").findOne({ _id: new ObjectId(req.params.id) });
        if (order && order.userEmail) {
            const user = await col("users").findOne({ email: order.userEmail });
            if (user && user.fcmToken) {
                const messages = {
                    "Accepted":         { title: "Order Accepted! 📦", body: `Your order ${order.orderId} is being prepared.` },
                    "Packed":           { title: "Order Packed! 🎁",   body: `Your order ${order.orderId} is ready for delivery!` },
                    "Out for Delivery": { title: "Out for Delivery 🚚", body: `Your order is on the way! Expected in 20-30 mins.` },
                    "Delivered":        { title: "Order Delivered! ✅", body: `Your order ${order.orderId} has been delivered. Thank you!` }
                };
                if (messages[status]) {
                    await sendNotification(
                        user.fcmToken,
                        messages[status].title,
                        messages[status].body,
                        { orderId: order.orderId, status }
                    );
                }
            }
        }

        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─────────────────────────────────────────
//  TEMP: DELETE NON-PRAKASH ORDERS
// ─────────────────────────────────────────
app.delete("/temp-clean-orders-xk9z", async (req, res) => {
    try {
        const result = await col("orders").deleteMany({ userEmail: { $ne: "prakashshoppe788@gmail.com" } });
        res.json({ success: true, deleted: result.deletedCount });
    } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─────────────────────────────────────────
//  SERVER START
// ─────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
