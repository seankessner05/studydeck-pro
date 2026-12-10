/**
 * What kind of source a note is. Lectures from Granola have no kind. Anything added by hand (a PDF, a photo or pasted
 * text) can be tagged, so the Library can show what it is and the study tools know how to use it.
 *
 * - Textbook, slides and "other" are teaching material: chat, cards, quizzes, problems and exams can all draw on them.
 * - A syllabus and a past exam are reference material: chat can search and cite them ("what does the syllabus say about
 *   the final?"), but they are never turned into cards or questions (a past exam's questions would be copied, not
 *   learned from) and they don't count as lectures in readiness or the daily plan.
 */
export const SOURCE_KINDS = ["textbook", "slides", "syllabus", "past-exam", "other"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const KIND_LABEL: Record<SourceKind, string> = {
  textbook: "Textbook",
  slides: "Slides",
  syllabus: "Syllabus",
  "past-exam": "Past exam",
  other: "Other",
};

export const isSourceKind = (v: unknown): v is SourceKind => typeof v === "string" && (SOURCE_KINDS as readonly string[]).includes(v);

/** Reference material: searchable and citable, but not a lecture to study from. */
export const isReferenceKind = (k: SourceKind | undefined): boolean => k === "syllabus" || k === "past-exam";
