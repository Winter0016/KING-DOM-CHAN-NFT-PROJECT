import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Role from '../models/Role.js';

dotenv.config();

const INITIAL_ROLES = [
  {
    name: 'KING',
    hash: '0x0000000000000000000000000000000000000000000000000000000000000000'
  },
  {
    name: 'CITIZEN',
    hash: '0x8f1426173eb922d2001706a308dabfa96e3c06475230fb5111184f70a4b5776d'
  },
  {
    name: 'MERCHANT',
    hash: '0x3c4a2d89ed8b4cf4347fec87df1c38410f8fc538bf9fd64c10f2717bc0feff36'
  },
  {
    name: "NOBLE",
    hash: "0x8f78a4f94847b5f35d66ca85f300e888875e30b62370cc5d130826e28fbed784"
  }
];

const seed = async () => {
  console.log('🔄 Connecting to MongoDB...');
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI environment variable is not defined.');
  }
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('✅ Connected!');

  console.log('🌱 Seeding roles into database...');
  for (const roleData of INITIAL_ROLES) {
    try {
      await Role.updateOne(
        { name: roleData.name },
        { $set: { hash: roleData.hash.toLowerCase() } },
        { upsert: true }
      );
      console.log(`✨ Role "${roleData.name}" seeded successfully.`);
    } catch (err) {
      console.error(`❌ Failed to seed role ${roleData.name}:`, err.message);
    }
  }

  console.log('🎉 Seeding complete!');
  await mongoose.disconnect();
  process.exit(0);
};

seed().catch(err => {
  console.error('❌ Seeding failed:', err.message);
  process.exit(1);
});
