import mongoose from 'mongoose';

const RoleSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  hash: { type: String, required: true, unique: true, lowercase: true }
}, {
  timestamps: true
});

const Role = mongoose.model('Role', RoleSchema);
export default Role;
