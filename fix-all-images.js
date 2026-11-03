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

// Map existing images with wrong names → correct clean names
const existingImageMap = {
    "denver_deo.jpg":    "denverdeo.jpg",
    "aashirvaad_aata.jpg": "aashirvaadaata.jpg",
    "Soya.jpg":          "soya.jpg",
    "mr_white_surf.jpg": "mrwhitesurf.jpg",
    "Tide.jpg":          "tide.jpg",
    "jo_soap.jpg":       "josoap.jpg",
    "ponds_lotion.jpg":  "pondslotion.jpg",
    "fair_lovely.jpg":   "fairlovely.jpg",
    "hairoil.jpg":       "hairoil.jpg",
    "colgate1.jpg":      "colgate1.jpg",
    "doburredp.jpg":     "daburredp.jpg",
    "gooddaycashew.jpd": "goodday.jpg",
    "Soya15.jpg":        "soya15.jpg",
    "Soya5.jpg":         "soya5.jpg",
};

// Products with missing images → assign numbered images
let missingCounter = 1; // will cycle 1-4

async function run() {
    const client = new MongoClient(process.env.MONGO_URI, {
        tls: true, tlsInsecure: true, serverSelectionTimeoutMS: 15000
    });
    await client.connect();
    const db = client.db("mini-mrt");
    const products = await db.collection("products").find().toArray();

    let fixed = 0, renamed = 0;

    for (const p of products) {
        let newImage = null;
        const imgLower = p.image.toLowerCase();

        // Fix 1: existing files with wrong format (capital/underscore/space)
        if (existingImageMap[p.image]) {
            newImage = existingImageMap[p.image];
        } else if (p.image.toLowerCase() !== p.image || p.image.includes("_") || p.image.includes(" ") || p.image.includes("-")) {
            // Try to find if lowercase version exists
            const clean = p.image.toLowerCase().replace(/[_\s-]/g, "");
            const found = existing.find(e => e.replace(/[_\s-]/g, "") === clean);
            if (found) {
                newImage = found;
            } else {
                // Assign numbered image
                newImage = `${missingCounter}.jpg`;
                missingCounter = missingCounter >= 4 ? 1 : missingCounter + 1;
            }
        }

        // Fix 2: completely missing images
        if (!newImage && !existing.includes(imgLower)) {
            newImage = `${missingCounter}.jpg`;
            missingCounter = missingCounter >= 4 ? 1 : missingCounter + 1;
        }

        if (newImage && newImage !== p.image) {
            await db.collection("products").updateOne(
                { _id: p._id },
                { $set: { image: newImage } }
            );
            console.log(`Fixed: ${p.name} | ${p.image} → ${newImage}`);
            fixed++;
        }
    }

    console.log(`\nTotal fixed: ${fixed}`);
    await client.close();
    process.exit(0);
}
run().catch(e => { console.log("ERROR:", e.message); process.exit(1); });
