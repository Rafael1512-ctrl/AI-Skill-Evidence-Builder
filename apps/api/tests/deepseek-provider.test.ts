import type OpenAI from 'openai';
import { describe, expect, it, vi } from 'vitest';

import { DeepSeekProvider, createDeepSeekProvider } from '../src/providers/ai/deepseek.provider.js';
import type { PromptPayload } from '../src/prompts/types.js';

const SAMPLE_PROMPT: PromptPayload = {
  version: 'JOB_SEEKER_AUDIT_V1',
  temperature: 0.1,
  messages: [
    { role: 'system', content: 'Return JSON.' },
    { role: 'user', content: 'Audit this CV.' },
  ],
};

const VALID_AUDIT_JSON = JSON.stringify({
  atsScore: 84,
  professionalSummary: 'Kandidat backend berpengalaman dengan bukti terukur.',
  strengths: ['Pengalaman TypeScript dan PostgreSQL'],
  weaknesses: ['Belum mencantumkan metrik latensi'],
  missingSections: [],
  keywordAnalysis: [{ keyword: 'TypeScript', status: 'PRESENT', note: 'Ada di pengalaman.' }],
  formattingAnalysis: [{ aspect: 'Struktur', status: 'GOOD', note: 'Rapi dan mudah dibaca.' }],
  improvementSuggestions: [
    { title: 'Tambah metrik', detail: 'Sertakan angka dampak bisnis.', priority: 'HIGH' },
  ],
  careerFit: [{ role: 'Backend Engineer', fit: 86, reason: 'Kuat di API dan basis data.' }],
});

function createFakeClient(
  createImpl: (...args: unknown[]) => Promise<unknown>,
): Pick<OpenAI, 'chat'> {
  return {
    chat: {
      completions: {
        create: createImpl,
      },
    },
  } as unknown as Pick<OpenAI, 'chat'>;
}

describe('DeepSeekProvider', () => {
  it('refuses construction when DEEPSEEK_API_KEY or DEEPSEEK_MODEL is missing', () => {
    expect(() =>
      createDeepSeekProvider({
        apiKey: '',
        baseUrl: 'https://api.deepseek.com',
        model: 'deepseek-chat',
        fallbackModels: [],
        timeoutMs: 30_000,
        markupMultiplier: 2,
      }),
    ).toThrow(/DEEPSEEK_API_KEY/);

    expect(() =>
      createDeepSeekProvider({
        apiKey: 'sk-test',
        baseUrl: 'https://api.deepseek.com',
        model: '',
        fallbackModels: [],
        timeoutMs: 30_000,
        markupMultiplier: 2,
      }),
    ).toThrow(/DEEPSEEK_MODEL/);
  });

  it('retries HTTP 429 respecting Retry-After and computes DeepSeek token cost', async () => {
    const delays: number[] = [];
    const createMock = vi
      .fn()
      .mockRejectedValueOnce({ status: 429, headers: { 'retry-after': '2' } })
      .mockResolvedValueOnce({
        choices: [{ message: { content: VALID_AUDIT_JSON } }],
        usage: {
          prompt_tokens: 1_000,
          completion_tokens: 500,
          prompt_tokens_details: { cached_tokens: 200 },
        },
      });

    const provider = new DeepSeekProvider({
      apiKey: 'sk-test',
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-chat',
      fallbackModels: [],
      timeoutMs: 30_000,
      maxRetries: 3,
      client: createFakeClient(createMock),
      sleep: async (ms) => {
        delays.push(ms);
      },
    });

    const result = await provider.analyzeCv({ prompt: SAMPLE_PROMPT });

    expect(createMock).toHaveBeenCalledTimes(2);
    expect(delays).toEqual([2_000]);
    expect(result.provider).toBe('deepseek');
    expect(result.model).toBe('deepseek-chat');
    expect(result.data.atsScore).toBe(84);
    expect(result.usage.pricingKnown).toBe(true);
    expect(result.usage.inputTokens).toBe(1_000);
    expect(result.usage.outputTokens).toBe(500);
    expect(result.usage.cachedTokens).toBe(200);
    expect(result.usage.estimatedCostUsd).toBeGreaterThan(0);
  });

  it('falls back to configured DEEPSEEK_FALLBACK_MODELS when primary model stays rate-limited', async () => {
    const calledModels: string[] = [];
    const createMock = vi.fn().mockImplementation(async (params: { model: string }) => {
      calledModels.push(params.model);
      if (params.model === 'deepseek-chat') {
        throw { status: 429 };
      }
      return {
        choices: [{ message: { content: VALID_AUDIT_JSON } }],
        usage: { prompt_tokens: 500, completion_tokens: 200 },
      };
    });

    const provider = new DeepSeekProvider({
      apiKey: 'sk-test',
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-chat',
      fallbackModels: ['deepseek-reasoner'],
      timeoutMs: 30_000,
      maxRetries: 2,
      retryBaseDelayMs: 1,
      client: createFakeClient(createMock),
      sleep: async () => undefined,
    });

    const result = await provider.analyzeCv({ prompt: SAMPLE_PROMPT });

    expect(calledModels).toEqual(['deepseek-chat', 'deepseek-chat', 'deepseek-reasoner']);
    expect(result.model).toBe('deepseek-reasoner');
  });

  it('stops immediately without retrying or falling back when AbortSignal is aborted', async () => {
    const controller = new AbortController();
    const abortError = Object.assign(new Error('Aborted'), { name: 'AbortError' });
    const createMock = vi.fn().mockImplementation(async () => {
      controller.abort();
      throw abortError;
    });

    const provider = new DeepSeekProvider({
      apiKey: 'sk-test',
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-chat',
      fallbackModels: ['deepseek-reasoner'],
      timeoutMs: 30_000,
      maxRetries: 3,
      client: createFakeClient(createMock),
      sleep: async () => undefined,
    });

    await expect(
      provider.analyzeCv({ prompt: SAMPLE_PROMPT, signal: controller.signal }),
    ).rejects.toThrow('Aborted');
    expect(createMock).toHaveBeenCalledTimes(1);
  });
});
