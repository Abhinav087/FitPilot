import { GoogleGenAI, GenerateContentParameters, GenerateContentResponse, GenerateImagesParameters, GenerateImagesResponse } from '@google/genai';
import { telemetry } from './telemetryService';

if (!process.env.API_KEY) {
  throw new Error("API_KEY environment variable not set");
}

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

// Concurrency limiter
class ConcurrencyLimiter {
    private maxConcurrent: number;
    private currentConcurrent: number = 0;
    private queue: Array<() => void> = [];

    constructor(maxConcurrent: number) {
        this.maxConcurrent = maxConcurrent;
    }

    async acquire(): Promise<void> {
        if (this.currentConcurrent < this.maxConcurrent) {
            this.currentConcurrent++;
            return Promise.resolve();
        }
        return new Promise<void>(resolve => {
            this.queue.push(resolve);
        });
    }

    release(): void {
        if (this.queue.length > 0) {
            const next = this.queue.shift();
            if (next) next();
        } else {
            this.currentConcurrent--;
        }
    }
}

const textLimiter = new ConcurrencyLimiter(2);

// Circuit Breaker
class CircuitBreaker {
    private state: 'CLOSED' | 'OPEN' | 'HALF_OPEN' = 'CLOSED';
    private failures: number = 0;
    private maxFailures: number = 3;
    private resetTimeout: number = 30000;
    private nextAttempt: number = 0;

    async check(): Promise<void> {
        if (this.state === 'OPEN') {
            if (Date.now() > this.nextAttempt) {
                this.state = 'HALF_OPEN';
                telemetry.setQuotaState('limited');
            } else {
                telemetry.setQuotaState('cooling_down', this.nextAttempt);
                throw new Error('Circuit breaker is OPEN. Please try again later.');
            }
        }
    }

    recordSuccess(): void {
        this.failures = 0;
        this.state = 'CLOSED';
        telemetry.setQuotaState('healthy');
    }

    recordFailure(error: any): void {
        const isRateLimit = error.message && (error.message.includes('429') || /rate limit|quota/i.test(error.message));
        if (isRateLimit) {
            this.failures++;
            if (this.failures >= this.maxFailures || this.state === 'HALF_OPEN') {
                this.state = 'OPEN';
                this.nextAttempt = Date.now() + this.resetTimeout;
                telemetry.setQuotaState('degraded', this.nextAttempt);
            } else {
                telemetry.setQuotaState('limited');
            }
        }
    }
}

const textCircuitBreaker = new CircuitBreaker();

// Retry logic
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function withRetry<T>(
    operation: () => Promise<T>,
    circuitBreaker: CircuitBreaker,
    maxRetries: number = 3,
    signal?: AbortSignal
): Promise<T> {
    let attempt = 0;
    while (attempt < maxRetries) {
        if (signal?.aborted) throw new Error('AbortError');
        try {
            await circuitBreaker.check();
            const result = await operation();
            circuitBreaker.recordSuccess();
            return result;
        } catch (error: any) {
            if (signal?.aborted) throw new Error('AbortError');
            circuitBreaker.recordFailure(error);
            const isRateLimit = error.message && (error.message.includes('429') || /rate limit|quota/i.test(error.message));
            if (!isRateLimit || attempt === maxRetries - 1) {
                throw error;
            }
            
            let backoff = Math.pow(2, attempt) * 1000 + Math.random() * 1000;
            
            // Check for Retry-After header if available in the error object
            if (error.response && error.response.headers && error.response.headers.get) {
                const retryAfter = error.response.headers.get('Retry-After');
                if (retryAfter) {
                    const parsed = parseInt(retryAfter, 10);
                    if (!isNaN(parsed)) {
                        backoff = parsed * 1000;
                    } else {
                        const date = new Date(retryAfter);
                        if (!isNaN(date.getTime())) {
                            backoff = Math.max(0, date.getTime() - Date.now());
                        }
                    }
                }
            }

            console.warn(`Rate limit hit. Retrying in ${Math.round(backoff)}ms...`);
            telemetry.setQuotaState('limited', Date.now() + backoff);
            await sleep(backoff);
            attempt++;
        }
    }
    throw new Error('Max retries exceeded');
}

export const generateContentWithRetry = async (params: GenerateContentParameters, signal?: AbortSignal): Promise<GenerateContentResponse> => {
    await textLimiter.acquire();
    try {
        if (signal?.aborted) throw new Error('AbortError');
        return await withRetry(() => ai.models.generateContent(params), textCircuitBreaker, 3, signal);
    } finally {
        textLimiter.release();
    }
};
