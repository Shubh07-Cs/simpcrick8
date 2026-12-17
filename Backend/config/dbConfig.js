const mongoose = require("mongoose");

mongoose.set("bufferCommands", false);

const MONGO_DB_URL = process.env.MONGO_DB_URL;

// Note: never print MONGO_DB_URL — it contains the database password.
const connectToDb = async () => {
    if (!MONGO_DB_URL) {
        console.warn("MongoDB not configured — running without database connection");
        return;
    }
    try {
        await mongoose.connect(MONGO_DB_URL);
        console.log("✅ MONGO_DB CONNECTED");
    } catch (err) {
        console.warn("MongoDB not connected — some features may not work:", err.message);
    }
};

connectToDb();
