import { telemetry } from './telemetryService';

const CACHE_KEY = 'fitpilotImageSearchCache';
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

interface CacheEntry {
    url: string;
    timestamp: number;
}

const getCache = (): Map<string, CacheEntry> => {
    try {
        const cachedData = localStorage.getItem(CACHE_KEY);
        if (cachedData) {
            return new Map(JSON.parse(cachedData));
        }
    } catch (e) {
        console.error("Failed to read image search cache", e);
    }
    return new Map();
};

const setCache = (cache: Map<string, CacheEntry>) => {
    try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(Array.from(cache.entries())));
    } catch (e) {
        console.error("Failed to write image search cache", e);
    }
};

const sanitizeQuery = (prompt: string): string => {
    const unsafeTerms = ['naked', 'nude', 'nsfw', 'sex', 'porn', 'blood', 'gore', 'kill', 'murder'];
    
    // Convert comma-separated prompts into clean keyword strings
    let cleanPrompt = prompt.replace(/,/g, ' ').replace(/[^a-zA-Z0-9\s-]/g, '');
    
    let keywords = cleanPrompt.toLowerCase().split(/\s+/);
    keywords = keywords.filter(kw => kw.length > 0 && !unsafeTerms.includes(kw));
    
    // Take top 3-4 keywords to make the search more effective
    return keywords.slice(0, 4).join(',');
};

const fetchWithTimeout = async (url: string, options: RequestInit = {}, timeoutMs = 5000) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    
    if (options.signal) {
        options.signal.addEventListener('abort', () => controller.abort());
    }
    
    try {
        const response = await fetch(url, { ...options, signal: controller.signal });
        clearTimeout(timeoutId);
        return response;
    } catch (error) {
        clearTimeout(timeoutId);
        throw error;
    }
};

const tryUnsplash = async (keywords: string, signal?: AbortSignal): Promise<string> => {
    // Unsplash source endpoint (might redirect or fail, so we fetch to get the final URL)
    const url = `https://source.unsplash.com/800x600/?${encodeURIComponent(keywords)}`;
    const response = await fetchWithTimeout(url, { signal });
    if (response.ok && response.url && !response.url.includes('source-404')) {
        return response.url;
    }
    throw new Error('Unsplash failed');
};

const tryPexels = async (keywords: string, signal?: AbortSignal): Promise<string> => {
    const apiKey = (import.meta as any).env.VITE_PEXELS_API_KEY;
    if (!apiKey) throw new Error('No Pexels API key');
    
    const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(keywords.replace(/,/g, ' '))}&per_page=1`;
    const response = await fetchWithTimeout(url, {
        headers: { Authorization: apiKey },
        signal
    });
    if (!response.ok) throw new Error('Pexels API failed');
    const data = await response.json();
    if (data.photos && data.photos.length > 0) {
        return data.photos[0].src.large;
    }
    throw new Error('No Pexels results');
};

const tryPixabay = async (keywords: string, signal?: AbortSignal): Promise<string> => {
    const apiKey = (import.meta as any).env.VITE_PIXABAY_API_KEY;
    if (!apiKey) throw new Error('No Pixabay API key');
    
    const url = `https://pixabay.com/api/?key=${apiKey}&q=${encodeURIComponent(keywords.replace(/,/g, ' '))}&image_type=photo&per_page=3`;
    const response = await fetchWithTimeout(url, { signal });
    if (!response.ok) throw new Error('Pixabay API failed');
    const data = await response.json();
    if (data.hits && data.hits.length > 0) {
        return data.hits[0].webformatURL;
    }
    throw new Error('No Pixabay results');
};

const getFallbackImage = (keywords: string): string => {
    const seed = keywords.replace(/[^a-zA-Z0-9]/g, '') || 'fitness';
    return `https://picsum.photos/seed/${seed}/800/600`;
};

const pendingRequests = new Map<string, Promise<string>>();

export const searchImage = async (prompt: string, signal?: AbortSignal): Promise<string> => {
    const state = telemetry.getState();
    if (state.textOnlyMode) {
        return ''; // Return empty string or placeholder if text-only mode is enabled
    }

    if (!prompt) return getFallbackImage('fitness');

    const keywords = sanitizeQuery(prompt);
    if (!keywords) return getFallbackImage('fitness');

    // 1. Check Cache
    const cache = getCache();
    const cachedEntry = cache.get(keywords);
    if (cachedEntry && Date.now() - cachedEntry.timestamp < CACHE_TTL) {
        return cachedEntry.url;
    }

    // 2. Check Deduplication
    if (pendingRequests.has(keywords)) {
        return pendingRequests.get(keywords)!;
    }

    telemetry.track({ type: 'image_request', context: 'searchImage' });

    // 3. Execute Search Strategy
    const searchPromise = (async () => {
        try {
            return await tryUnsplash(keywords, signal);
        } catch (e: any) {
            if (signal?.aborted) throw new Error('AbortError');
            console.warn('Unsplash failed, trying Pexels:', e.message);
            try {
                return await tryPexels(keywords, signal);
            } catch (e2: any) {
                if (signal?.aborted) throw new Error('AbortError');
                console.warn('Pexels failed, trying Pixabay:', e2.message);
                try {
                    return await tryPixabay(keywords, signal);
                } catch (e3: any) {
                    if (signal?.aborted) throw new Error('AbortError');
                    console.warn('Pixabay failed, using fallback:', e3.message);
                    return getFallbackImage(keywords);
                }
            }
        }
    })();

    pendingRequests.set(keywords, searchPromise);

    try {
        const url = await searchPromise;
        
        // Save to cache
        cache.set(keywords, { url, timestamp: Date.now() });
        setCache(cache);
        
        return url;
    } finally {
        pendingRequests.delete(keywords);
    }
};
