process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
const dns = require("dns");
dns.setDefaultResultOrder("ipv4first");
dns.setServers(["8.8.8.8", "8.8.4.4"]);
require("dotenv").config();
const { MongoClient } = require("mongodb");
const fs = require("fs");
const path = require("path");

const imgDir = path.join(__dirname, "images");
const existing = fs.readdirSync(imgDir).map(f => f.toLowerCase());

async function run() {
    const client = new MongoClient(process.env.MONGO_URI, { tls: true, tlsInsecure: true, serverSelectionTimeoutMS: 15000 });
    await client.connect();
    const db = client.db("mini-mrt");
    const products = await db.collection("products").find().toArray();

    console.log("\n=== MISSING IMAGES ===");
    const missing = [];
    const incorrect = [];

    products.forEach(p => {
        const img = p.image.toLowerCase();
        if (!existing.includes(img)) {
            missing.push({ id: p._id.toString(), name: p.name, image: p.image });
        }
        // Check for capital letters, spaces, underscores
        if (p.image !== p.image.toLowerCase() || p.image.includes(" ") || p.image.includes("_") || p.image.includes("-")) {
            incorrect.push({ id: p._id.toString(), name: p.name, image: p.image });
        }
    });

    console.log(`Missing: ${missing.length}`);
    missing.forEach(m => console.log(`  ${m.name} | ${m.image}`));
    
    console.log(`\n=== INCORRECT FORMAT (capital/underscore/space) ===`);
    console.log(`Incorrect: ${incorrect.length}`);
    incorrect.forEach(m => console.log(`  ${m.name} | ${m.image}`));

    await client.close();
    process.exit(0);
}
run().catch(e => { console.log("ERROR:", e.message); process.exit(1); });
