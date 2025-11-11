import { supabase } from "../lib/supabaseClient.js";

export async function checkCredits(req, res, next) {
  try {
    if (!supabase) {
      return res.status(503).json({ error: "Supabase is not configured." });
    }

    const userId = req.headers["x-user-id"];

    if (!userId) {
      return res.status(400).json({ error: "Chybí hlavička x-user-id." });
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("credits_remaining")
      .eq("id", userId)
      .single();

    if (profileError) {
      return res.status(500).json({ error: "Nelze načíst profil uživatele." });
    }

    if (!profile) {
      return res.status(404).json({ error: "Profil uživatele nebyl nalezen." });
    }

    if (profile.credits_remaining > 0) {
      const newCredits = profile.credits_remaining - 1;

      const { error: updateError } = await supabase
        .from("profiles")
        .update({ credits_remaining: newCredits })
        .eq("id", userId);

      if (updateError) {
        return res.status(500).json({ error: "Nepodařilo se odečíst kredit." });
      }

      return next();
    }

    return res.status(403).json({ error: "Nedostatek kreditů. Prosím, upgradujte plán." });
  } catch (e) {
    return res.status(500).json({ error: "Neočekávaná chyba v middleware." });
  }
}


