import mongoose from 'mongoose';

const ShopItemSchema = new mongoose.Schema({
  name: { type: String, required: true },
  description: { type: String, required: true },
  type: { type: String, required: true },
  stats: { type: mongoose.Schema.Types.Mixed }, // Flexible JSON object to store dynamic stats (like Stab Attack, Min Agility, etc.)
  amount: { type: Number, default: 1 },
  originalAmount: { type: Number, default: 1 }, // Frozen at listing time — NEVER decremented. Used for EIP-712 hash integrity.
  price: { type: String, required: true }, // Precise raw price in Groschen (stored as string to prevent uint256 precision loss)
  icon: { type: String },
  imageUri: { type: String }, // HTTPS URL to the Pinata gateway image
  tokenURI: { type: String, required: true }, // Standard metadata JSON URI uploaded to IPFS
  allowedRoles: { type: [String], default: [] }, // Array of bytes32 role hashes allowed to purchase this item (empty means anyone)

  haggleRepBonus: { type: String, default: "0" },
  haggleRepPenalty: { type: String, default: "0" },
  limitPerBuyer: { type: Number, default: 0 }, // 0 means no limit per purchase
  nonce: { type: String, required: true }, // Unique salt (stored as string to avoid 256-bit int truncation)
  deadline: { type: String, required: true }, // Unix timestamp expiration (stored as string to avoid uint256 overflow)
  signature: { type: String, required: true } // EIP-712 signature from the merchant — used by smart contract to verify on-chain purchases/minting
});

const ShopSchema = new mongoose.Schema({
  merchantTbaAddress: { type: String, required: true, unique: true, lowercase: true },
  merchantName: { type: String, required: true }, // The human-readable name of the character/merchant
  shopName: { type: String, default: "" }, // Custom shop name (e.g. Weapon Smith)
  tokenId: { type: Number, required: true },
  inventory: { type: [ShopItemSchema], default: [] }, // Array storing the items
  chainId: { type: Number, required: true }
}, {
  timestamps: true // Automatically adds createdAt and updatedAt fields
});

const Shop = mongoose.model('Shop', ShopSchema);

export default Shop;
