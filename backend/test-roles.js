import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

await mongoose.connect(process.env.MONGODB_URI);
const Character = mongoose.model('Character', new mongoose.Schema({}, { strict: false }));
const char1 = await Character.findOne({ tbaAddress: "0x777c1be952a0abdb3c68bbe2351b9eed6721af8a" });

console.log("Roles for Kaiser Lorento:", char1 ? char1.roles : "Not found");

process.exit(0);
