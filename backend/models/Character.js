import mongoose from 'mongoose';


const CharacterSchema = new mongoose.Schema({
  tokenId: { type: Number, required: true, unique: true },
  name: { type: String, required: true },
  playerAddress: { type: String, required: true, lowercase: true },
  tbaAddress: { type: String, required: true, unique: true, lowercase: true },
  roles: { type: [String], default: [] },
  strength: { type: String, default: "0" },
  agility: { type: String, default: "0" },
  intelligence: { type: String, default: "0" },
}, {
  timestamps: true // automatically adds createdAt and updatedAt
});

const Character = mongoose.model('Character', CharacterSchema);
export default Character;
