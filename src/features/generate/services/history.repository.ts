import type { prisma } from '../../../config/db';
import type { GenerateResponse } from '../models/generate.model';

type Db = typeof prisma;

/**
 * Persist a complete generation as one atomic unit.
 */
export const saveGeneration = async (
  db: Db,
  userId: string,
  fileKey: string,
  result: GenerateResponse
): Promise<void> => {
  await db.$transaction(async (tx) => {
    const content = await tx.generatedContent.create({
      data: { userId, fileKey },
      select: { id: true },
    });

    if (result.caption?.text) {
      const caption = await tx.caption.create({
        data: { contentId: content.id, text: result.caption.text },
        select: { id: true },
      });

      const alternatives = result.caption.alternatives ?? [];
      if (alternatives.length) {
        await tx.captionAlternative.createMany({
          data: alternatives.map((text) => ({ captionId: caption.id, text })),
        });
      }
    }

    if (result.curation) {
      const curation = await tx.curation.create({
        data: {
          contentId: content.id,
          isAppropriate: result.curation.isAppropriate,
          risk:
            result.curation.risk === 'low' ||
            result.curation.risk === 'medium' ||
            result.curation.risk === 'high'
              ? result.curation.risk
              : 'low',
          notes: result.curation.notes || null,
        },
        select: { id: true },
      });

      const labels = result.curation.labels ?? [];
      if (labels.length) {
        await tx.curationLabel.createMany({
          data: labels.map((label) => ({ curationId: curation.id, label })),
        });
      }
    }

    if (result.engagement) {
      const engagement = await tx.engagement.create({
        data: {
          contentId: content.id,
          estimatedScore: result.engagement.estimatedScore ?? 0.5,
          estimatedLikes: result.engagement.estimatedLikes ?? 0,
        },
        select: { id: true },
      });

      const drivers = result.engagement.drivers ?? [];
      if (drivers.length) {
        await tx.engagementDriver.createMany({
          data: drivers.map((text) => ({ engagementId: engagement.id, text })),
        });
      }

      const suggestions = result.engagement.suggestions ?? [];
      if (suggestions.length) {
        await tx.engagementSuggestion.createMany({
          data: suggestions.map((text) => ({ engagementId: engagement.id, text })),
        });
      }
    }

    const songs = result.songs ?? [];
    if (songs.length) {
      await tx.songRecommendation.createMany({
        data: songs.map((s) => ({
          contentId: content.id,
          title: s.title,
          artist: s.artist,
          reason: s.reason || null,
        })),
      });
    }

    const topics = result.topics ?? [];
    if (topics.length) {
      await tx.topicRecommendation.createMany({
        data: topics.map((t) => ({
          contentId: content.id,
          topic: t.topic,
          confidence: t.confidence ?? null,
        })),
      });
    }
  });
};
