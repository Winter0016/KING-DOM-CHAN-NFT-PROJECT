import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

await mongoose.connect(process.env.MONGODB_URI);
const Character = mongoose.model('Character', new mongoose.Schema({}, { strict: false }));
const char1 = await Character.findOne({ tbaAddress: "0x777c1be952a0abdb3c68bbe2351b9eed6721af8a" });
const char2 = await Character.findOne({ playerAddress: "0x777c1be952a0abdb3c68bbe2351b9eed6721af8a" });

console.log("Found by TBA:", !!char1, char1 ? char1.name : "");
console.log("Found by Player:", !!char2, char2 ? char2.name : "");

process.exit(0);
