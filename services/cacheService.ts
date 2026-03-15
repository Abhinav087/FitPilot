export const hashString = async (message: string): Promise<string> => {
    const msgUint8 = new TextEncoder().encode(message);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    return hashHex;
};

export const getCachedText = async <T>(key: string): Promise<T | null> => {
    try {
        const item = localStorage.getItem(key);
        if (item) {
            return JSON.parse(item) as T;
        }
    } catch (e) {
        console.error('Cache read error', e);
    }
    return null;
};

export const setCachedText = async <T>(key: string, value: T): Promise<void> => {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
        console.error('Cache write error', e);
    }
};
