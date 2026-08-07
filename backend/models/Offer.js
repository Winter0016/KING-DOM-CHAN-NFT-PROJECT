import mongoose from 'mongoose';

const offerSchema = new mongoose.Schema({
  buyerTbaAddress: { type: String, required: true },
  buyerName: { type: String, required: true },
  buyerTokenId: { type: Number, required: true },
  merchantTbaAddress: { type: String, required: true },
  listingHash: { type: String, required: true },
  offeredGroschen: { type: String, required: true },
  items: [{
    tokenId: { type: String, required: true }
  }],
  nonce: { type: String, required: true },
  deadline: { type: String, required: true },
  quantity: { type: Number, required: true },
  buyerSignature: { type: String, required: true },
  status: {
    type: String,
    enum: ['PENDING', 'ACCEPTED', 'DECLINED'],
    default: 'PENDING'
  },
  itemName: { type: String, required: true },
  merchantName: { type: String, required: true },
  imageUri: { type: String, default: "" },
  originalListing: {

    tokenURI: { type: String, required: true },
    price: { type: String, required: true },
    amount: { type: Number, required: true },
    haggleRepBonus: { type: String, default: "0" },
    haggleRepPenalty: { type: String, default: "0" },
    nonce: { type: String, required: true },
    deadline: { type: String, required: true }
  },
  createdAt: { type: Date, default: Date.now }
});

offerSchema.index({ merchantTbaAddress: 1, status: 1 });
offerSchema.index({ buyerTbaAddress: 1 });

const Offer = mongoose.model('Offer', offerSchema);
export default Offer;
