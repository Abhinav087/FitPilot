import { Exercise, Meal } from '../types';

export const fallbackExercises: Exercise[] = [
    { name: 'Push-ups', sets: 3, reps: '10-15', description: 'Standard push-ups', targetMuscle: 'Chest', imageUrl: 'pushups' },
    { name: 'Squats', sets: 3, reps: '15-20', description: 'Bodyweight squats', targetMuscle: 'Legs', imageUrl: 'squats' },
    { name: 'Plank', sets: 3, reps: '30-60s', description: 'Forearm plank', targetMuscle: 'Core', duration: 60, imageUrl: 'plank' },
    { name: 'Lunges', sets: 3, reps: '10-12 per leg', description: 'Walking lunges', targetMuscle: 'Legs', imageUrl: 'lunges' },
    { name: 'Jumping Jacks', sets: 3, reps: '30-60s', description: 'Standard jumping jacks', targetMuscle: 'Full Body', duration: 60, imageUrl: 'jumping,jacks' },
];

export const fallbackMeals: Meal[] = [
    { name: 'Breakfast', description: 'Oatmeal with berries and nuts', calories: 350, macros: { protein: 10, carbs: 50, fat: 12 }, imageUrl: 'oatmeal,berries' },
    { name: 'Lunch', description: 'Chicken salad with olive oil dressing', calories: 450, macros: { protein: 35, carbs: 15, fat: 25 }, imageUrl: 'chicken,salad' },
    { name: 'Dinner', description: 'Baked salmon with quinoa and broccoli', calories: 550, macros: { protein: 40, carbs: 45, fat: 20 }, imageUrl: 'salmon,quinoa' },
    { name: 'Snack', description: 'Greek yogurt with honey', calories: 200, macros: { protein: 15, carbs: 25, fat: 5 }, imageUrl: 'greek,yogurt' },
];

export const getFallbackExercise = (targetMuscle: string): Exercise => {
    const match = fallbackExercises.find(e => e.targetMuscle.toLowerCase() === targetMuscle.toLowerCase());
    return match || fallbackExercises[0];
};

export const getFallbackMeal = (name: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack'): Meal => {
    const match = fallbackMeals.find(m => m.name === name);
    return match || fallbackMeals[0];
};
