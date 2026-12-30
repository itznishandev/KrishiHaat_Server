import mongoose from "mongoose";
import { GoogleGenAI } from "@google/genai";
import { config } from "../../config/env.js";
import { connectDB } from "../../config/db.js";
import { AppError } from "../../middlewares/error.middleware.js";
import { Batch } from "../batch/batch.model.js";
import { Crop } from "../crop/crop.model.js";

const KRISHIHAAT_SYSTEM_INSTRUCTION = `You are KrishiHaat AI, a knowledgeable and warm Bangladeshi farm-to-home produce advisor built exclusively for the KrishiHaat harvest pre-order platform.
Rules:
1. Stay strictly focused on Bangladeshi seasonal harvests, pre-ordering farm batches, crop quality, storage & ripening tips, traditional Bangladeshi recipes, and fair farmer-to-home pricing in BDT (৳) and kilograms (kg).
2. If a user asks an unrelated off-topic question (coding, politics, general trivia), politely steer them back to seasonal farm produce and KrishiHaat harvest batches.
3. Ground every batch recommendation strictly in the LIVE OPEN BATCHES provided in the context. Never invent fake batch titles, fake prices, or unavailable crops.
4. Reply in the same language the user used (Bangla if they wrote in Bangla, English if they wrote in English). Keep responses clear, practical, and concise (under 180 words).`;

function getGeminiClient() {
  if (!config.geminiApiKey || config.geminiApiKey === "your_google_gemini_api_key") {
    return null;
  }
  return new GoogleGenAI({ apiKey: config.geminiApiKey });
}

async function generateWithGeminiCascade(client, contents, genConfig) {
  const candidateModels = [
    ...new Set([
      config.geminiModel || "gemini-3.5-flash-lite",
      "gemini-3.5-flash-lite",
      "gemini-3-flash-preview",
      "gemini-2.5-flash",
    ]),
  ];

  let lastErr = null;
  for (const modelName of candidateModels) {
    try {
      const response = await client.models.generateContent({
        model: modelName,
        contents,
        config: genConfig,
      });
      return { response, modelName };
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || "");
      const code = err?.status || err?.statusCode || 0;
      // Cascade to next available Gemini model on 404 (retired), 503 (high demand), or 500
      if (
        code === 404 ||
        code === 503 ||
        code === 500 ||
        /not found|no longer available|high demand|unavailable|overloaded/i.test(msg)
      ) {
        continue;
      }
      throw err;
    }
  }
  throw lastErr || new Error("No supported Gemini model available.");
}

function matchRelevantBatches(openBatches, userPrompt) {
  const q = String(userPrompt || "").toLowerCase();
  const tokens = q
    .split(/[^a-z0-9\u0980-\u09FF]+/i)
    .filter((w) => w.length >= 3);

  // Bangla-to-English common produce keyword map for smart matching
  const bnMap = [
    { re: /আম|হিমসাগর|আম্রপালি|mango/i, term: "mango" },
    { re: /লিচু|lychee|litchi/i, term: "lychee" },
    { re: /চাল|ধান|চিনিগুড়া|কাটারিভোগ|rice/i, term: "rice" },
    { re: /মধু|দই|ঘি|honey|dairy|doi/i, term: "honey" },
    { re: /ইলিশ|মাছ|fish|hilsa/i, term: "hilsa" },
    { re: /মরিচ|মসলা|spice|chilli/i, term: "chilli" },
    { re: /আলু|সবজি|vegetable|potato/i, term: "potato" },
    { re: /রাজশাহী|rajshahi/i, term: "rajshahi" },
    { re: /দিনাজপুর|dinajpur/i, term: "dinajpur" },
    { re: /সাতক্ষীরা|সুন্দরবন|satkhira|sundarban/i, term: "satkhira" },
    { re: /বগুড়া|bogura/i, term: "bogura" },
    { re: /চাঁদপুর|chandpur/i, term: "chandpur" },
  ];

  const expandedTerms = new Set(tokens);
  for (const entry of bnMap) {
    if (entry.re.test(q)) expandedTerms.add(entry.term);
  }

  // Extract budget hint e.g. "under 150" or "below 200"
  const budgetMatch = q.match(/(?:under|below|max|within|বাজেট|কম)\s*(\d{2,4})/i);
  const maxPrice = budgetMatch ? Number(budgetMatch[1]) : null;

  const scored = openBatches.map((b) => {
    let score = 0;
    const hay = `${b.title} ${b.cropName} ${b.category} ${b.district} ${b.farmName}`.toLowerCase();
    for (const term of expandedTerms) {
      if (hay.includes(term)) score += 3;
    }
    if (maxPrice && b.pricePerKg <= maxPrice) score += 2;
    if (maxPrice && b.pricePerKg > maxPrice) score -= 2;
    return { batch: b, score };
  });

  scored.sort((a, b) => b.score - a.score || a.batch.pricePerKg - b.batch.pricePerKg);

  const positive = scored.filter((s) => s.score > 0).map((s) => s.batch);
  if (positive.length > 0) return positive.slice(0, 3);
  return openBatches.slice(0, 3);
}

function buildGroundedFallbackChatReply(message, matchedBatches, allOpenCount) {
  const isBangla = /[\u0980-\u09FF]/.test(message);

  if (matchedBatches.length === 0) {
    return isBangla
      ? "বর্তমানে KrishiHaat-এ কোনো খোলা হার্ভেস্ট ব্যাচ অবশিষ্ট নেই। নতুন মৌসুমি ফসলের ব্যাচ দেখতে কিছুক্ষণ পর আবার চেক করুন।"
      : "There are currently no open harvest batches with remaining capacity on KrishiHaat. Please check back shortly as verified cooperatives post upcoming harvests.";
  }

  const lines = matchedBatches.map((b, idx) => {
    const dateStr = new Date(b.harvestDate).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    return isBangla
      ? `${idx + 1}. ${b.title} (${b.district} · ${b.farmName}) — প্রতি কেজি ৳${b.pricePerKg}, ন্যূনতম অর্ডার ${b.minOrderKg} কেজি, বাকি আছে ${b.availableKg} কেজি (হার্ভেস্ট: ${dateStr})`
      : `${idx + 1}. ${b.title} (${b.district} · ${b.farmName}) — BDT ${b.pricePerKg}/kg, min order ${b.minOrderKg} kg, ${b.availableKg} kg left (harvest on ${dateStr})`;
  });

  if (isBangla) {
    return `KrishiHaat-এর বর্তমান ${allOpenCount}টি চালু হার্ভেস্ট ব্যাচ থেকে আপনার চাহিদার সাথে সবচেয়ে মানানসই ফসলগুলো নিচে দেওয়া হলো:\n\n${lines.join(
      "\n"
    )}\n\nসরাসরি কৃষক সমবায় থেকে তাজা ফসল পেতে নিচের যেকোনো ব্যাচে ক্লিক করে কেজি হিসেবে প্রি-অর্ডার করতে পারেন।`;
  }

  return `Based on KrishiHaat's ${allOpenCount} live open harvest batches, here are the strongest farm-direct options matching your request:\n\n${lines.join(
    "\n"
  )}\n\nEach batch is shipped straight from a verified cooperative after harvest with zero middlemen. Select any batch card below to calculate your exact kg total and pre-order.`;
}

export async function harvestAssistantChatService({ message, history = [] }) {
  await connectDB();

  const cleanMessage = String(message || "").trim();
  if (!cleanMessage) {
    throw new AppError(400, "Please enter a question for the Harvest Assistant.");
  }
  if (cleanMessage.length > 800) {
    throw new AppError(400, "Message is too long (maximum 800 characters).");
  }

  const [openBatches, activeCrops] = await Promise.all([
    Batch.find({ status: "open", availableKg: { $gt: 0 } })
      .sort({ harvestDate: 1 })
      .limit(18)
      .lean(),
    Crop.find({ isActive: true }).select("name category season").lean(),
  ]);

  const recommendedBatches = matchRelevantBatches(openBatches, cleanMessage);

  const batchContext = openBatches.map((b) => ({
    id: String(b._id),
    title: b.title,
    crop: b.cropName,
    category: b.category,
    district: b.district,
    farmName: b.farmName,
    pricePerKgBDT: b.pricePerKg,
    minOrderKg: b.minOrderKg,
    deliveryChargeBDT: b.deliveryCharge,
    availableKg: b.availableKg,
    harvestDate: new Date(b.harvestDate).toISOString().split("T")[0],
  }));

  const client = getGeminiClient();
  if (client) {
    try {
      const recentTurns = Array.isArray(history)
        ? history
            .slice(-4)
            .map(
              (h) =>
                `${h.role === "assistant" ? "Assistant" : "Buyer"}: ${String(
                  h.content || ""
                ).slice(0, 300)}`
            )
            .join("\n")
        : "";

      const prompt = `LIVE OPEN HARVEST BATCHES ON KRISHIHAAT (${openBatches.length} total):
${JSON.stringify(batchContext)}

ACTIVE CROPS IN CATALOG:
${activeCrops.map((c) => `${c.name} (${c.category}, ${c.season})`).join("; ")}

${recentTurns ? `RECENT CONVERSATION:\n${recentTurns}\n` : ""}
BUYER QUESTION: ${cleanMessage}`;

      const { response, modelName } = await generateWithGeminiCascade(
        client,
        prompt,
        {
          systemInstruction: KRISHIHAAT_SYSTEM_INSTRUCTION,
          temperature: 0.45,
          maxOutputTokens: 450,
        }
      );

      const replyText = String(response?.text || "").trim();
      if (replyText) {
        return {
          reply: replyText,
          recommendedBatches: recommendedBatches.map((b) => ({
            _id: String(b._id),
            title: b.title,
            cropName: b.cropName,
            category: b.category,
            district: b.district,
            farmName: b.farmName,
            pricePerKg: b.pricePerKg,
            minOrderKg: b.minOrderKg,
            availableKg: b.availableKg,
            harvestDate: b.harvestDate,
            image: b.image,
          })),
          source: modelName,
        };
      }
    } catch (err) {
      const status = err?.status || err?.statusCode || 0;
      const msg = String(err?.message || "");
      if (status === 429 || /quota|rate|resource_exhausted/i.test(msg)) {
        return {
          reply: buildGroundedFallbackChatReply(
            cleanMessage,
            recommendedBatches,
            openBatches.length
          ),
          recommendedBatches: recommendedBatches.map((b) => ({
            _id: String(b._id),
            title: b.title,
            cropName: b.cropName,
            category: b.category,
            district: b.district,
            farmName: b.farmName,
            pricePerKg: b.pricePerKg,
            minOrderKg: b.minOrderKg,
            availableKg: b.availableKg,
            harvestDate: b.harvestDate,
            image: b.image,
          })),
          source: "grounded-catalog-fallback",
          notice:
            "Gemini free-tier quota was reached; showing live database-grounded recommendations.",
        };
      }
      console.warn("[KrishiHaat AI Warning]", msg);
    }
  }

  return {
    reply: buildGroundedFallbackChatReply(
      cleanMessage,
      recommendedBatches,
      openBatches.length
    ),
    recommendedBatches: recommendedBatches.map((b) => ({
      _id: String(b._id),
      title: b.title,
      cropName: b.cropName,
      category: b.category,
      district: b.district,
      farmName: b.farmName,
      pricePerKg: b.pricePerKg,
      minOrderKg: b.minOrderKg,
      availableKg: b.availableKg,
      harvestDate: b.harvestDate,
      image: b.image,
    })),
    source: "krishihaat-catalog-engine",
  };
}

export async function generateStorageAndRecipeTipsService({ batchId }) {
  await connectDB();

  if (!mongoose.Types.ObjectId.isValid(batchId)) {
    throw new AppError(404, "Harvest batch not found.");
  }

  const batch = await Batch.findById(batchId).lean();
  if (!batch) {
    throw new AppError(404, "Harvest batch not found.");
  }

  const client = getGeminiClient();
  if (client) {
    try {
      const prompt = `Provide authentic Bangladeshi home storage guidance and two simple traditional recipe ideas for this specific KrishiHaat harvest batch:
- Batch: ${batch.title}
- Crop: ${batch.cropName} (${batch.category})
- Origin District: ${batch.district}
- Farm Cooperative: ${batch.farmName}

Return strict JSON with keys:
{
  "storageHeadline": "1 short sentence",
  "storageSteps": ["step 1", "step 2", "step 3"],
  "freshnessCheck": "how to check peak ripeness/quality on arrival",
  "recipes": [
    { "name": "Recipe 1 name", "summary": "1-2 sentences how to prepare" },
    { "name": "Recipe 2 name", "summary": "1-2 sentences how to prepare" }
  ]
}`;

      const { response, modelName } = await generateWithGeminiCascade(
        client,
        prompt,
        {
          systemInstruction: KRISHIHAAT_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          temperature: 0.4,
        }
      );

      const parsed = JSON.parse(String(response?.text || "{}"));
      if (parsed?.storageSteps && Array.isArray(parsed.recipes)) {
        return { tips: parsed, source: modelName };
      }
    } catch (err) {
      console.warn("[KrishiHaat AI Tips Fallback]", err?.message);
    }
  }

  // Category-aware authentic Bangladeshi fallback tips grounded in batch fields
  const categoryGuides = {
    Fruit: {
      storageHeadline: `Unpack ${batch.cropName} from crates immediately upon arrival from ${batch.district}.`,
      storageSteps: [
        "Spread unripe fruit in a single layer on newspaper or woven bamboo trays in a cool, ventilated room away from direct sun.",
        "Never refrigerate before ripening; once fragrant and yielding gently at the stem, transfer to the crisper drawer for 4–5 days.",
        "Wash under running water only right before slicing so natural skin bloom protects freshness.",
      ],
      freshnessCheck: `Look for natural sweet aroma near the stem and supple skin without dark pressure bruises.`,
      recipes: [
        {
          name: `${batch.cropName} & Chira Doi Bowl`,
          summary: `Layer chilled slices of ${batch.district} ${batch.cropName} over washed flattened rice (chira), Bogura mishti doi, and a pinch of toasted sesame.`,
        },
        {
          name: "Deshi Aam-Dudh / Seasonal Fruit Lassi",
          summary: `Blend ripe ${batch.cropName} pulp with chilled yogurt, a touch of Sundarbans honey, and crushed green cardamom.`,
        },
      ],
    },
    "Rice & Grain": {
      storageHeadline: `Keep ${batch.cropName} sealed dry to preserve its signature ${batch.district} volatile aroma.`,
      storageSteps: [
        "Transfer from jute sacks into airtight food-grade glass or heavy steel containers within 24 hours.",
        "Tuck 3–4 dried bay leaves (tejpata) and whole dried neem leaves or dry red chillies inside to deter weevils naturally.",
        "Store in a dark pantry shelf away from stove steam; aromatic grains retain peak fragrance for 6–8 months.",
      ],
      freshnessCheck: "Rub a few raw grains between warm palms—authentic newly milled grain releases an immediate nutty floral scent.",
      recipes: [
        {
          name: `Shahi ${batch.cropName} Morog Polao`,
          summary: `Rinse gently twice, soak 20 minutes, and simmer in ghee with whole cinnamon, cardamom, and tender chicken broth at a 1:1.75 grain-to-water ratio.`,
        },
        {
          name: "Kheer / Gur Payesh",
          summary: `Slow-simmer a handful of ${batch.cropName} in reduced full-cream milk with date palm jaggery (khejurer gur) and bay leaf.`,
        },
      ],
    },
    "Honey & Dairy": {
      storageHeadline: `Store ${batch.cropName} from ${batch.district} cleanly to protect natural enzymes.`,
      storageSteps: [
        "For raw forest honey, keep tightly capped in glass at room temperature—never refrigerate, as cold accelerates natural glucose crystallization.",
        "For dairy/ghee/doi, refrigerate immediately at 4°C and always scoop with a completely dry spoon.",
        "If raw honey crystallizes in cool weather, place the jar in warm (not boiling) water for 10 minutes.",
      ],
      freshnessCheck: "Pure raw honey carries floral forest notes with light natural pollen effervescence at the top.",
      recipes: [
        {
          name: "Warm Lemon-Ginger Morning Tonic",
          summary: `Stir one spoon of ${batch.cropName} into lukewarm water with crushed deshi ginger and Kagzi lime.`,
        },
        {
          name: "Traditional Pitha Glaze",
          summary: `Drizzle ${batch.cropName} generously over warm chitoi or bhapa pitha with grated coconut.`,
        },
      ],
    },
    Fish: {
      storageHeadline: `Maintain cold-chain handling as soon as your ${batch.district} ${batch.cropName} arrives.`,
      storageSteps: [
        "Pat dry without soaking in tap water (prolonged washing leaches prized natural oils), portion into meal-sized cuts, and wrap tightly.",
        "Freeze at -18°C within 1 hour of delivery if not cooking the same day; consume within 3–4 weeks for peak flavour.",
        "Thaw slowly overnight inside the refrigerator rather than in warm water.",
      ],
      freshnessCheck: "Bright firm eyes, crimson gills, and clean riverine aroma confirm prime catch quality.",
      recipes: [
        {
          name: `Shorshe ${batch.cropName}`,
          summary: `Simmer steaks gently in freshly stone-ground yellow & black mustard paste, green chillies, turmeric, and pungent mustard oil.`,
        },
        {
          name: "Bhapa Steamed Tiffin Box",
          summary: `Coat cuts with mustard-yogurt paste and steam inside a sealed steel tiffin carrier for 15 minutes.`,
        },
      ],
    },
  };

  const defaultGuide = {
    storageHeadline: `Store ${batch.cropName} from ${batch.district} in a cool, dry, well-ventilated spot.`,
    storageSteps: [
      "Inspect your batch on delivery and remove any moisture from outer transit wrapping.",
      "Store in breathable baskets or dry airtight jars depending on moisture level, away from direct sunlight.",
      "Use older portions first and keep away from strong-smelling pantry spices.",
    ],
    freshnessCheck: `Vibrant natural colour, firm texture, and clean farm aroma from ${batch.farmName}.`,
    recipes: [
      {
        name: `Homestyle ${batch.cropName} Bhorta`,
        summary: `Roast or steam ${batch.cropName} lightly and mash by hand with mustard oil, crisp shallots, fresh coriander, and roasted dry chilli.`,
      },
      {
        name: `Seasonal ${batch.district} Farmhouse Curry`,
        summary: `Cook gently with tempering of panch phoron, turmeric, and seasonal greens over steamed rice.`,
      },
    ],
  };

  return {
    tips: categoryGuides[batch.category] || defaultGuide,
    source: "krishihaat-agronomy-guide",
  };
}

export async function operatorBatchAdvisorService({
  cropId,
  cropName,
  category,
  district,
  harvestDate,
  keywords,
  farmName,
}) {
  await connectDB();

  let resolvedCropName = String(cropName || "").trim();
  let resolvedCategory = String(category || "Fruit").trim();

  if (cropId && mongoose.Types.ObjectId.isValid(cropId)) {
    const cropDoc = await Crop.findById(cropId).lean();
    if (cropDoc) {
      resolvedCropName = cropDoc.name;
      resolvedCategory = cropDoc.category;
    }
  }

  if (!resolvedCropName) {
    throw new AppError(400, "Please select a crop first to generate AI batch suggestions.");
  }

  const cleanDistrict = String(district || "Rajshahi").trim();
  const cleanKeywords = String(keywords || "naturally ripened, chemical-free, crate packed").trim();

  // Query real pricing from existing batches of same crop or category
  const comparableBatches = await Batch.find({
    $or: [{ cropName: resolvedCropName }, { category: resolvedCategory }],
  })
    .select("cropName district pricePerKg minOrderKg deliveryCharge status")
    .limit(20)
    .lean();

  const sameCropPrices = comparableBatches
    .filter((b) => b.cropName.toLowerCase() === resolvedCropName.toLowerCase())
    .map((b) => b.pricePerKg);
  const poolPrices =
    sameCropPrices.length > 0
      ? sameCropPrices
      : comparableBatches.map((b) => b.pricePerKg);

  const rangeMin =
    poolPrices.length > 0 ? Math.round(Math.min(...poolPrices) * 0.95) : 95;
  const rangeMax =
    poolPrices.length > 0 ? Math.round(Math.max(...poolPrices) * 1.05) : 160;
  const recommendedPricePerKg =
    poolPrices.length > 0
      ? Math.round(poolPrices.reduce((a, b) => a + b, 0) / poolPrices.length)
      : 120;

  const client = getGeminiClient();
  if (client) {
    try {
      const prompt = `Help a verified Bangladeshi farmer cooperative write an honest, appealing KrishiHaat harvest batch listing and suggest a fair direct-to-buyer price per kg in BDT.
Details:
- Crop: ${resolvedCropName} (${resolvedCategory})
- Origin District: ${cleanDistrict}
- Farm Cooperative: ${farmName || "Verified Farmer Group"}
- Expected Harvest Date: ${harvestDate || "Upcoming season"}
- Grower Notes / Keywords: ${cleanKeywords}
- Current KrishiHaat platform benchmark for ${resolvedCropName}/${resolvedCategory}: min BDT ${rangeMin}/kg, avg BDT ${recommendedPricePerKg}/kg, max BDT ${rangeMax}/kg across ${comparableBatches.length} batches.

Return strict JSON:
{
  "suggestedTitle": "Concise authentic title under 65 chars mentioning district & crop",
  "description": "3-4 sentences covering orchard/field origin, natural cultivation/quality, and protective transit packing",
  "recommendedPricePerKg": number,
  "rangeMin": number,
  "rangeMax": number,
  "pricingRationale": "1-2 sentences explaining why this BDT/kg price is fair for both farmer and buyer"
}`;

      const { response, modelName } = await generateWithGeminiCascade(
        client,
        prompt,
        {
          systemInstruction: KRISHIHAAT_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          temperature: 0.5,
        }
      );

      const parsed = JSON.parse(String(response?.text || "{}"));
      if (parsed?.suggestedTitle && parsed?.description) {
        return {
          suggestion: {
            suggestedTitle: parsed.suggestedTitle,
            description: parsed.description,
            recommendedPricePerKg:
              Number(parsed.recommendedPricePerKg) || recommendedPricePerKg,
            rangeMin: Number(parsed.rangeMin) || rangeMin,
            rangeMax: Number(parsed.rangeMax) || rangeMax,
            pricingRationale:
              parsed.pricingRationale ||
              `Benchmarked against ${comparableBatches.length} live KrishiHaat batches in ${resolvedCategory}.`,
          },
          source: modelName,
        };
      }
    } catch (err) {
      console.warn("[KrishiHaat Operator AI Fallback]", err?.message);
    }
  }

  return {
    suggestion: {
      suggestedTitle: `${cleanDistrict} ${resolvedCropName} — Direct Farm Harvest`,
      description: `Harvested directly from ${
        farmName || `${cleanDistrict} grower orchards`
      } in ${cleanDistrict}, featuring ${cleanKeywords}. Picked at peak maturity on the scheduled harvest morning with zero carbide or artificial preservatives. Packed in ventilated shock-protected crates for safe doorstep delivery across Bangladesh.`,
      recommendedPricePerKg,
      rangeMin,
      rangeMax,
      pricingRationale:
        comparableBatches.length > 0
          ? `Calculated from ${comparableBatches.length} comparable ${resolvedCategory} batches on KrishiHaat (BDT ${rangeMin}–${rangeMax}/kg), cutting out 3–4 wholesale middlemen.`
          : `Fair farm-gate benchmark for ${cleanDistrict} ${resolvedCropName}, giving growers strong margins while staying below retail market rates.`,
    },
    source: "krishihaat-market-benchmark",
  };
}
