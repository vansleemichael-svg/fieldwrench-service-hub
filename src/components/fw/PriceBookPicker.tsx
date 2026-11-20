import type { Database } from "@/integrations/supabase/types";

// The old pop-up price book picker was removed; parts are added through the inline list in TimeMaterial.
export type PbItem = Database["public"]["Tables"]["price_book_items"]["Row"];
