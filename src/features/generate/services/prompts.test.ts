import { describe, expect, test } from 'bun:test';
import * as z from 'zod';
import { AiResponseSchema } from '../models/response.model';
import { buildPrompt } from './prompts';

describe('buildPrompt', () => {
  test('embeds the JSON schema generated from AiResponseSchema', () => {
    const prompt = buildPrompt({
      tasks: ['curation', 'caption'],
      language: 'id',
      maxSongs: 3,
      maxTopics: 6,
    });
    const schema = JSON.stringify(z.toJSONSchema(AiResponseSchema), null, 2);

    expect(prompt).toContain(schema);
    expect(prompt).not.toContain('"low" | "medium" | "high"');
    for (const field of ['curation', 'caption', 'songs', 'topics', 'engagement']) {
      expect(prompt).toContain(`"${field}"`);
    }
  });

  test('keeps the instructions, limits, context, tasks and language', () => {
    const prompt = buildPrompt({
      tasks: ['caption', 'songs'],
      language: 'en',
      userIntent: 'launch',
      maxSongs: 3,
      maxTopics: 8,
      analysisContext: 'Visual Technical Analysis Data:\n- Clutter Score: 4',
    });

    expect(prompt.startsWith('Act as an AI Social Media Specialist.')).toBe(true);
    expect(prompt).toContain('Visual Technical Analysis Data:');
    expect(prompt).toContain('User Intent: "launch"');
    expect(prompt).toContain('Perform these tasks: caption, songs.');
    expect(prompt).toContain('Target Language: en.');
    expect(prompt).toContain('MAXIMUM 3 items');
    expect(prompt).toContain('MAXIMUM 8 items');
    expect(prompt.endsWith('Do not wrap in markdown. Just raw JSON.')).toBe(true);
    expect(prompt).toBe(prompt.trim());
  });
});
