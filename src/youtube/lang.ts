/**
 * Which comment text the channel owner reads as is (English, Telugu, Hindi): no Translate button there. Text mostly in
 * Telugu or Devanagari letters, or with no letters at all (emoji, numbers, links). Latin text keeps the button: it may be
 * English, Spanish, or Telugu typed in English letters, and only Claude can tell. Shared by the server and studio-ui.
 */
export const ownerReads = (text: string) => {
  const letters = text.replace(/https?:\/\/\S+/g, '').match(/\p{L}/gu) ?? [];
  if (letters.length < 2) return true;
  return letters.filter((c) => /[\u0C00-\u0C7F\u0900-\u097F]/.test(c)).length / letters.length > 0.5;
};
