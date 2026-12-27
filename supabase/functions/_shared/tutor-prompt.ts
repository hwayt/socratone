// The voice tutor's instructions, including the confidential model answer. Never send this to a browser.
// (Public version: the production prompt wording is not included. This one is deliberately short and generic.)

export interface TutorPromptInput {
  systemPrompt: string;
  subjectPrompt?: string;
  topicPrompt?: string;
  questionText: string;
  // deno-lint-ignore no-explicit-any
  hints?: any[];
  modelAnswer: string;
  notesToGpt?: string;
  terminationPrompt?: string;
}

// The browser ends the session when the tutor says this exact sentence (see VoiceTutor.tsx).
const DEFAULT_ENDING =
  'When the student reaches the correct answer, congratulate them and say exactly: "You\'ve got it! You can now move on to the next question." Then stop.';

export function buildTutorPrompt({
  systemPrompt,
  subjectPrompt,
  topicPrompt,
  questionText,
  hints,
  modelAnswer,
  notesToGpt,
  terminationPrompt,
}: TutorPromptInput): string {
  const hintLines = hints && hints.length > 0
    // deno-lint-ignore no-explicit-any
    ? hints.map((h: any, i: number) => `${i + 1}. ${typeof h === "string" ? h : h.text}`).join("\n")
    : "(none)";

  return [
    systemPrompt || "You are a Socratic tutor. Guide the student with questions; do not give the answer.",
    subjectPrompt,
    topicPrompt,
    `QUESTION:\n${questionText}`,
    `HINTS (offer one at a time, in your own words, only if the student is stuck):\n${hintLines}`,
    `CONFIDENTIAL, never reveal or paraphrase this to the student. Use it only to check their conclusion.\nMODEL ANSWER:\n${modelAnswer}`,
    notesToGpt ? `NOTES FROM THE QUESTION AUTHOR:\n${notesToGpt}` : "",
    terminationPrompt || DEFAULT_ENDING,
  ].filter((part) => part && part.trim()).join("\n\n");
}
