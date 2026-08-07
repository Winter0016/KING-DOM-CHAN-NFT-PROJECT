import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Shop from './models/Shop.js';
import Character from './models/Character.js';

dotenv.config();

async function run() {
  try {
    console.log("Connecting to MongoDB...");
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("Connected! Fetching shops...");

    const shops = await Shop.find();
    console.log("\n=== ALL SHOPS AND ITEMS ===");
    for (const shop of shops) {
      console.log(`Merchant TBA: ${shop.merchantTbaAddress} (Token ID: ${shop.tokenId}, Chain ID: ${shop.chainId})`);
      console.log(`Shop Name: ${shop.shopName || 'General Store'}`);
      console.log("Inventory:");
      for (const item of shop.inventory) {
        console.log(JSON.stringify({
          name: item.name,
          seller: item.seller,
          sellerTokenId: item.sellerTokenId,
          tokenURI: item.tokenURI,
          price: item.price,
          amount: item.amount,
          haggleRepBonus: item.haggleRepBonus,
          haggleRepPenalty: item.haggleRepPenalty,
          nonce: item.nonce,
          deadline: item.deadline,
          signature: item.signature
        }, null, 2));
      }
    }

    console.log("\nDisconnecting...");
    await mongoose.disconnect();
  } catch (error) {
    console.error("Error running script:", error);
  }
}

run();
