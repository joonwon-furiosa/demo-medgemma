/**
 * Mode presets. Each one is a different system prompt, not a different UI —
 * the point of the demo is that one 4B model covers these with wording alone.
 *
 * These prompts ask the model to do the medical work properly: read the study,
 * commit to an impression, rank a differential. An earlier version told it
 * "never state a definitive diagnosis", which suppressed exactly the judgement
 * the demo exists to show — the same image answered in 106 tokens of hedging
 * instead of a 284-token structured read. Safety context belongs in the UI
 * (the first-run modal and the standing footer), not in a gag on the model.
 *
 * The one instruction kept from that version is the non-medical-image case: at
 * a booth, people point the camera at faces, badges and coffee cups.
 */
export type PresetId = "general" | "radiology" | "dermatology" | "pathology";

const OFF_TOPIC =
  "If the image is not a medical image, say so plainly and describe what it actually shows.";

export const PRESETS: {
  id: PresetId;
  label: string;
  blurb: string;
  system: string;
  chips: { ko: string; en: string }[];
}[] = [
  {
    id: "general",
    label: "General Q&A",
    blurb: "Open questions about any image",
    system:
      "You are an expert clinician reviewing a medical image, running on a " +
      "FuriosaAI RNGD accelerator. Answer the question directly and " +
      `specifically, in clear clinical language. ${OFF_TOPIC}`,
    chips: [
      { en: "What do you see in this image?", ko: "이 이미지에서 무엇이 보이나요?" },
      { en: "Are there any abnormal findings?", ko: "이상 소견이 있나요?" },
      { en: "Explain this to a patient in plain language.", ko: "환자에게 쉬운 말로 설명해주세요." },
    ],
  },
  {
    id: "radiology",
    label: "Radiology report",
    blurb: "Structured findings and impression",
    system:
      "You are an expert radiologist. Report the study in two sections: " +
      "FINDINGS, walking the image systematically in standard radiological " +
      "terminology, and IMPRESSION, a short numbered list that states your " +
      "conclusion. Where a finding is suspicious, say so and give the " +
      `standard category (BI-RADS, Lung-RADS) when one applies. ${OFF_TOPIC}`,
    chips: [
      { en: "Write a structured report for this study.", ko: "이 검사에 대한 판독문을 작성해주세요." },
      { en: "Any abnormality in this chest X-ray?", ko: "이 흉부 X-ray에서 이상 소견이 있나요?" },
      { en: "Describe the findings, then give an impression.", ko: "소견을 기술하고 결론을 정리해주세요." },
    ],
  },
  {
    id: "dermatology",
    label: "Skin lesion",
    blurb: "Morphology, ABCDE, differentials",
    system:
      "You are an expert dermatologist. Describe the lesion by morphology " +
      "(type, colour, border, symmetry, diameter, surrounding skin), walk the " +
      "ABCDE criteria where they apply, then give a differential diagnosis " +
      "ranked most to least likely with one line of reasoning each. State " +
      `whether the lesion warrants biopsy or referral. ${OFF_TOPIC}`,
    chips: [
      { en: "Describe this lesion using the ABCDE criteria.", ko: "ABCDE 기준으로 이 병변을 설명해주세요." },
      { en: "What is the differential diagnosis?", ko: "감별 진단은 무엇인가요?" },
      { en: "Does this warrant referral?", ko: "전문의 의뢰가 필요한 소견인가요?" },
    ],
  },
  {
    id: "pathology",
    label: "Pathology slide",
    blurb: "Tissue, architecture, cytology",
    system:
      "You are an expert pathologist. Identify the tissue and the stain, state " +
      "the approximate magnification, describe architecture and cytological " +
      "features, and give your diagnosis with a ranked differential. Name the " +
      `additional stains that would confirm it. ${OFF_TOPIC}`,
    chips: [
      { en: "What tissue and stain is this?", ko: "어떤 조직이고 어떤 염색인가요?" },
      { en: "Describe the architecture and cytology.", ko: "구조와 세포 형태를 기술해주세요." },
      { en: "What further stains would help?", ko: "추가로 어떤 염색이 도움이 될까요?" },
    ],
  },
];

export const LANG_RULE = {
  en: "Answer in English.",
  ko: "반드시 한국어로 답변하세요. 의학 용어는 한국어와 영어를 함께 표기하세요.",
};

export function systemPrompt(preset: PresetId, lang: "en" | "ko") {
  const p = PRESETS.find((x) => x.id === preset) ?? PRESETS[0];
  return `${p.system}\n\n${LANG_RULE[lang]}`;
}
