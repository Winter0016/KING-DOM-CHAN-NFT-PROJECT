import mongoose from 'mongoose';


const CharacterSchema = new mongoose.Schema({
  chainId: { type: Number, required: true },
  tokenId: { type: Number, required: true },
  name: { type: String, required: true },
  playerAddress: { type: String, required: true, lowercase: true },
  tbaAddress: { type: String, required: true, unique: true, lowercase: true },
  roles: { type: [String], default: [] },
  strength: { type: String, default: "0" },
  agility: { type: String, default: "0" },
  intelligence: { type: String, default: "0" },
  inventory: [{
    name: { type: String, required: true },
    description: { type: String },
    type: { type: String },
    stats: { type: mongoose.Schema.Types.Mixed },
    tokenUri: { type: String, required: true },
    imageUri: { type: String },
    seller: { type: String },
    sellerTokenId: { type: String },
    price: { type: String }, // Stored price in wei
    amount: { type: Number, default: 0 },
    tokenIds: { type: [Number], default: [] } // Array of specific NFT tokenIds
  }]
}, {
  timestamps: true // automatically adds createdAt and updatedAt
});

const Character = mongoose.model('Character', CharacterSchema);
export default Character;
