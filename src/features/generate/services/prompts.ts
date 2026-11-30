import * as z from 'zod';
import type { AnalyzeResponse } from '../models/ai-service.model';
import { AiResponseSchema } from '../models/response.model';

const aiResponseJsonSchema = JSON.stringify(z.toJSONSchema(AiResponseSchema), null, 2);

/**
 * Prompt
 */
export const buildAnalysisContext = (designData: AnalyzeResponse): string => {
  if (!designData?.data?.curation) return '';
  const { clutter, balance } = designData.data.curation;
  return `
Visual Technical Analysis Data:
- Is Appropriate: ${designData.data.isAppropriate}
- Clutter Score: ${clutter?.score} (${clutter?.message})
- Balance Score: ${balance?.score} (${balance?.message})
Use this data to tailor the caption and music vibe.
`;
};

export const buildPrompt = (args: {
  tasks: string[];
  language: string;
  userIntent?: string;
  maxSongs: number;
  maxTopics: number;
  analysisContext?: string;
}) => {
  const { tasks, language, userIntent, maxSongs, maxTopics, analysisContext } = args;

  return `
Act as an AI Social Media Specialist.
Analyze the provided image.
${analysisContext ?? ''}${userIntent ? `\nUser Intent: "${userIntent}"` : ''}

Perform these tasks: ${tasks.join(', ')}.
Target Language: ${language}.

STRICTLY output a JSON object matching this schema.
Respect the array limits defined below:
- songs: MAXIMUM ${maxSongs} items
- topics: MAXIMUM ${maxTopics} items
${aiResponseJsonSchema}
Do not wrap in markdown. Just raw JSON.
`.trim();
};
