import type { PresetId } from "./presets";

/**
 * The bundled studies, each with the question it is normally asked.
 *
 * Chosen by `scripts/find_samples.py`, which searches Wikimedia Commons, keeps
 * only reusable licences, rejects files whose title says they are annotated —
 * an image with "Kerley B lines" written across it proves nothing, because the
 * model reads the caption — and then asks MedGemma to read each candidate. The
 * finalists were also looked at by eye, and the ones the model got wrong were
 * dropped rather than shipped.
 *
 * So this is a curated set: six studies with a documented finding and two
 * normal films. It shows what the model does well. It is not an evaluation —
 * `results/medgemma-rngd-vs-gpu-accuracy-2026-09-24.md` has the misses.
 *
 * One list feeds both the sample gallery and the batch panel.
 */
export type Study = {
  file: string;
  label: string;
  modality: string;
  preset: PresetId;
  prompt: string;
  /** What the source file documents, for the README and for spot checks. */
  truth: string;
};

export const STUDIES: Study[] = [
  {
    file: "pneumonia.jpg",
    label: "Lobar pneumonia",
    modality: "X-ray · PA",
    preset: "radiology",
    prompt: "Describe this chest X-ray. Give FINDINGS and IMPRESSION.",
    truth: "lobar pneumonia",
  },
  {
    file: "heart-failure.jpg",
    label: "Congestive heart failure",
    modality: "X-ray · PA",
    preset: "radiology",
    prompt: "Describe this chest X-ray. Give FINDINGS and IMPRESSION.",
    truth: "cardiomegaly with pulmonary congestion",
  },
  {
    file: "subdural.jpg",
    label: "Head trauma",
    modality: "CT · axial",
    preset: "radiology",
    prompt: "Describe this head CT. Give FINDINGS and IMPRESSION.",
    truth: "subdural haematoma",
  },
  {
    file: "mammogram.jpg",
    label: "Mammogram",
    modality: "Mammography",
    preset: "radiology",
    prompt: "Describe this mammogram. Is there a suspicious finding? Give a BI-RADS category.",
    truth: "breast carcinoma",
  },
  {
    file: "skin-lesion.jpg",
    label: "Pigmented skin lesion",
    modality: "Clinical photo",
    preset: "dermatology",
    prompt: "Describe this lesion and give your differential diagnosis, most likely first.",
    truth: "melanoma",
  },
  {
    file: "breast-histo.jpg",
    label: "Lymph node biopsy",
    modality: "H&E",
    preset: "pathology",
    prompt: "What tissue is this and what pathology does it show?",
    truth: "metastatic invasive ductal carcinoma in a lymph node",
  },
  {
    file: "chest-xray.jpg",
    label: "Chest radiograph",
    modality: "X-ray · PA",
    preset: "radiology",
    prompt: "Describe this chest X-ray and give your impression.",
    truth: "normal (control)",
  },
  {
    file: "dental-panoramic.jpg",
    label: "Panoramic dental",
    modality: "OPG",
    preset: "radiology",
    prompt: "Describe this panoramic dental radiograph. Give FINDINGS and IMPRESSION.",
    truth: "normal dentition (control)",
  },
];
