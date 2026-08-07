import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Character from './models/Character.js';

dotenv.config();

async function run() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const chars = await Character.find();
    console.log("\n=== REGISTERED CHARACTERS ===");
    for (const char of chars) {
      console.log(`Name: ${char.name} | TokenID: ${char.tokenId} | ChainID: ${char.chainId}`);
      console.log(`Player: ${char.playerAddress} | TBA: ${char.tbaAddress}`);
      console.log(`Roles: ${JSON.stringify(char.roles)}`);
      console.log("-----------------------------------------");
    }
    await mongoose.disconnect();
  } catch (err) {
    console.error(err);
  }
}
run();
