import { Type } from '@google/genai';
import { UserProfile, ActivityData, FitnessPlan, Meal, Exercise } from '../types';
import { generateContentWithRetry } from './apiClient';
import { hashString, getCachedText, setCachedText } from './cacheService';
import { telemetry } from './telemetryService';

import { getFallbackExercise, getFallbackMeal } from './fallbackData';

const exerciseSchema = {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      sets: { type: Type.INTEGER },
      reps: { type: Type.STRING },
      description: { type: Type.STRING },
      targetMuscle: { type: Type.STRING },
      duration: { type: Type.INTEGER },
      imageUrl: { type: Type.STRING },
    },
    required: ['name', 'sets', 'reps', 'description', 'targetMuscle', 'imageUrl'],
};

const fitnessPlanSchema = {
  type: Type.OBJECT,
  properties: {
    workoutPlan: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          dayOfWeek: { type: Type.STRING },
          focus: { type: Type.STRING },
          exercises: {
            type: Type.ARRAY,
            items: exerciseSchema,
          },
        },
        required: ['dayOfWeek', 'focus', 'exercises'],
      },
    },
    dietPlan: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          dayOfWeek: { type: Type.STRING },
          meals: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING, enum: ['Breakfast', 'Lunch', 'Dinner', 'Snack'] },
                description: { type: Type.STRING },
                calories: { type: Type.INTEGER },
                macros: {
                    type: Type.OBJECT,
                    properties: {
                        protein: { type: Type.INTEGER },
                        carbs: { type: Type.INTEGER },
                        fat: { type: Type.INTEGER },
                    },
                    required: ['protein', 'carbs', 'fat'],
                },
                imageUrl: { type: Type.STRING }
              },
              required: ['name', 'description', 'calories', 'macros', 'imageUrl'],
            },
          },
          dailyCalorieTarget: { type: Type.INTEGER },
        },
        required: ['dayOfWeek', 'meals', 'dailyCalorieTarget'],
      },
    },
    generalAdvice: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    motivationalQuote: { type: Type.STRING },
    dailyTip: { type: Type.STRING }
  },
  required: ['workoutPlan', 'dietPlan', 'generalAdvice', 'motivationalQuote', 'dailyTip'],
};



export const getFitnessPlan = async (userProfile: UserProfile, activityData: ActivityData, signal?: AbortSignal): Promise<FitnessPlan> => {
  telemetry.track({ type: 'plan_request', context: 'getFitnessPlan' });
  const profileString = JSON.stringify(userProfile);
  const cacheKey = `plan_${await hashString(profileString)}`;
  
  const cachedPlan = await getCachedText<FitnessPlan>(cacheKey);
  if (cachedPlan) {
      telemetry.track({ type: 'cache_hit', context: 'getFitnessPlan' });
      return cachedPlan;
  }
  telemetry.track({ type: 'cache_miss', context: 'getFitnessPlan' });

  const prompt = `
    Create a 7-day fitness and diet plan.
    Profile: ${profileString}
    Constraints:
    - Workouts: Match equipment & fitness level.
    - Diet: Match budget, allergies, restrictions, goals.
    - Images: Provide concise comma-separated search queries.
    Output strict JSON matching schema.
  `;
  
  try {
      const start = Date.now();
      const response = await generateContentWithRetry({
        model: 'gemini-3.1-flash-preview',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: fitnessPlanSchema,
        },
      }, signal);
      
      const parsedPlan = JSON.parse(response.text) as FitnessPlan;
      telemetry.track({ type: 'model_success', context: 'getFitnessPlan', model: 'gemini-3.1-flash-preview', durationMs: Date.now() - start });
      
      await setCachedText(cacheKey, parsedPlan);
      
      return parsedPlan;
  } catch (e: any) {
      telemetry.track({ type: 'model_fail', context: 'getFitnessPlan', error: e.message });
      console.error("Plan generation failed:", e);
      throw new Error("Failed to generate plan.");
  }
};

export const findYouTubeVideoForExercise = async (exercise: Exercise): Promise<{ youtubeVideoId: string; youtubeStartTime?: number }> => {
    const prompt = `
      Find YouTube video for exercise: "${exercise.name}".
      Return ONLY JSON: {"youtubeVideoId": "11-char-id", "youtubeStartTime": number_seconds}.
    `;

    try {
        const start = Date.now();
        const response = await generateContentWithRetry({
            model: 'gemini-3.1-flash-preview',
            contents: prompt,
            config: {
              tools: [{ googleSearch: {} }],
            },
        });
        
        const text = response.text?.replace(/```json/g, '').replace(/```/g, '').trim() || '{}';
        const videoData = JSON.parse(text) as { youtubeVideoId: string; youtubeStartTime?: number };
        if (!videoData.youtubeVideoId) throw new Error("Invalid ID");
        
        telemetry.track({ type: 'model_success', context: 'findYouTubeVideo', model: 'gemini-3.1-flash-preview', durationMs: Date.now() - start });
        return videoData;
    } catch (e: any) {
        telemetry.track({ type: 'model_fail', context: 'findYouTubeVideo', error: e.message });
        throw new Error("Video search failed.");
    }
};

const inFlightSwaps = new Map<string, Promise<any>>();

export const getExerciseSwap = async (userProfile: UserProfile, exerciseToSwap: Exercise, difficulty: 'easier' | 'harder'): Promise<Exercise> => {
    telemetry.track({ type: 'swap_request', context: 'getExerciseSwap' });
    const contextString = JSON.stringify({ profile: userProfile, exercise: exerciseToSwap, difficulty });
    const cacheKey = `exercise_swap_${await hashString(contextString)}`;
    
    const cachedSwap = await getCachedText<Exercise>(cacheKey);
    if (cachedSwap) {
        telemetry.track({ type: 'cache_hit', context: 'getExerciseSwap' });
        return cachedSwap;
    }
    telemetry.track({ type: 'cache_miss', context: 'getExerciseSwap' });

    if (inFlightSwaps.has(cacheKey)) {
        return inFlightSwaps.get(cacheKey) as Promise<Exercise>;
    }

    const prompt = `
      Swap exercise for ${difficulty} alternative.
      Profile: ${JSON.stringify({ gender: userProfile.gender, goal: userProfile.fitnessGoal, equipment: userProfile.homeEquipment })}
      Original: ${JSON.stringify(exerciseToSwap)}
      Return 1 exercise matching JSON schema.
    `;

    const promise = (async () => {
        try {
            const start = Date.now();
            const response = await generateContentWithRetry({
                model: 'gemini-3.1-flash-preview',
                contents: prompt,
                config: {
                  responseMimeType: 'application/json',
                  responseSchema: exerciseSchema,
                },
            });

            const newExercise = JSON.parse(response.text) as Exercise;
            telemetry.track({ type: 'model_success', context: 'getExerciseSwap', model: 'gemini-3.1-flash-preview', durationMs: Date.now() - start });
            await setCachedText(cacheKey, newExercise);
            return newExercise;
        } catch (e: any) {
            telemetry.track({ type: 'model_fail', context: 'getExerciseSwap', error: e.message });
            telemetry.track({ type: 'fallback_hit', context: 'getExerciseSwap_fallback' });
            return getFallbackExercise(exerciseToSwap.targetMuscle);
        }
    })();

    inFlightSwaps.set(cacheKey, promise);
    try {
        return await promise;
    } finally {
        inFlightSwaps.delete(cacheKey);
    }
};

export const getMealSwap = async (userProfile: UserProfile, mealToSwap: Meal): Promise<Meal> => {
    telemetry.track({ type: 'swap_request', context: 'getMealSwap' });
    const contextString = JSON.stringify({ profile: userProfile, meal: mealToSwap });
    const cacheKey = `meal_swap_${await hashString(contextString)}`;
    
    const cachedSwap = await getCachedText<Meal>(cacheKey);
    if (cachedSwap) {
        telemetry.track({ type: 'cache_hit', context: 'getMealSwap' });
        return cachedSwap;
    }
    telemetry.track({ type: 'cache_miss', context: 'getMealSwap' });

    if (inFlightSwaps.has(cacheKey)) {
        return inFlightSwaps.get(cacheKey) as Promise<Meal>;
    }

    const mealSchema = {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, enum: ['Breakfast', 'Lunch', 'Dinner', 'Snack'] },
        description: { type: Type.STRING },
        calories: { type: Type.INTEGER },
        macros: {
          type: Type.OBJECT,
          properties: {
            protein: { type: Type.INTEGER },
            carbs: { type: Type.INTEGER },
            fat: { type: Type.INTEGER },
          },
          required: ['protein', 'carbs', 'fat'],
        },
        imageUrl: { type: Type.STRING }
      },
      required: ['name', 'description', 'calories', 'macros', 'imageUrl'],
    };
  
    const prompt = `
      Swap meal. Keep similar calories/macros.
      Profile: ${JSON.stringify({ goal: userProfile.fitnessGoal, restrictions: userProfile.dietaryRestrictions, allergies: userProfile.allergies })}
      Original: ${JSON.stringify(mealToSwap)}
      Return 1 meal matching JSON schema.
    `;
  
    const promise = (async () => {
        try {
            const start = Date.now();
            const response = await generateContentWithRetry({
              model: 'gemini-3.1-flash-preview',
              contents: prompt,
              config: {
                responseMimeType: 'application/json',
                responseSchema: mealSchema,
              },
            });
          
            const parsedMeal = JSON.parse(response.text) as Meal;
            telemetry.track({ type: 'model_success', context: 'getMealSwap', model: 'gemini-3.1-flash-preview', durationMs: Date.now() - start });
            await setCachedText(cacheKey, parsedMeal);
            return parsedMeal;
        } catch (e: any) {
            telemetry.track({ type: 'model_fail', context: 'getMealSwap', error: e.message });
            telemetry.track({ type: 'fallback_hit', context: 'getMealSwap_fallback' });
            return getFallbackMeal(mealToSwap.name as any);
        }
    })();

    inFlightSwaps.set(cacheKey, promise);
    try {
        return await promise;
    } finally {
        inFlightSwaps.delete(cacheKey);
    }
  };