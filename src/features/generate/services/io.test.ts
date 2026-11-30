import { AxiosError } from 'axios';
import { describe, expect, spyOn, test } from 'bun:test';
import type { Data } from '../models/ai-service.model';
import { AppError } from '../../../shared/errors';

// io.ts loads config/fetcher, which validates env at import time.
const requiredEnv: Record<string, string> = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'fatal',
  DATABASE_URL: 'postgres://localhost:5432/test',
  GEMINI_API_URL: 'http://localhost:8081/gemini',
  GEMINI_API_KEY: 'gemini-key',
  ANALYSIS_API_URL: 'http://localhost:8081/analysis',
  ANALYSIS_API_KEY: 'analysis-key',
  GOOGLE_CLIENT_ID: 'google-client-id',
  GOOGLE_CLIENT_SECRET: 'google-client-secret',
  S3_REGION: 'us-east-1',
  S3_ENDPOINT: 'http://localhost:9000',
  S3_BUCKET_NAME: 'test-bucket',
  S3_ACCESS_KEY_ID: 's3-access-key',
  S3_SECRET_ACCESS_KEY: 's3-secret-key',
};

for (const [key, value] of Object.entries(requiredEnv)) {
  if (!process.env[key]) process.env[key] = value;
}

const { aiService, http } = await import('../../../config/fetcher');
const { getDesignAnalysis, getEngagementPrediction, getImageAsBase64 } = await import('./io');
const { serviceLogger } = await import('./utils');

const analysisSuccess: Data = {
  isAppropriate: true,
  curation: {
    clutter: { score: 0, message: '' },
    balance: { score: 0, message: '' },
  },
};
const analysisResponse = { status: 200, data: analysisSuccess };
const predictionSuccess = { likes: 42 };
const predictionResponse = { status: 200, data: predictionSuccess };

async function captureError(fn: () => Promise<unknown>): Promise<unknown> {
  try {
    await fn();
  } catch (error) {
    return error;
  }
  throw new Error('expected function to throw');
}

describe('getImageAsBase64', () => {
  test('encodes the downloaded bytes as base64', async () => {
    const getSpy = spyOn(http, 'get').mockImplementation(
      () => Promise.resolve({ data: new Uint8Array([1, 2, 3]).buffer }) as never
    );

    try {
      expect(await getImageAsBase64('https://example.com/signed?token=abc')).toBe('AQID');
    } finally {
      getSpy.mockRestore();
    }
  });

  test('throws a 400 IMAGE_FETCH_FAILED AppError when the download fails', async () => {
    const getSpy = spyOn(http, 'get').mockImplementation(
      () => Promise.reject(new Error('boom')) as never
    );

    try {
      const error = (await captureError(() =>
        getImageAsBase64('https://example.com/signed?token=abc')
      )) as AppError;

      expect(error).toBeInstanceOf(AppError);
      expect(error.status).toBe(400);
      expect(error.code).toBe('IMAGE_FETCH_FAILED');
    } finally {
      getSpy.mockRestore();
    }
  });
});

describe('getDesignAnalysis', () => {
  test('throws a 502 ANALYSIS_SERVICE_DOWN AppError when the analysis API fails', async () => {
    const postSpy = spyOn(aiService, 'post').mockImplementation(
      () => Promise.reject(new Error('boom')) as never
    );

    try {
      const error = (await captureError(() =>
        getDesignAnalysis('https://example.com/signed?token=abc')
      )) as AppError;

      expect(error).toBeInstanceOf(AppError);
      expect(error.status).toBe(502);
      expect(error.code).toBe('ANALYSIS_SERVICE_DOWN');
    } finally {
      postSpy.mockRestore();
    }
  });

  test('forwards a successful analysis response and logs the success', async () => {
    const response = analysisResponse;
    let call: unknown[] = [];
    const postSpy = spyOn(aiService, 'post').mockImplementation(((...args: unknown[]) => {
      call = args;
      return Promise.resolve(response);
    }) as never);
    const infoSpy = spyOn(serviceLogger, 'info').mockImplementation(() => {});

    try {
      const result = await getDesignAnalysis('https://example.com/signed?token=abc');

      expect(result as unknown).toBe(response.data);
      expect(call).toEqual(['/analyze', { url: 'https://example.com/signed?token=abc' }]);
      expect(infoSpy).toHaveBeenCalledWith(
        { status: 200, data: analysisSuccess },
        'Design analysis responded'
      );
    } finally {
      postSpy.mockRestore();
      infoSpy.mockRestore();
    }
  });

  test('logs an AxiosError and throws a 502 ANALYSIS_SERVICE_DOWN AppError', async () => {
    const axiosError = new AxiosError('bad gateway', 'ERR_BAD_RESPONSE', undefined, undefined, {
      status: 502,
      data: { message: 'upstream failed' },
    } as never);
    const postSpy = spyOn(aiService, 'post').mockImplementation(
      () => Promise.reject(axiosError) as never
    );
    const errorSpy = spyOn(serviceLogger, 'error').mockImplementation(() => {});

    try {
      const error = (await captureError(() =>
        getDesignAnalysis('https://example.com/signed?token=abc')
      )) as AppError;

      expect(error).toBeInstanceOf(AppError);
      expect(error.status).toBe(502);
      expect(error.code).toBe('ANALYSIS_SERVICE_DOWN');
      expect(errorSpy).toHaveBeenCalledWith(
        { status: 502, data: { message: 'upstream failed' } },
        'Design Analysis API error'
      );
    } finally {
      postSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});

describe('getEngagementPrediction', () => {
  const params = { follower: 100, hour: 10, day: 1, caption_len: 20, hastag_count: 2 };

  test('forwards a successful prediction response and logs the success', async () => {
    const response = predictionResponse;
    let call: unknown[] = [];
    const postSpy = spyOn(aiService, 'post').mockImplementation(((...args: unknown[]) => {
      call = args;
      return Promise.resolve(response);
    }) as never);
    const infoSpy = spyOn(serviceLogger, 'info').mockImplementation(() => {});

    try {
      const result = await getEngagementPrediction(params);

      expect(result as unknown).toBe(response.data);
      expect(call).toEqual(['/predict', params]);
      expect(infoSpy).toHaveBeenCalledWith(
        { status: 200, data: predictionSuccess },
        'Engagement Prediction responded'
      );
    } finally {
      postSpy.mockRestore();
      infoSpy.mockRestore();
    }
  });

  test('logs an AxiosError and throws a 502 ANALYSIS_SERVICE_DOWN AppError', async () => {
    const axiosError = new AxiosError('bad gateway', 'ERR_BAD_RESPONSE', undefined, undefined, {
      status: 503,
      data: { message: 'predictor failed' },
    } as never);
    const postSpy = spyOn(aiService, 'post').mockImplementation(
      () => Promise.reject(axiosError) as never
    );
    const errorSpy = spyOn(serviceLogger, 'error').mockImplementation(() => {});

    try {
      const error = (await captureError(() => getEngagementPrediction(params))) as AppError;

      expect(error).toBeInstanceOf(AppError);
      expect(error.status).toBe(502);
      expect(error.code).toBe('ANALYSIS_SERVICE_DOWN');
      expect(errorSpy).toHaveBeenCalledWith(
        { status: 503, data: { message: 'predictor failed' } },
        'Engagement Prediction API error'
      );
    } finally {
      postSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  test('logs a plain error and throws a 502 ANALYSIS_SERVICE_DOWN AppError', async () => {
    const plainError = new Error('connection refused');
    const postSpy = spyOn(aiService, 'post').mockImplementation(
      () => Promise.reject(plainError) as never
    );
    const errorSpy = spyOn(serviceLogger, 'error').mockImplementation(() => {});

    try {
      const error = (await captureError(() => getEngagementPrediction(params))) as AppError;

      expect(error).toBeInstanceOf(AppError);
      expect(error.status).toBe(502);
      expect(error.code).toBe('ANALYSIS_SERVICE_DOWN');
      expect(errorSpy).toHaveBeenCalledWith(
        { err: plainError },
        'Engagement Prediction connection error'
      );
    } finally {
      postSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});
