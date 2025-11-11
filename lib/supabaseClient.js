import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

// Robustní inicializace Supabase s varováním místo pádu
let supabase = null;

try {
  if (!supabaseUrl) {
    console.warn("⚠️  SUPABASE_URL is not defined in environment variables.");
    console.warn("⚠️  Supabase features will be disabled");
  } else if (!supabaseAnonKey) {
    console.warn("⚠️  SUPABASE_ANON_KEY is not defined in environment variables.");
    console.warn("⚠️  Supabase features will be disabled");
  } else {
    supabase = createClient(supabaseUrl, supabaseAnonKey);
    console.log("✓ Supabase initialized successfully");
  }
} catch (err) {
  console.warn("⚠️  Failed to initialize Supabase:", err.message);
  console.warn("⚠️  Supabase features will be disabled");
}

// Export fallback object s no-op funkcemi, aby server nepadl
export { supabase };


