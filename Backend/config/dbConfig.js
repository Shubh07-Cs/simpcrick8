const mongoose = require("mongoose");

const MONGO_DB_URL = process.env.MONGO_DB_URL;

if (!MONGO_DB_URL) {
    console.error("❌ Missing MONGO_DB_URL environment variable!");
    process.exit(1);
}

// Note: never print MONGO_DB_URL — it contains the database password.
const connectToDb = async () => {
    try {
        await mongoose.connect(MONGO_DB_URL);
        console.log("✅ MONGO_DB CONNECTED");
    } catch (err) {
        console.error("❌ MONGO_DB CONNECTION FAILED:", err.message);
        process.exit(1);
    }
};

connectToDb();
