process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
const dns = require("dns");
dns.setDefaultResultOrder("ipv4first");
dns.setServers(["8.8.8.8", "8.8.4.4"]);
require("dotenv").config();
const { MongoClient } = require("mongodb");
const client = new MongoClient(process.env.MONGO_URI, { tls: true, tlsInsecure: true, serverSelectionTimeoutMS: 15000 });

async function run() {
    await client.connect();
    const db = client.db("mini-mrt");
    
    let r1 = await db.collection("products").updateMany({ image: "gooddaycashew.jpd" }, { $set: { image: "goodday.jpg" } });
    let r2 = await db.collection("products").updateMany({ image: "Soya5.jpg" }, { $set: { image: "Soya.jpg" } });
    let r3 = await db.collection("products").updateMany({ image: "F.jpg" }, { $set: { image: "oil.jpg" } });
    
    console.log("Fixed:", r1.modifiedCount + r2.modifiedCount + r3.modifiedCount, "products");
    await client.close();
    process.exit(0);
}
run().catch(e => { console.log("ERROR:", e.message); process.exit(1); });
