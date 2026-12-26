// Exact voice packs mapped by model & language (Kokoro list verified from onnx-community/Kokoro-82M-v1.0-ONNX/tree/main/voices)
export const KOKORO_VOICES_BY_LANG: Record<string, string[]> = {
  "English (American)": [
    "Bella (Female)",
    "Sarah (Female)",
    "Nicole (Female)",
    "Sky (Female)",
    "Adam (Male)",
    "Michael (Male)",
    "Heart (Female)",
    "Alloy (Female)",
    "Aoede (Female)",
    "Jessica (Female)",
    "Kore (Female)",
    "Nova (Female)",
    "River (Female)",
    "Echo (Male)",
    "Eric (Male)",
    "Fenrir (Male)",
    "Liam (Male)",
    "Onyx (Male)",
    "Puck (Male)",
    "Santa (Male)",
  ],
  "English (British)": [
    "Alice (Female)",
    "Emma (Female)",
    "Isabella (Female)",
    "Lily (Female)",
    "Daniel (Male)",
    "Fable (Male)",
    "George (Male)",
    "Lewis (Male)",
  ],
  Spanish: ["Dora (Female)", "Alex (Male)", "Santa (Male)"],
  French: ["Siwis (Female)"],
  Hindi: ["Alpha (Female)", "Beta (Female)", "Omega (Male)", "Psi (Male)"],
  Italian: ["Sara (Female)", "Nicola (Male)"],
  Portuguese: ["Dora (Female)", "Alex (Male)", "Santa (Male)"],
  Japanese: [
    "Alpha (Female)",
    "Gongitsune (Female)",
    "Nezumi (Female)",
    "Tebukuro (Female)",
    "Kumo (Male)",
  ],
  Chinese: [
    "Xiaobei (Female)",
    "Xiaoni (Female)",
    "Xiaoxiao (Female)",
    "Xiaoyi (Female)",
    "Yunjian (Male)",
    "Yunxi (Male)",
    "Yunxia (Male)",
    "Yunyang (Male)",
  ],
};

export const INDIC_PARLER_VOICES_BY_LANG: Record<string, string[]> = {
  Hindi: ["Rohit (Male)", "Divya (Female)", "Aman (Male)", "Rani (Female)"],
  Tamil: ["Kavitha (Female)", "Jaya (Male)", "Arjun (Male)"],
  Telugu: ["Lalitha (Female)", "Prakash (Male)", "Kiran (Male)"],
  Bengali: ["Arjun (Male)", "Aditi (Female)", "Tapan (Male)"],
  Marathi: ["Sanjay (Male)", "Sunita (Female)", "Nikhil (Male)"],
  Gujarati: ["Ananya (Female)", "Yash (Male)", "Neha (Female)"],
  Kannada: ["Suresh (Male)", "Anu (Female)", "Chetan (Male)"],
  Malayalam: ["Anjali (Female)", "Harish (Male)", "Meera (Female)"],
  "English (Indian)": ["Thoma (Male)", "Mary (Female)", "Priya (Female)"],
};

export function getSpeakersForModelLanguage(
  modelId: string,
  repoId: string,
  language: string,
  fallbackSpeakers: string[]
): string[] {
  const lowerId = modelId.toLowerCase();
  const lowerRepo = repoId.toLowerCase();
  if (lowerId.includes("kokoro") || lowerRepo.includes("kokoro")) {
    return (
      KOKORO_VOICES_BY_LANG[language] ||
      KOKORO_VOICES_BY_LANG["English (American)"]
    );
  }
  if (lowerId.includes("indic-parler") || lowerRepo.includes("indic-parler")) {
    return (
      INDIC_PARLER_VOICES_BY_LANG[language] ||
      INDIC_PARLER_VOICES_BY_LANG["Hindi"]
    );
  }
  return fallbackSpeakers;
}
