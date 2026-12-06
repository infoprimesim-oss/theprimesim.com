// Plans dictionaries (namespace "plans"), one JSON file per site language. Keys are flat;
// {name} marks a placeholder; keys ending in _one/_few/_many/_other/… are CLDR plural forms.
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

const PLANS = { en, tr, ar, es, it, de, fr, ru, ja, zh, sr, sq };
export default PLANS;
