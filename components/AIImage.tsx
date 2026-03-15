import React, { useState, useEffect, useRef } from 'react';
import { searchImage } from '../services/imageSearchService';
import { PhotoIcon } from './Icons';

interface AIImageProps {
    prompt: string;
    alt: string;
    className: string;
    highPriority?: boolean;
}

const AIImage: React.FC<AIImageProps> = ({ prompt, alt, className, highPriority = false }) => {
    const [imageUrl, setImageUrl] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isVisible, setIsVisible] = useState(highPriority);
    const containerRef = useRef<any>(null);

    useEffect(() => {
        if (highPriority || isVisible) return;

        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setIsVisible(true);
                    observer.disconnect();
                }
            },
            { rootMargin: '100px' }
        );

        if (containerRef.current) {
            observer.observe(containerRef.current);
        }

        return () => observer.disconnect();
    }, [highPriority, isVisible]);

    useEffect(() => {
        if (!isVisible) return;

        let isMounted = true;
        const abortController = new AbortController();

        const initializeImage = async () => {
            setIsLoading(true);
            setError(null);

            try {
                const url = await searchImage(prompt, abortController.signal);
                if (isMounted) {
                    setImageUrl(url);
                }
            } catch (err: any) {
                if (err.message === 'AbortError') return;
                console.error(`Error searching image for prompt: "${prompt}"`, err.message);
                
                if (isMounted) {
                    setError('Image could not be loaded.');
                }
            } finally {
                if(isMounted) {
                    setIsLoading(false);
                }
            }
        };

        initializeImage();

        return () => {
            isMounted = false;
            abortController.abort();
        };
    }, [prompt, isVisible]);

    if (error) {
        return (
            <div ref={containerRef} className={`${className} bg-slate-100 border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-500 text-center p-4 rounded-lg`}>
                <PhotoIcon className="w-10 h-10 mb-2 text-slate-400" />
                <span className="text-xs font-medium">{error}</span>
            </div>
        );
    }

    if (isLoading || !imageUrl) {
        // Skeleton loader
        return <div ref={containerRef} className={`${className} bg-gray-200 animate-pulse rounded-md`}></div>;
    }

    return (
        <img
            ref={containerRef}
            src={imageUrl}
            alt={alt}
            className={className}
            loading={highPriority ? "eager" : "lazy"}
            referrerPolicy="no-referrer"
        />
    );
};

export default AIImage;
