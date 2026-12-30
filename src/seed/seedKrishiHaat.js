import bcrypt from "bcryptjs";
import { hashPassword } from "better-auth/crypto";
import { connectDB, getBetterAuthDb } from "../config/db.js";
import { User } from "../modules/user/user.model.js";
import { Crop } from "../modules/crop/crop.model.js";
import { Batch } from "../modules/batch/batch.model.js";
import { Order } from "../modules/order/order.model.js";
import { Payment } from "../modules/payment/payment.model.js";

function daysFromNow(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

const SEED_USERS = [
  {
    name: "Tariqul Islam (Admin)",
    email: "admin@krishihaat.com",
    password: "AdminPass123",
    role: "admin",
    phone: "01711001100",
    district: "Dhaka",
    address: "House 14, Road 7, Dhanmondi, Dhaka",
    farmName: "",
    isVerified: true,
    image:
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80",
  },
  {
    name: "Md. Shafiqul Alam",
    email: "operator@krishihaat.com",
    password: "OperatorPass123",
    role: "operator",
    phone: "01715223344",
    district: "Rajshahi",
    address: "Baneswar Orchard Belt, Puthia, Rajshahi",
    farmName: "Barind Orchard Collective",
    isVerified: true,
    image:
      "https://images.unsplash.com/photo-1542909168-82c3e7fdca5c?auto=format&fit=crop&w=300&q=80",
  },
  {
    name: "Abdul Karim Gazi",
    email: "operator2@krishihaat.com",
    password: "OperatorPass123",
    role: "operator",
    phone: "01819445566",
    district: "Satkhira",
    address: "Shyamnagar Forest Edge, Satkhira",
    farmName: "Sundarbans Mouali & Agro Co-op",
    isVerified: true,
    image:
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=300&q=80",
  },
  {
    name: "Rezaul Haque Mondol",
    email: "operator3@krishihaat.com",
    password: "OperatorPass123",
    role: "operator",
    phone: "01912778899",
    district: "Dinajpur",
    address: "Biral Aromatic Paddy Cluster, Dinajpur",
    farmName: "Dinajpur Heritage Grain & Lychee Growers",
    isVerified: true,
    image:
      "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=300&q=80",
  },
  {
    name: "Kamrul Hasan Talukder",
    email: "pending.operator@krishihaat.com",
    password: "OperatorPass123",
    role: "operator",
    phone: "01614332211",
    district: "Sunamganj",
    address: "Tahirpur Haor Landing Ghat, Sunamganj",
    farmName: "Haor Fresh Fishery Cooperative",
    isVerified: false,
    image:
      "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=300&q=80",
  },
  {
    name: "Farhana Rahman",
    email: "buyer@krishihaat.com",
    password: "BuyerPass123",
    role: "user",
    phone: "01722889900",
    district: "Dhaka",
    address: "Flat 4B, House 28, Sector 7, Uttara, Dhaka",
    farmName: "",
    isVerified: false,
    image:
      "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=300&q=80",
  },
  {
    name: "Nusrat Jahan Chowdhury",
    email: "nusrat.jahan@krishihaat.com",
    password: "BuyerPass123",
    role: "user",
    phone: "01833112244",
    district: "Chattogram",
    address: "12 Nasirabad Housing Society, Chattogram",
    farmName: "",
    isVerified: false,
    image:
      "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&w=300&q=80",
  },
];

const SEED_CROPS = [
  {
    name: "Himsagar Mango",
    category: "Fruit",
    season: "May to June",
    image:
      "https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=900&q=80",
    description:
      "Fibreless, honey-sweet heirloom Himsagar mangoes grown in alluvial orchards of Rajshahi and Chapainawabganj.",
    isActive: true,
  },
  {
    name: "Bombai Lychee",
    category: "Fruit",
    season: "May to June",
    image:
      "https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?auto=format&fit=crop&w=900&q=80",
    description:
      "Crimson-skinned, thick-fleshed juicy Bombai and Bedana lychees harvested at dawn in Dinajpur orchards.",
    isActive: true,
  },
  {
    name: "Amrapali Mango",
    category: "Fruit",
    season: "June to July",
    image:
      "https://images.unsplash.com/photo-1601493700631-2b16ec4b4716?auto=format&fit=crop&w=900&q=80",
    description:
      "Deep saffron-fleshed late-season Amrapali mangoes renowned for intense sweetness and rich beta-carotene.",
    isActive: true,
  },
  {
    name: "Chinigura Aromatic Rice",
    category: "Rice & Grain",
    season: "November to February",
    image:
      "https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=900&q=80",
    description:
      "Newly harvested short-grain fragrant Dinajpur Chinigura rice ideal for traditional polao, biriyani, and payesh.",
    isActive: true,
  },
  {
    name: "Kataribhog Heritage Rice",
    category: "Rice & Grain",
    season: "December to March",
    image:
      "https://images.unsplash.com/photo-1536304993881-ff6e9eefa2a6?auto=format&fit=crop&w=900&q=80",
    description:
      "GI-recognized slender aromatic Kataribhog parboiled and raw rice milled directly after winter sun-drying.",
    isActive: true,
  },
  {
    name: "Sundarbans Khalisha Honey",
    category: "Honey & Dairy",
    season: "April to June",
    image:
      "https://images.unsplash.com/photo-1587049352847-4a222e784d38?auto=format&fit=crop&w=900&q=80",
    description:
      "Unheated wildflower mangrove honey collected ethically by traditional Moualis from Khalisha blossoms in Satkhira.",
    isActive: true,
  },
  {
    name: "Pabna Grass-Fed Desi Ghee",
    category: "Honey & Dairy",
    season: "Year-round",
    image:
      "https://images.unsplash.com/photo-1631451095765-2c91616fc9e6?auto=format&fit=crop&w=900&q=80",
    description:
      "Slow-simmered golden clarified butter churned from cultured curd of bathan river-pasture cows in Pabna and Bogura.",
    isActive: true,
  },
  {
    name: "Padma-Meghna River Hilsa",
    category: "Fish",
    season: "July to October",
    image:
      "https://images.unsplash.com/photo-1544551763-46a013bb70d5?auto=format&fit=crop&w=900&q=80",
    description:
      "Fresh silver Hilsa (1+ kg grade) landed at Chandpur ghat and packed immediately in food-grade insulated ice boxes.",
    isActive: true,
  },
  {
    name: "Bogura Sun-Dried Red Chilli",
    category: "Spice",
    season: "February to April",
    image:
      "https://images.unsplash.com/photo-1588252303782-cb80119abd6d?auto=format&fit=crop&w=900&q=80",
    description:
      "Char-land sun-dried whole red chillies from Sariakandi, Bogura with vibrant natural colour and clean pungency.",
    isActive: true,
  },
  {
    name: "Munshiganj Fresh Harvest Potato",
    category: "Vegetable",
    season: "December to March",
    image:
      "https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=900&q=80",
    description:
      "Thin-skinned newly dug Diamond and Cardinal potatoes straight from sandy loam fields of Tongibari, Munshiganj.",
    isActive: true,
  },
];

export async function seedKrishiHaatDatabase({ force = false } = {}) {
  await connectDB();

  const existingCropCount = await Crop.countDocuments({});
  if (existingCropCount >= 8 && !force) {
    return { seeded: false, reason: "Database already populated." };
  }

  const db = getBetterAuthDb();
  const userMap = new Map();

  for (const u of SEED_USERS) {
    const bcryptHash = await bcrypt.hash(u.password, 10);
    const betterAuthHash = await hashPassword(u.password);

    const userDoc = await User.findOneAndUpdate(
      { email: u.email.toLowerCase() },
      {
        $set: {
          name: u.name,
          email: u.email.toLowerCase(),
          emailVerified: true,
          image: u.image,
          role: u.role,
          phone: u.phone,
          district: u.district,
          address: u.address,
          farmName: u.farmName,
          isVerified: u.isVerified,
          passwordHash: bcryptHash,
        },
      },
      { upsert: true, new: true }
    );

    userMap.set(u.email.toLowerCase(), userDoc);

    // Ensure BetterAuth 'account' credential record exists so signInEmail works seamlessly
    await db.collection("account").updateOne(
      {
        accountId: String(userDoc._id),
        providerId: "credential",
      },
      {
        $set: {
          userId: userDoc._id,
          accountId: String(userDoc._id),
          providerId: "credential",
          password: betterAuthHash,
          updatedAt: new Date(),
        },
        $setOnInsert: {
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );
  }

  const cropMap = new Map();
  for (const c of SEED_CROPS) {
    const cropDoc = await Crop.findOneAndUpdate(
      { name: c.name },
      { $set: c },
      { upsert: true, new: true }
    );
    cropMap.set(c.name, cropDoc);
  }

  const existingBatchCount = await Batch.countDocuments({});
  if (existingBatchCount >= 10 && !force) {
    return { seeded: true, note: "Users and crops refreshed; batches already present." };
  }

  if (force) {
    await Promise.all([
      Batch.deleteMany({}),
      Order.deleteMany({}),
      Payment.deleteMany({}),
    ]);
  }

  const op1 = userMap.get("operator@krishihaat.com");
  const op2 = userMap.get("operator2@krishihaat.com");
  const op3 = userMap.get("operator3@krishihaat.com");
  const buyer1 = userMap.get("buyer@krishihaat.com");
  const buyer2 = userMap.get("nusrat.jahan@krishihaat.com");

  const batchDefinitions = [
    // 10 OPEN AVAILABLE BATCHES (enables >1 page on /batches with 9 per page!)
    {
      crop: "Himsagar Mango",
      op: op1,
      title: "Rajshahi Puthia Himsagar Mango — First Orchard Pick",
      district: "Rajshahi",
      harvestDate: daysFromNow(18),
      totalKg: 1800,
      availableKg: 1320,
      pricePerKg: 125,
      minOrderKg: 10,
      deliveryCharge: 130,
      status: "open",
      averageRating: 4.9,
      reviewCount: 6,
      description:
        "Tree-matured Himsagar mangoes from 25-year-old Puthia orchards. Zero calcium carbide or synthetic ripening agents; packed in ventilated 10 kg & 20 kg cushioned crates on harvest morning.",
    },
    {
      crop: "Bombai Lychee",
      op: op3,
      title: "Dinajpur Birol Crimson Bombai Lychee Crate",
      district: "Dinajpur",
      harvestDate: daysFromNow(14),
      totalKg: 900,
      availableKg: 540,
      pricePerKg: 240,
      minOrderKg: 5,
      deliveryCharge: 150,
      status: "open",
      averageRating: 4.8,
      reviewCount: 4,
      description:
        "Picked before 6:00 AM with fresh leafy stems attached to retain moisture and natural sweetness. Dispatched same afternoon viaexpress cold-van route.",
    },
    {
      crop: "Chinigura Aromatic Rice",
      op: op3,
      title: "Dinajpur New-Harvest Fragrant Chinigura Polao Rice",
      district: "Dinajpur",
      harvestDate: daysFromNow(11),
      totalKg: 2500,
      availableKg: 1950,
      pricePerKg: 138,
      minOrderKg: 10,
      deliveryCharge: 120,
      status: "open",
      averageRating: 4.9,
      reviewCount: 5,
      description:
        "Single-origin Biral paddy sun-dried on clean woven mats and lightly milled without wax polishing so full natural aroma fills your kitchen.",
    },
    {
      crop: "Sundarbans Khalisha Honey",
      op: op2,
      title: "Satkhira Wild Khalisha Blossom Raw Honey Batch",
      district: "Satkhira",
      harvestDate: daysFromNow(22),
      totalKg: 450,
      availableKg: 270,
      pricePerKg: 680,
      minOrderKg: 2,
      deliveryCharge: 110,
      status: "open",
      averageRating: 5.0,
      reviewCount: 7,
      description:
        "Collected under forest-permit supervision by Shyamnagar Mouali families during peak Khalisha nectar flow. Strained through fine cotton cloth, completely raw and unheated.",
    },
    {
      crop: "Padma-Meghna River Hilsa",
      op: op2,
      title: "Chandpur Ghat Silver River Hilsa (1.1–1.3 kg Grade)",
      district: "Chandpur",
      harvestDate: daysFromNow(9),
      totalKg: 600,
      availableKg: 310,
      pricePerKg: 1450,
      minOrderKg: 3,
      deliveryCharge: 180,
      status: "open",
      averageRating: 4.8,
      reviewCount: 3,
      description:
        "Day-boat river Hilsa landed at Chandpur Boro Station ghat, sealed immediately in food-grade thermal boxes with flake ice for 24-hour doorstep delivery.",
    },
    {
      crop: "Amrapali Mango",
      op: op1,
      title: "Chapainawabganj Kansat Sweet Amrapali Harvest",
      district: "Chapainawabganj",
      harvestDate: daysFromNow(29),
      totalKg: 1500,
      availableKg: 1280,
      pricePerKg: 115,
      minOrderKg: 10,
      deliveryCharge: 130,
      status: "open",
      averageRating: 4.7,
      reviewCount: 3,
      description:
        "High-brix saffron-pulp Amrapali grown in Kansat sandy-loam orchards. Ideal for family slicing and thick summer desserts.",
    },
    {
      crop: "Pabna Grass-Fed Desi Ghee",
      op: op1,
      title: "Bogura & Pabna Bathan Pasture Danadar Desi Ghee",
      district: "Bogura",
      harvestDate: daysFromNow(16),
      totalKg: 320,
      availableKg: 195,
      pricePerKg: 1320,
      minOrderKg: 2,
      deliveryCharge: 100,
      status: "open",
      averageRating: 4.9,
      reviewCount: 4,
      description:
        "Traditional wooden-churned bilona curd ghee simmered in small iron karais for granular texture and rich roasted aroma.",
    },
    {
      crop: "Kataribhog Heritage Rice",
      op: op3,
      title: "Dinajpur Chirirbandar GI Kataribhog Table & Polao Rice",
      district: "Dinajpur",
      harvestDate: daysFromNow(20),
      totalKg: 1600,
      availableKg: 1240,
      pricePerKg: 118,
      minOrderKg: 10,
      deliveryCharge: 120,
      status: "open",
      averageRating: 4.8,
      reviewCount: 2,
      description:
        "Authentic Chirirbandar Kataribhog prized for soft, fluffy elongation and delicate aroma after steaming.",
    },
    {
      crop: "Bogura Sun-Dried Red Chilli",
      op: op1,
      title: "Sariakandi Char-Land Whole Sun-Dried Red Chilli",
      district: "Bogura",
      harvestDate: daysFromNow(25),
      totalKg: 500,
      availableKg: 385,
      pricePerKg: 340,
      minOrderKg: 3,
      deliveryCharge: 100,
      status: "open",
      averageRating: 4.7,
      reviewCount: 2,
      description:
        "Jamuna char-grown whole dry chillies sorted by hand without artificial dye, ready for home stone-grinding or mill crushing.",
    },
    {
      crop: "Munshiganj Fresh Harvest Potato",
      op: op2,
      title: "Tongibari Sandy-Loam Fresh Dug Diamond Potato",
      district: "Munshiganj",
      harvestDate: daysFromNow(12),
      totalKg: 3000,
      availableKg: 2450,
      pricePerKg: 38,
      minOrderKg: 15,
      deliveryCharge: 140,
      status: "open",
      averageRating: 4.6,
      reviewCount: 2,
      description:
        "Zero cold-storage sugar buildup—freshly dug thin-skinned potatoes cleaned, cured in shade for 48 hours, and packed in breathable jute sacks.",
    },

    // 1 SOLD OUT OPEN BATCH (availableKg === 0, shows Sold Out badge on /batches!)
    {
      crop: "Himsagar Mango",
      op: op1,
      title: "Rajshahi Charghat Heritage Reserve Himsagar (Limited)",
      district: "Rajshahi",
      harvestDate: daysFromNow(10),
      totalKg: 400,
      availableKg: 0,
      pricePerKg: 135,
      minOrderKg: 10,
      deliveryCharge: 130,
      status: "open",
      averageRating: 5.0,
      reviewCount: 5,
      description:
        "Single-orchard 40-year-old heritage Himsagar trees in Charghat. Completely pre-booked by early seasonal buyers.",
    },

    // 1 OPEN BATCH WITH ZERO ORDERS (so operator can test Delete Batch!)
    {
      crop: "Amrapali Mango",
      op: op1,
      title: "Naogaon Sapahar Late-Season Amrapali Trial Batch",
      district: "Naogaon",
      harvestDate: daysFromNow(38),
      totalKg: 600,
      availableKg: 600,
      pricePerKg: 112,
      minOrderKg: 10,
      deliveryCharge: 130,
      status: "open",
      averageRating: 0,
      reviewCount: 0,
      description:
        "Newly listed Sapahar hillside orchard batch with zero orders yet—ready for pre-booking or operator management.",
    },

    // 1 DISPATCHED BATCH
    {
      crop: "Chinigura Aromatic Rice",
      op: op1,
      title: "Rajshahi Godagari Winter Chinigura Express Batch",
      district: "Rajshahi",
      harvestDate: daysFromNow(-2),
      totalKg: 800,
      availableKg: 260,
      pricePerKg: 132,
      minOrderKg: 10,
      deliveryCharge: 120,
      status: "dispatched",
      averageRating: 0,
      reviewCount: 0,
      description:
        "Harvested, milled, and currently in transit to Dhaka and Chattogram pre-order households.",
    },

    // 2 DELIVERED BATCHES (with paid + delivered orders so Buyer can test Rating & Review + Invoice PDF!)
    {
      crop: "Sundarbans Khalisha Honey",
      op: op2,
      title: "Satkhira Early-Flow Lotus & Khalisha Forest Honey",
      district: "Satkhira",
      harvestDate: daysFromNow(-14),
      totalKg: 300,
      availableKg: 40,
      pricePerKg: 650,
      minOrderKg: 2,
      deliveryCharge: 110,
      status: "delivered",
      averageRating: 5.0,
      reviewCount: 2,
      description:
        "Delivered glass-bottled forest honey batch with traceability seal from Shyamnagar Mouali group.",
    },
    {
      crop: "Kataribhog Heritage Rice",
      op: op1,
      title: "Barind New-Season Parboiled Kataribhog Family Sack",
      district: "Rajshahi",
      harvestDate: daysFromNow(-20),
      totalKg: 1000,
      availableKg: 220,
      pricePerKg: 114,
      minOrderKg: 10,
      deliveryCharge: 120,
      status: "delivered",
      averageRating: 4.8,
      reviewCount: 1,
      description:
        "Completed winter grain batch delivered directly to urban households.",
    },
  ];

  const createdBatches = [];
  for (const def of batchDefinitions) {
    const cropDoc = cropMap.get(def.crop);
    const batchDoc = await Batch.create({
      cropId: cropDoc._id,
      cropName: cropDoc.name,
      category: cropDoc.category,
      title: def.title,
      description: def.description,
      image: cropDoc.image,
      district: def.district,
      harvestDate: def.harvestDate,
      totalKg: def.totalKg,
      availableKg: def.availableKg,
      pricePerKg: def.pricePerKg,
      minOrderKg: def.minOrderKg,
      deliveryCharge: def.deliveryCharge,
      status: def.status,
      operatorName: def.op.name,
      operatorEmail: def.op.email,
      farmName: def.op.farmName,
      averageRating: def.averageRating,
      reviewCount: def.reviewCount,
    });
    createdBatches.push(batchDoc);
  }

  // Create realistic orders & payments covering confirmed, dispatched, delivered (reviewed & unreviewed), and failed
  const sampleOrders = [
    {
      batch: createdBatches[0], // Rajshahi Himsagar (open -> confirmed)
      buyer: buyer1,
      quantityKg: 20,
      status: "confirmed",
      paymentStatus: "paid",
      paymentRecordStatus: "VALID",
      cardType: "bKash",
      tranId: "KH-SEED-1001",
      valId: "VAL-SEED-1001",
      daysAgo: 3,
    },
    {
      batch: createdBatches[3], // Sundarbans Honey (open -> confirmed)
      buyer: buyer1,
      quantityKg: 4,
      status: "confirmed",
      paymentStatus: "paid",
      paymentRecordStatus: "VALID",
      cardType: "VISA-Dutch Bangla",
      tranId: "KH-SEED-1002",
      valId: "VAL-SEED-1002",
      daysAgo: 2,
    },
    {
      batch: createdBatches[12], // Dispatched Chinigura batch
      buyer: buyer1,
      quantityKg: 25,
      status: "dispatched",
      paymentStatus: "paid",
      paymentRecordStatus: "VALID",
      cardType: "Nagad",
      tranId: "KH-SEED-1003",
      valId: "VAL-SEED-1003",
      daysAgo: 5,
    },
    {
      batch: createdBatches[13], // Delivered Honey batch (already reviewed)
      buyer: buyer1,
      quantityKg: 3,
      status: "delivered",
      paymentStatus: "paid",
      paymentRecordStatus: "VALID",
      cardType: "bKash",
      tranId: "KH-SEED-1004",
      valId: "VAL-SEED-1004",
      daysAgo: 16,
      rating: 5,
      reviewComment:
        "Unbelievable floral aroma—completely different from supermarket jars. Arrived sealed and leak-free in Uttara.",
    },
    {
      batch: createdBatches[14], // Delivered Kataribhog batch (unreviewed so buyer@krishihaat.com can test leaving a new review!)
      buyer: buyer1,
      quantityKg: 20,
      status: "delivered",
      paymentStatus: "paid",
      paymentRecordStatus: "VALID",
      cardType: "Mastercard",
      tranId: "KH-SEED-1005",
      valId: "VAL-SEED-1005",
      daysAgo: 22,
    },
    {
      batch: createdBatches[1], // Bombai Lychee
      buyer: buyer2,
      quantityKg: 10,
      status: "confirmed",
      paymentStatus: "paid",
      paymentRecordStatus: "VALID",
      cardType: "bKash",
      tranId: "KH-SEED-1006",
      valId: "VAL-SEED-1006",
      daysAgo: 1,
    },
    {
      batch: createdBatches[4], // River Hilsa
      buyer: buyer2,
      quantityKg: 5,
      status: "confirmed",
      paymentStatus: "paid",
      paymentRecordStatus: "VALID",
      cardType: "VISA",
      tranId: "KH-SEED-1007",
      valId: "VAL-SEED-1007",
      daysAgo: 4,
    },
    {
      batch: createdBatches[10], // Sold out Charghat Himsagar
      buyer: buyer2,
      quantityKg: 30,
      status: "confirmed",
      paymentStatus: "paid",
      paymentRecordStatus: "VALID",
      cardType: "Nagad",
      tranId: "KH-SEED-1008",
      valId: "VAL-SEED-1008",
      daysAgo: 6,
    },
    {
      batch: createdBatches[2], // Failed transaction record example
      buyer: buyer1,
      quantityKg: 10,
      status: "failed",
      paymentStatus: "unpaid",
      paymentRecordStatus: "FAILED",
      cardType: "SSLCommerz",
      tranId: "KH-SEED-1009",
      valId: "",
      daysAgo: 7,
    },
  ];

  for (const item of sampleOrders) {
    const totalAmount =
      item.quantityKg * item.batch.pricePerKg + item.batch.deliveryCharge;
    const createdDate = daysFromNow(-item.daysAgo);

    const orderDoc = await Order.create({
      batchId: item.batch._id,
      batchTitle: item.batch.title,
      cropName: item.batch.cropName,
      image: item.batch.image,
      harvestDate: item.batch.harvestDate,
      operatorEmail: item.batch.operatorEmail,
      farmName: item.batch.farmName,
      buyerName: item.buyer.name,
      buyerEmail: item.buyer.email,
      buyerPhone: item.buyer.phone,
      deliveryAddress: item.buyer.address,
      deliveryDistrict: item.buyer.district,
      quantityKg: item.quantityKg,
      pricePerKg: item.batch.pricePerKg,
      deliveryCharge: item.batch.deliveryCharge,
      totalAmount,
      status: item.status,
      paymentStatus: item.paymentStatus,
      tranId: item.tranId,
      rating: item.rating || null,
      reviewComment: item.reviewComment || "",
      reviewedAt: item.rating ? createdDate : null,
      createdAt: createdDate,
      updatedAt: createdDate,
    });

    await Payment.create({
      orderId: orderDoc._id,
      batchId: item.batch._id,
      tranId: item.tranId,
      valId: item.valId,
      amount: totalAmount,
      currency: "BDT",
      status: item.paymentRecordStatus,
      cardType: item.cardType,
      buyerEmail: item.buyer.email,
      operatorEmail: item.batch.operatorEmail,
      cropName: item.batch.cropName,
      createdAt: createdDate,
      updatedAt: createdDate,
    });
  }

  return {
    seeded: true,
    users: SEED_USERS.length,
    crops: SEED_CROPS.length,
    batches: createdBatches.length,
    orders: sampleOrders.length,
  };
}

// Allow running directly via `npm run seed`
const isDirectRun = process.argv.includes("--run");
if (isDirectRun) {
  const force = process.argv.includes("--force");
  seedKrishiHaatDatabase({ force })
    .then((res) => {
      console.log("[KrishiHaat Seed Complete]", res);
      process.exit(0);
    })
    .catch((err) => {
      console.error("[KrishiHaat Seed Error]", err);
      process.exit(1);
    });
}
