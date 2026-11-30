import axios, { AxiosError, type AxiosResponse } from 'axios';
import type { GenerateRequest, GenerateResponse } from '../models/generate.model';
import type { ChatbotApiResponse } from '../models/chatbot.model';
import { prisma } from '../../../config/db';
import { chatAI } from '../../../config/fetcher';
import { AppError, isAppError } from '../../../shared/errors';
import { assertOwnedFileKey, mimeTypeFromFileKey } from '../../../shared/file-key';
import { failAiEmpty, parseAiResponse, serviceLogger, sliceIfNeeded } from './utils';
import { saveGeneration } from './history.repository';
import { parseHistoryQuery, type HistoryQueryInput } from './history.query';
import { getDesignAnalysis, getEngagementPrediction, getImageAsBase64 } from './io';
import { buildAnalysisContext, buildPrompt } from './prompts';
import { getPreSignedAccess } from '../../upload/upload.service';

const persistGenerated = async (
  userId: string,
  fileKey: string,
  result: GenerateResponse,
  save: typeof saveGeneration = saveGeneration
) => {
  try {
    await save(prisma, userId, fileKey, result);
    serviceLogger.info('History saved to database successfully');
  } catch (err) {
    serviceLogger.error({ err }, 'Failed to save history to database');
    throw new AppError(500, 'PERSISTENCE_FAILED', 'Failed to save generation history');
  }
};

export const callChatAI = async (promptText: string, base64Image: string, mimeType: string) => {
  const payload = {
    contents: [
      {
        parts: [
          { text: promptText },
          {
            inline_data: {
              mime_type: mimeType,
              data: base64Image,
            },
          },
        ],
      },
    ],
    generationConfig: {
      response_mime_type: 'application/json',
    },
  };

  const response: AxiosResponse<ChatbotApiResponse> = await chatAI.post('', payload);
  const candidate = response.data.candidates?.[0];
  const rawText =
    candidate?.content?.parts?.find((p) => typeof p.text === 'string')?.text ?? undefined;
  if (!rawText) {
    throw failAiEmpty();
  }
  return parseAiResponse(rawText);
};

/**
 * Public API
 */
type GenerateContentDeps = {
  save?: typeof saveGeneration;
};

export const generateContent = async (
  userId: string,
  body: GenerateRequest,
  deps: GenerateContentDeps = {}
): Promise<GenerateResponse> => {
  const startedAt = Date.now();
  serviceLogger.info({ userId }, 'Starting content generation');

  const maxSongs = body.limits?.maxSongs ?? 5;
  const maxTopics = body.limits?.maxTopics ?? 8;

  // Require fileKey
  if (!body.fileKey) {
    throw new Error('fileKey is required');
  }
  assertOwnedFileKey(userId, body.fileKey);

  const sourceUrl = await getPreSignedAccess(body.fileKey).then((res) => res.accessUrl);

  const designData = await getDesignAnalysis(sourceUrl).catch((err: unknown) => {
    if (isAppError(err)) throw err;
    return null;
  });

  const likesPrediction = await getEngagementPrediction({
    follower: body.follower,
    hour: body.hour,
    day: body.day,
    caption_len: body.caption_len,
    hastag_count: body.hastag_count,
  }).catch((err: unknown) => {
    if (isAppError(err)) throw err;
    return null;
  });
  if (!designData) {
    serviceLogger.warn('Design analysis unavailable, proceeding without it');

    const finalResult: GenerateResponse = {
      imageUrl: sourceUrl,
      curation: {
        isAppropriate: true,
        risk: 'low',
        notes: 'Design analysis unavailable',
        labels: [],
      },
      caption: { text: '', alternatives: [] },
      songs: [],
      topics: [],
      engagement: { estimatedScore: 0.5, estimatedLikes: 0, drivers: [], suggestions: [] },
      meta: { language: body.language || 'id', generatedAt: new Date().toISOString() },
    };

    await persistGenerated(userId, body.fileKey, finalResult, deps.save);

    serviceLogger.info(
      { userId, durationMs: Date.now() - startedAt },
      'Content generated with fallback due to analysis unavailability'
    );
    return finalResult;
  }

  const analysisContext = buildAnalysisContext(designData);
  const language = body.language || 'id';
  const userIntent = body.context?.postIntent;
  const promptText = buildPrompt({
    tasks: body.tasks,
    language,
    userIntent,
    maxSongs,
    maxTopics,
    analysisContext,
  });

  const base64Image = await getImageAsBase64(sourceUrl);

  let aiData: Partial<GenerateResponse>;
  try {
    aiData = await callChatAI(promptText, base64Image, mimeTypeFromFileKey(body.fileKey));
  } catch (error) {
    if (isAppError(error)) throw error;
    if (axios.isAxiosError(error)) {
      const ax = error as AxiosError;
      serviceLogger.error(
        { msg: ax.message, status: ax.response?.status, data: ax.response?.data },
        'Chatbot API Error'
      );
    }
    serviceLogger.error({ err: error }, 'Internal Error while calling Chat AI');
    throw error;
  }

  const finalResult: GenerateResponse = {
    imageUrl: sourceUrl,
    curation: {
      isAppropriate: (designData.data.isAppropriate || aiData.curation?.isAppropriate) ?? true,
      risk: aiData.curation?.risk ?? 'low',
      notes: aiData.curation?.notes ?? '',
      labels: aiData.curation?.labels ?? [],
    },
    caption: { text: aiData.caption?.text ?? '', alternatives: aiData.caption?.alternatives ?? [] },
    songs: sliceIfNeeded(aiData.songs, maxSongs),
    topics: sliceIfNeeded(aiData.topics, maxTopics),
    engagement: {
      estimatedLikes: likesPrediction?.data.likes ?? 0,
      estimatedScore: aiData.engagement?.estimatedScore ?? 0.5,
      drivers: aiData.engagement?.drivers ?? [],
      suggestions: aiData.engagement?.suggestions ?? [],
    },
    meta: { language, generatedAt: new Date().toISOString() },
  };

  await persistGenerated(userId, body.fileKey, finalResult, deps.save);

  serviceLogger.info(
    { userId, durationMs: Date.now() - startedAt },
    'Content generated successfully'
  );
  return finalResult;
};

type HistoryDeps = {
  db?: typeof prisma;
  presign?: typeof getPreSignedAccess;
};

export const getUserHistory = async (
  userId: string,
  query: HistoryQueryInput = {},
  deps: HistoryDeps = {}
) => {
  const db = deps.db ?? prisma;
  const presign = deps.presign ?? getPreSignedAccess;
  const { limit, cursor } = parseHistoryQuery(query);

  const generatedContent = await db.generatedContent.findMany({
    where: { userId },
    take: limit + 1,
    ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      createdAt: true,
      fileKey: true,
      engagement: {
        select: {
          estimatedScore: true,
        },
      },
    },
  });

  let nextCursor: string | null = null;
  const hasNextPage = generatedContent.length > limit;

  if (hasNextPage) {
    nextCursor = generatedContent.pop()?.id ?? null;
  }

  const items = await Promise.all(
    generatedContent.map(async (item) => {
      const imageUrl = (await presign(item.fileKey)).accessUrl;

      return { ...item, imageUrl, createdAt: item.createdAt.toISOString() };
    })
  );

  return {
    items,
    pageInfo: { limit, nextCursor, hasNextPage },
  };
};

export const getHistoryDetail = async (
  userId: string,
  historyId: string,
  deps: HistoryDeps = {}
) => {
  const db = deps.db ?? prisma;
  const presign = deps.presign ?? getPreSignedAccess;

  const item = await db.generatedContent.findFirst({
    where: { id: historyId, userId },
    include: {
      caption: { include: { alternatives: true } },
      curation: { include: { labels: true } },
      engagement: { include: { drivers: true, suggestions: true } },
      songs: true,
      topics: true,
    },
  });

  if (!item) return null;

  return {
    item: {
      id: item.id,
      fileKey: item.fileKey,
      imageUrl: (await presign(item.fileKey)).accessUrl,
      curation: {
        isAppropriate: item.curation?.isAppropriate ?? true,
        risk: item.curation?.risk ?? 'low',
        notes: item.curation?.notes ?? '',
        labels: (item.curation?.labels ?? []).map((l) => l.label),
      },
      caption: {
        text: item.caption?.text ?? '',
        alternatives: (item.caption?.alternatives ?? []).map((a) => a.text),
      },
      songs: item.songs.map((s) => ({
        title: s.title,
        artist: s.artist,
        reason: s.reason ?? undefined,
      })),
      topics: item.topics.map((t) => ({ topic: t.topic, confidence: t.confidence ?? undefined })),
      engagement: {
        estimatedScore: item.engagement?.estimatedScore ?? 0.5,
        estimatedLikes: item.engagement?.estimatedLikes ?? 0,
        drivers: (item.engagement?.drivers ?? []).map((d) => d.text),
        suggestions: (item.engagement?.suggestions ?? []).map((s) => s.text),
      },
      meta: {
        language: 'id',
        generatedAt: item.createdAt.toISOString(),
      },
    },
  };
};
