export type QuotaState = 'healthy' | 'limited' | 'cooling_down' | 'degraded';

export interface TelemetryEvent {
    type: 'cache_hit' | 'cache_miss' | 'fallback_hit' | 'model_success' | 'model_fail' | 'image_request' | 'plan_request' | 'swap_request';
    context: string;
    model?: string;
    durationMs?: number;
    error?: string;
}

export interface TelemetryState {
    quotaState: QuotaState;
    retryEta: number | null;
    textOnlyMode: boolean;
    stats: {
        swapsUsed: number;
        planRequests: number;
        imageRequests: number;
        cachedResponsesServed: number;
        modelSuccesses: number;
        modelFails: number;
        fallbackHits: number;
    };
}

type Listener = (state: TelemetryState) => void;

class TelemetryTracker {
    private events: TelemetryEvent[] = [];
    private listeners: Listener[] = [];
    
    private state: TelemetryState = {
        quotaState: 'healthy',
        retryEta: null,
        textOnlyMode: false,
        stats: {
            swapsUsed: 0,
            planRequests: 0,
            imageRequests: 0,
            cachedResponsesServed: 0,
            modelSuccesses: 0,
            modelFails: 0,
            fallbackHits: 0,
        }
    };

    subscribe(listener: Listener) {
        this.listeners.push(listener);
        listener(this.state);
        return () => {
            this.listeners = this.listeners.filter(l => l !== listener);
        };
    }

    private notify() {
        this.listeners.forEach(l => l(this.state));
    }

    track(event: TelemetryEvent) {
        this.events.push(event);
        
        if (event.type === 'cache_hit') this.state.stats.cachedResponsesServed++;
        if (event.type === 'fallback_hit') this.state.stats.fallbackHits++;
        if (event.type === 'model_success') this.state.stats.modelSuccesses++;
        if (event.type === 'model_fail') this.state.stats.modelFails++;
        if (event.type === 'image_request') this.state.stats.imageRequests++;
        if (event.type === 'plan_request') this.state.stats.planRequests++;
        if (event.type === 'swap_request') this.state.stats.swapsUsed++;

        console.log(`[Telemetry] ${event.type} | Context: ${event.context}`, event);
        this.notify();
    }

    setQuotaState(quotaState: QuotaState, retryEta: number | null = null) {
        this.state.quotaState = quotaState;
        this.state.retryEta = retryEta;
        this.notify();
    }

    setTextOnlyMode(enabled: boolean) {
        this.state.textOnlyMode = enabled;
        this.notify();
    }

    getState() {
        return this.state;
    }
}

export const telemetry = new TelemetryTracker();

