import mongoose from 'mongoose';

const PurchaseHistorySchema = new mongoose.Schema({
  listingHash: { type: String, required: true },
  buyerTbaAddress: { type: String, required: true },
  quantityBought: { type: Number, required: true, default: 0 }
}, { timestamps: true });

// Prevent duplicate records for the same buyer + listing hash
PurchaseHistorySchema.index({ listingHash: 1, buyerTbaAddress: 1 }, { unique: true });

export default mongoose.model('PurchaseHistory', PurchaseHistorySchema);
