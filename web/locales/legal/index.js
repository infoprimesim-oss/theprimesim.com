// Namespace "legal" — one JSON per language; en.json is the source and the fallback.
import en from "./en.json";
import tr from "./tr.json";
import ar from "./ar.json";
import es from "./es.json";
import it from "./it.json";
import de from "./de.json";
import fr from "./fr.json";
import ru from "./ru.json";
import ja from "./ja.json";
import zh from "./zh.json";
import sr from "./sr.json";
import sq from "./sq.json";

export default { en, tr, ar, es, it, de, fr, ru, ja, zh, sr, sq };

// Legal texts are rendered on the server only (not shipped to the browser with every page).
export const lazy = true;
