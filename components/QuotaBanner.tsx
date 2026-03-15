import React, { useEffect, useState } from 'react';
import { TelemetryState, telemetry } from '../services/telemetryService';
import { AlertTriangleIcon, CheckCircleIcon, ClockIcon, XCircleIcon, SettingsIcon } from './Icons';

interface QuotaBannerProps {
    state: TelemetryState;
}

export const QuotaBanner: React.FC<QuotaBannerProps> = ({ state }) => {
    const [timeLeft, setTimeLeft] = useState<number>(0);

    useEffect(() => {
        if (state.retryEta) {
            const updateTimer = () => {
                const remaining = Math.max(0, Math.ceil((state.retryEta! - Date.now()) / 1000));
                setTimeLeft(remaining);
            };
            updateTimer();
            const interval = setInterval(updateTimer, 1000);
            return () => clearInterval(interval);
        }
    }, [state.retryEta]);

    if (state.quotaState === 'healthy') return null;

    const getBannerConfig = () => {
        switch (state.quotaState) {
            case 'limited':
                return {
                    bg: 'bg-yellow-50',
                    border: 'border-yellow-400',
                    text: 'text-yellow-800',
                    icon: <AlertTriangleIcon className="w-5 h-5 text-yellow-500" />,
                    message: 'Approaching AI limits. Some requests may be delayed.',
                };
            case 'cooling_down':
                return {
                    bg: 'bg-orange-50',
                    border: 'border-orange-400',
                    text: 'text-orange-800',
                    icon: <ClockIcon className="w-5 h-5 text-orange-500" />,
                    message: `AI service cooling down. Retrying in ${timeLeft}s...`,
                };
            case 'degraded':
                return {
                    bg: 'bg-red-50',
                    border: 'border-red-400',
                    text: 'text-red-800',
                    icon: <XCircleIcon className="w-5 h-5 text-red-500" />,
                    message: 'AI service degraded. Using local fallbacks and cached data.',
                };
            default:
                return null;
        }
    };

    const config = getBannerConfig();
    if (!config) return null;

    return (
        <div className={`${config.bg} border-l-4 ${config.border} p-4 mb-4 rounded-r-md shadow-sm transition-all duration-300`}>
            <div className="flex items-center">
                <div className="flex-shrink-0">
                    {config.icon}
                </div>
                <div className="ml-3 flex-1 flex justify-between items-center">
                    <p className={`text-sm font-medium ${config.text}`}>
                        {config.message}
                    </p>
                    <label className="flex items-center cursor-pointer ml-4">
                        <div className="relative">
                            <input 
                                type="checkbox" 
                                className="sr-only" 
                                checked={state.textOnlyMode}
                                onChange={(e) => telemetry.setTextOnlyMode(e.target.checked)}
                            />
                            <div className={`block w-10 h-6 rounded-full transition-colors ${state.textOnlyMode ? 'bg-indigo-500' : 'bg-gray-300'}`}></div>
                            <div className={`dot absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform ${state.textOnlyMode ? 'transform translate-x-4' : ''}`}></div>
                        </div>
                        <div className={`ml-2 text-xs font-medium ${config.text}`}>
                            Text-Only Mode
                        </div>
                    </label>
                </div>
            </div>
        </div>
    );
};

export const SessionUsagePanel: React.FC<{ state: TelemetryState }> = ({ state }) => {
    return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 mt-6">
            <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center">
                <SettingsIcon className="w-4 h-4 mr-2 text-slate-500" />
                Session Usage
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-slate-50 p-3 rounded-lg">
                    <p className="text-xs text-slate-500 uppercase tracking-wider font-medium">Plan Requests</p>
                    <p className="text-xl font-bold text-slate-800">{state.stats.planRequests}</p>
                </div>
                <div className="bg-slate-50 p-3 rounded-lg">
                    <p className="text-xs text-slate-500 uppercase tracking-wider font-medium">Swaps Used</p>
                    <p className="text-xl font-bold text-slate-800">{state.stats.swapsUsed}</p>
                </div>
                <div className="bg-slate-50 p-3 rounded-lg">
                    <p className="text-xs text-slate-500 uppercase tracking-wider font-medium">Image Requests</p>
                    <p className="text-xl font-bold text-slate-800">{state.stats.imageRequests}</p>
                </div>
                <div className="bg-slate-50 p-3 rounded-lg">
                    <p className="text-xs text-slate-500 uppercase tracking-wider font-medium">Cache Served</p>
                    <p className="text-xl font-bold text-slate-800">{state.stats.cachedResponsesServed}</p>
                </div>
            </div>
        </div>
    );
};
