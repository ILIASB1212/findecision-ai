import { french } from "./fr";

export type Language = "en" | "fr";
let active: Language = "en";
try {
  if (localStorage.getItem("findecision.language") === "fr") active = "fr";
} catch {
  /* Storage may be unavailable. */
}
document.documentElement.lang = active;
export function language() {
  return active;
}
export function setLanguage(next: Language) {
  active = next;
  document.documentElement.lang = next;
  try {
    localStorage.setItem("findecision.language", next);
  } catch {
    /* Session only. */
  }
}
export function t(english: string) {
  if (active === "en") return english;
  const key = english.trim();
  return Object.hasOwn(french, key)
    ? english.replace(key, french[key])
    : english;
}
export function localDecimal(text: string) {
  return active === "fr"
    ? text.replaceAll(",", "\u202f").replace(".", ",")
    : text;
}
