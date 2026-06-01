import mongoose from 'mongoose';

const offerSchema = new mongoose.Schema({
  buyerTbaAddress: { type: String, required: true },
  merchantTbaAddress: { type: String, required: true },
  listingHash: { type: String, required: true },
  offeredGroschen: { type: String, required: true },
  items: [{
    tokenId: { type: String, required: true }
  }],
  nonce: { type: String, required: true },
  deadline: { type: String, required: true },
  buyerSignature: { type: String, required: true },
  status: {
    type: String,
    enum: ['PENDING', 'ACCEPTED', 'DECLINED'],
    default: 'PENDING'
  },
  createdAt: { type: Date, default: Date.now }
});

const Offer = mongoose.model('Offer', offerSchema);
export default Offer;
