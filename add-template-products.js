process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
const dns = require("dns");
dns.setDefaultResultOrder("ipv4first");
dns.setServers(["8.8.8.8", "8.8.4.4"]);
require("dotenv").config();
const { MongoClient } = require("mongodb");

// Image name = first 3 words lowercase .jpg
function imgName(name) {
    return name.toLowerCase().split(/\s+/).slice(0, 3).join(" ").replace(/[^a-z0-9\s]/g, "").trim().replace(/\s+/g, "_") + ".jpg";
}

// Calculate discount %
function disc(mrp, price) {
    return Math.round(((mrp - price) / mrp) * 100);
}

const templateProducts = [
    // Grocery / Kirana
    { name: "Mahakosh Soya 4000ml",     mrp: 1032, price: 740,  category: "Grocery" },
    { name: "Mahakosh Soya Pouch 1L",   mrp: 203,  price: 152,  category: "Grocery" },
    { name: "Prestige Refined Oil 650g",mrp: 153,  price: 115,  category: "Grocery" },
    { name: "Fortune Soya 5L",          mrp: 1035, price: 868,  category: "Grocery" },
    { name: "Fortune Soya Pouch 750g",  mrp: 170,  price: 140,  category: "Grocery" },
    { name: "Taza Tea 1kg",             mrp: 250,  price: 190,  category: "Grocery" },
    { name: "Bikaji Bhujia 1kg",        mrp: 340,  price: 210,  category: "Grocery" },
    { name: "Mr White Surf 10kg",       mrp: 960,  price: 599,  category: "Cleaning" },
    { name: "Raj Super 1kg",            mrp: 161,  price: 138,  category: "Grocery" },
    { name: "Mahalaxmi Toast 375g",     mrp: 65,   price: 50,   category: "Grocery" },
    { name: "Parle G Gold 1kg",         mrp: 160,  price: 126,  category: "Grocery" },
    { name: "Dabur Chyawanprash 1kg",   mrp: 440,  price: 335,  category: "Grocery" },
    { name: "Parle Krack Jack 400g",    mrp: 70,   price: 58,   category: "Grocery" },
    { name: "Parle Kismi Assorted 240g",mrp: 50,   price: 40,   category: "Grocery" },
    { name: "Surf Excel 800g",          mrp: 135,  price: 117,  category: "Cleaning" },
    { name: "Parle Rusk 1kg",           mrp: 240,  price: 160,  category: "Grocery" },
    { name: "Amul Pure Ghee Tin 1L",    mrp: 670,  price: 660,  category: "Dairy Products" },
    { name: "Kissan Tomato Ketchup 1kg",mrp: 150,  price: 98,   category: "Grocery" },
    { name: "Cadbury Bournvita Pouch 1kg",mrp:458, price: 362,  category: "Grocery" },
    { name: "Brooke Red Label 500g",    mrp: 270,  price: 210,  category: "Grocery" },
    { name: "Bc Bhujia 900g",           mrp: null, price: null, category: "Grocery",  special: "50%OFF" },
    { name: "Bc Sohan Papadi",          mrp: 210,  price: 88,   category: "Grocery" },
    { name: "Bc Rasugla",               mrp: null, price: null, category: "Grocery",  special: "50%OFF" },
    // Cosmetics
    { name: "Patanjali Dantkanti 200g", mrp: 114,  price: 96,   category: "Cosmetics" },
    { name: "Tide Surf 9kg",            mrp: 925,  price: 710,  category: "Cleaning" },
    { name: "Fair Lovely Cream 110g",   mrp: 325,  price: 199,  category: "Cosmetics" },
    { name: "Closeup Red Paste 300g",   mrp: 235,  price: 134,  category: "Cosmetics" },
    { name: "Harpic 500ml",             mrp: 110,  price: 94,   category: "Cleaning" },
    { name: "Colgate Strong 500g",      mrp: 325,  price: 208,  category: "Cosmetics" },
    { name: "Jo Soap 4x125g",           mrp: 125,  price: 78,   category: "Cosmetics" },
    { name: "Vaseline Lotion 400ml",    mrp: 515,  price: 199,  category: "Cosmetics" },
    { name: "Lifebuoy Total Soap 4x125g",mrp:155,  price: 130,  category: "Cosmetics" },
    { name: "Joy Body Lotion 300ml",    mrp: 360,  price: 130,  category: "Cosmetics" },
    { name: "Stayfree XL",              mrp: 128,  price: 96,   category: "Cosmetics" },
    { name: "Unibic Cookies",           mrp: null, price: null, category: "Grocery",  special: "50%OFF" },
    { name: "Orion Chocopie",           mrp: null, price: null, category: "Grocery",  special: "50%OFF" },
    { name: "Vim Bar 500g",             mrp: 60,   price: 49,   category: "Cleaning" },
    { name: "Clinic Plus Shampoo 355ml",mrp: null, price: null, category: "Cosmetics",special: "50%OFF" },
    { name: "Lia Room Spray 224ml",     mrp: null, price: null, category: "Cleaning", special: "50%OFF" },
];

async function run() {
    const client = new MongoClient(process.env.MONGO_URI, {
        tls: true, tlsInsecure: true, serverSelectionTimeoutMS: 15000
    });
    await client.connect();
    const db = client.db("mini-mrt");

    const existing = await db.collection("products").distinct("name");
    let added = 0, updated = 0, skipped = 0;

    for (const p of templateProducts) {
        const image = imgName(p.name);
        
        if (p.special === "50%OFF") {
            // 50% off products
            const product = {
                price:    0,
                discount: 50,
                stock:    50,
                image,
                unit:     "",
                variants: [],
                createdAt: new Date()
            };
            
            const exists = existing.includes(p.name);
            if (exists) {
                await db.collection("products").updateOne(
                    { name: p.name },
                    { $set: { discount: 50, image } }
                );
                updated++;
            } else {
                await db.collection("products").insertOne({ name: p.name, category: p.category, ...product });
                added++;
            }
            continue;
        }

        if (!p.mrp || !p.price) { skipped++; continue; }

        const discPct = disc(p.mrp, p.price);
        const product = {
            price:    p.mrp,
            discount: discPct,
            stock:    50,
            image,
            unit:     "",
            variants: [{ unit: p.name.match(/[\d.]+\s*(kg|g|ml|L|ltr|gm)/i)?.[0] || "", price: p.price, stock: 50 }],
            createdAt: new Date()
        };

        const exists = existing.includes(p.name);
        if (exists) {
            await db.collection("products").updateOne(
                { name: p.name },
                { $set: { price: p.mrp, discount: discPct, image, variants: product.variants } }
            );
            updated++;
        } else {
            await db.collection("products").insertOne({ name: p.name, category: p.category, ...product });
            added++;
        }
    }

    const total = await db.collection("products").countDocuments();
    console.log(`Added: ${added} | Updated: ${updated} | Skipped: ${skipped} | Total: ${total}`);
    await client.close();
    process.exit(0);
}
run().catch(e => { console.log("ERROR:", e.message); process.exit(1); });
