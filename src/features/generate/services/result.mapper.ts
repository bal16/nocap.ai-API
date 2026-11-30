import type { AnalyzeResponse, PredictionResponse } from '../models/ai-service.model';
import type { GenerateResponse } from '../models/generate.model';
import { sliceIfNeeded } from './utils';

type BuildFinalResultArgs = {
  imageUrl: string;
  language: string;
  maxSongs: number;
  maxTopics: number;
  generatedAt?: string;
  designData?: AnalyzeResponse | null;
  aiData?: Partial<GenerateResponse>;
  likesPrediction?: PredictionResponse | null;
};

/**
 * Pure mapping shared by the fallback and the successful AI path.
 */
export const buildFinalResult = ({
  imageUrl,
  language,
  maxSongs,
  maxTopics,
  generatedAt = new Date().toISOString(),
  designData,
  aiData,
  likesPrediction,
}: BuildFinalResultArgs): GenerateResponse => {
  if (!designData) {
    return {
      imageUrl,
      curation: {
        isAppropriate: true,
        risk: 'low',
        notes: 'Design analysis unavailable',
        labels: [],
      },
      caption: { text: '', alternatives: [] },
      songs: [],
      topics: [],
      engagement: {
        estimatedScore: 0.5,
        estimatedLikes: 0,
        drivers: [],
        suggestions: [],
      },
      meta: { language, generatedAt },
    };
  }

  return {
    imageUrl,
    curation: {
      isAppropriate: (designData.data.isAppropriate || aiData?.curation?.isAppropriate) ?? true,
      risk: aiData?.curation?.risk ?? 'low',
      notes: aiData?.curation?.notes ?? '',
      labels: aiData?.curation?.labels ?? [],
    },
    caption: {
      text: aiData?.caption?.text ?? '',
      alternatives: aiData?.caption?.alternatives ?? [],
    },
    songs: sliceIfNeeded(aiData?.songs, maxSongs),
    topics: sliceIfNeeded(aiData?.topics, maxTopics),
    engagement: {
      estimatedLikes: likesPrediction?.data.likes ?? 0,
      estimatedScore: aiData?.engagement?.estimatedScore ?? 0.5,
      drivers: aiData?.engagement?.drivers ?? [],
      suggestions: aiData?.engagement?.suggestions ?? [],
    },
    meta: { language, generatedAt },
  };
};
