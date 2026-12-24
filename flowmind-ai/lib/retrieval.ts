import { chunkText } from "./ingest";

/**
 * Keyword retrieval (BM25) over a chatbot's documents.
 *
 * Picks the passages that actually relate to the question and reports which
 * documents they came from, so replies can cite sources without needing an
 * embeddings provider or a vector database.
 */

export interface KnowledgeDocument {
  name: string;
  content: string;
}

export interface Retrieval {
  context: string;
  /** Documents whose passages matched the question. Empty when nothing matched. */
  sources: string[];
}

const STOPWORDS = new Set(
  (
    "a an and are as at be but by can could do does for from has have how i if in is it its me my of on or our " +
    "so that the their there they this to was we what when where which who why will with would you your hi hello " +
    "hey please thanks kya hai hain ka ki ke ko se mein par aur ya"
  ).split(" "),
);

function tokenize(text: string): string[] {
  // Split on anything that is not a letter or digit in Latin, Arabic-script or Devanagari text.
  return text
    .toLowerCase()
    .split(/[^a-z0-9\u00c0-\u024f\u0600-\u06ff\u0900-\u097f]+/)
    .filter((word) => word.length > 1 && !STOPWORDS.has(word))
    .map((word) => (word.length > 4 && word.endsWith("s") ? word.slice(0, -1) : word));
}

const MAX_CONTEXT = 7_000;
const MAX_PASSAGES = 5;

export function retrieve(question: string, documents: KnowledgeDocument[]): Retrieval {
  const passages = documents.flatMap((document) =>
    chunkText(document.content).map((text) => ({ name: document.name, text, terms: tokenize(text) })),
  );
  if (passages.length === 0) return { context: "", sources: [] };

  const query = Array.from(new Set(tokenize(question)));
  const averageLength = passages.reduce((sum, p) => sum + p.terms.length, 0) / passages.length || 1;
  const documentFrequency = new Map<string, number>();
  for (const term of query) {
    documentFrequency.set(term, passages.filter((p) => p.terms.includes(term)).length);
  }

  const ranked = passages
    .map((passage) => {
      let score = 0;
      for (const term of query) {
        const frequency = passage.terms.filter((word) => word === term).length;
        if (!frequency) continue;
        const df = documentFrequency.get(term) ?? 0;
        const idf = Math.log(1 + (passages.length - df + 0.5) / (df + 0.5));
        score +=
          (idf * (frequency * 2.2)) / (frequency + 1.2 * (0.25 + 0.75 * (passage.terms.length / averageLength)));
      }
      return { ...passage, score };
    })
    .filter((passage) => passage.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_PASSAGES);

  // Nothing matched (a greeting, say): give the model an overview but cite nothing.
  const chosen = ranked.length ? ranked : passages.slice(0, 2);

  let budget = MAX_CONTEXT;
  const parts: string[] = [];
  const used = new Set<string>();
  for (const passage of chosen) {
    if (budget <= 0) break;
    const slice = passage.text.slice(0, budget);
    parts.push(`[Source: ${passage.name}]\n${slice}`);
    budget -= slice.length;
    if (ranked.length) used.add(passage.name);
  }

  return { context: parts.join("\n\n---\n\n"), sources: Array.from(used) };
}
