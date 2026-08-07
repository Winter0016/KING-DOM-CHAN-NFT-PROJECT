import mongoose from 'mongoose';

const ProposalSchema = new mongoose.Schema({
  proposalId: { type: String, required: true, unique: true },
  proposer: { type: String, required: true, lowercase: true },
  title: { type: String, required: true },
  description: { type: String, required: true },
  rawDescription: { type: String },
  targets: [{ type: String, lowercase: true }],
  values: [{ type: String }],
  calldatas: [{ type: String }],
  voteStart: { type: Number, required: true },
  voteEnd: { type: Number, required: true },
  createdBlock: { type: Number, required: true },
  txHash: { type: String, required: true, lowercase: true },
  actionType: { 
    type: String, 
    enum: ['grantRole', 'revokeRole', 'setSetting', 'customSpell', 'unknown'],
    default: 'unknown'
  }
}, {
  timestamps: true
});

const Proposal = mongoose.model('Proposal', ProposalSchema);
export default Proposal;
