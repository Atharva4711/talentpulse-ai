/**
 * TalentPulse AI — Hardened MongoDB Atlas Cloud Connection Manager
 * Requires MONGODB_URI via environment configuration; enforces global filter sanitization.
 */

const mongoose = require('mongoose');

// Enforce global Mongoose filter sanitization and strict query mode against NoSQL operator injection
mongoose.set('sanitizeFilter', true);
mongoose.set('strictQuery', true);

const connectDB = async () => {
  try {
    const mongoURI = process.env.MONGODB_URI;
    if (!mongoURI) {
      throw new Error(
        'MONGODB_URI environment variable is missing. Configure server/.env (see server/.env.example).'
      );
    }

    console.log('[Database] Connecting to MongoDB Atlas Cloud Cluster...');

    const conn = await mongoose.connect(mongoURI, {
      serverSelectionTimeoutMS: 8000,
      sanitizeFilter: true
    });

    console.log(`[Database] MongoDB Connected Successfully: ${conn.connection.host}`);
    console.log(`[Database] Active Database: ${conn.connection.name}`);
    return conn;
  } catch (error) {
    console.error(`[Database Error] MongoDB connection failed: ${error.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;
