require('dotenv').config();
import "dotenv/config";
import express from "express";
import cors from "cors";
import bodyParser from "body-parser";
import { supabase } from "./lib/supabaseClient.js";
import { checkCredits } from "./middleware/checkCredits.js";
import { generateContent } from "./services/aiService.js";
import Stripe from "stripe";

// Robustní kontrola env proměnných - varování místo pádu
function checkEnvVars() {
  const required = ["SUPABASE_URL", "STRIPE_SECRET_KEY", "OPENAI_API_KEY"];
  const missing = required.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    console.warn(
      `⚠️  WARNING: Missing environment variable(s): ${missing.join(", ")}.`,
    );
    console.warn(
      `⚠️  Server will start, but some features may not work correctly.`,
    );
    return false;
  }
  return true;
}

const envValid = checkEnvVars();

const app = express();
const PORT = process.env.PORT || 3001;

// Robustní inicializace Stripe s try-catch
let stripe = null;
try {
  const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
  if (stripeSecretKey) {
    stripe = new Stripe(stripeSecretKey);
    console.log("✓ Stripe initialized successfully");
  } else {
    console.warn("⚠️  STRIPE_SECRET_KEY not found - Stripe features disabled");
  }
} catch (err) {
  console.warn("⚠️  Failed to initialize Stripe:", err.message);
  console.warn("⚠️  Stripe features will be disabled");
}

const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const corsOptions = {
  origin: allowedOrigins,
  credentials: true,
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "x-user-id", "Authorization"],
};

app.use(cors(corsOptions));
app.options("*", cors(corsOptions));

// Stripe webhook must be able to read raw body for signature verification.
// Declare webhook route BEFORE JSON body parser.
app.post("/webhook/stripe", express.raw({ type: "application/json" }), async (req, res) => {
  if (!stripe) {
    return res.status(503).send("Stripe not configured");
  }
  
  const sig = req.headers["stripe-signature"];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  try {
    if (!webhookSecret) {
      return res.status(500).send("Webhook secret not configured");
    }
    const event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);

    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const userId = session?.metadata?.userId;

      if (userId) {
        // Update plan_status and add 100 credits
        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("credits_remaining")
          .eq("id", userId)
          .single();

        if (!profileError && profile) {
          const newCredits = (profile.credits_remaining || 0) + 100;
          await supabase
            .from("profiles")
            .update({ plan_status: "PRO", credits_remaining: newCredits })
            .eq("id", userId);
        }
      }
    }

    return res.status(200).send("ok");
  } catch (err) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }
});

// JSON body parser for other routes
app.use(bodyParser.json());

// Health check
app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

// 3.2 AI Route skeleton with middleware that decrements credits
app.post("/api/generate", checkCredits, async (req, res) => {
  const { inputText, tone } = req.body || {};
  const userId = req.headers["x-user-id"];

  if (!inputText) {
    return res.status(400).json({ error: "Chybí inputText v těle požadavku." });
  }
  if (!userId) {
    return res.status(400).json({ error: "Chybí hlavička x-user-id." });
  }

  try {
    const output = await generateContent(inputText, tone);

    const { error: insertError } = await supabase
      .from("history")
      .insert([
        {
          user_id: userId,
          input_text: inputText,
          output_json: output,
        },
      ]);

    if (insertError) {
      return res.status(500).json({ error: "Nelze uložit historii generování." });
    }

    return res.status(200).json(output);
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Chyba AI generování." });
  }
});

// 5.1 Create Stripe Checkout Session
app.post("/api/create-checkout-session", async (req, res) => {
  if (!stripe) {
    return res.status(503).json({ error: "Stripe not configured" });
  }
  
  try {
    const { userId, planId } = req.body || {};
    if (!userId) {
      return res.status(400).json({ error: "Missing userId" });
    }

    // For demo, we build the price inline (4.99 EUR / month)
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: "eur",
            unit_amount: 499,
            recurring: { interval: "month" },
            product_data: { name: "Content Catalyst PRO" },
          },
          quantity: 1,
        },
      ],
      metadata: { userId, planId: planId || "PRO" },
      success_url: process.env.STRIPE_SUCCESS_URL || "http://localhost:5173/checkout/success",
      cancel_url: process.env.STRIPE_CANCEL_URL || "http://localhost:5173/checkout/cancel",
    });

    return res.json({ url: session.url });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Stripe session error" });
  }
});

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Server listening on port ${PORT}`);
});


