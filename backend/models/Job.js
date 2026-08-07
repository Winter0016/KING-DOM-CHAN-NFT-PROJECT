import mongoose from 'mongoose';

const JobSchema = new mongoose.Schema({
  jobId: { type: String, unique: true, sparse: true }, // Populated when job transaction is indexed
  creator: { type: String, required: true, lowercase: true }, // Creator's wallet address (EOA)
  creatorTba: { type: String, lowercase: true },              // Creator's active character TBA address
  creatorName: { type: String },                               // Creator's active character name
  title: { type: String, required: true },
  description: { type: String, required: true },

  // Daily streaming rates (represented as human readable decimal strings, e.g. "0.008")
  groschenPerDay: { type: String, required: true },
  repPerDay: { type: String, required: true },

  // Off-chain daily training gains (represented as decimal strings, e.g. "0.5")
  strPerDay: { type: String, default: "0" },
  agiPerDay: { type: String, default: "0" },
  intPerDay: { type: String, default: "0" },

  // Requirement thresholds (TBA stat balance bounds)
  minSTR: { type: String, default: "0" },
  minAGI: { type: String, default: "0" },
  minINT: { type: String, default: "0" },
  minREP: { type: String, default: "0" },

  deadline: { type: Date },
  status: { type: String, enum: ['DRAFT', 'ACTIVE', 'CLOSED'], default: 'DRAFT' },
  recruiting: { type: Boolean, default: true },
  remainingEscrow: { type: String, default: "0" },

  // Array of authorized co-managers (starts with creator)
  hirers: [{ type: String, lowercase: true }],

  // Currently employed player characters
  activeEmployees: [{
    employeeTba: { type: String, required: true, lowercase: true },
    employeeEoa: { type: String, required: true, lowercase: true },
    employeeName: { type: String, required: true }
  }],

  // Job applications pool (managed off-chain)
  applicants: [{
    applicantTba: { type: String, required: true, lowercase: true, index: true },
    applicantEoa: { type: String, required: true, lowercase: true, index: true },
    applicantName: { type: String, required: true },
    coverLetter: { type: String, default: "" },
    status: { type: String, enum: ['PENDING', 'ACCEPTED', 'REJECTED'], default: 'PENDING' },
    appliedAt: { type: Date, default: Date.now }
  }]
}, {
  timestamps: true
});

const Job = mongoose.model('Job', JobSchema);
export default Job;
