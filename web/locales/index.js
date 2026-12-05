// i18n namespace registry — ONE line per namespace:
//
//     export * as <namespace> from "./<namespace>";
//
// A namespace is a folder web/locales/<namespace>/ with one JSON file per language (en.json is the
// source and the fallback; the other 11 are optional while a translation is in progress) and an
// index.js whose default export maps language code → dictionary:
//
//     import en from "./en.json"; import tr from "./tr.json"; …
//     export default { en, tr, … };
//
// Optional in a namespace's index.js:  export const lazy = true;
//   → the namespace is NOT sent to the browser with every page; load it in a Server Component with
//     getT("<ns>") from lib/i18n-server.js (used for the long help articles and the legal texts).
// Everything else is available through useT("<ns>") in Client Components and getT("<ns>") on the server.
export * as common from "./common";
export * as home from "./home";
export * as buy from "./buy";
export * as order from "./order";
export * as esims from "./esims";
export * as wallet from "./wallet";
export * as account from "./account";
export * as support from "./support";
export * as calls from "./calls";
export * as reviews from "./reviews";
export * as help from "./help";
export * as legal from "./legal";
// export * as plans from "./plans";   // ← registered when feat/plans is merged
