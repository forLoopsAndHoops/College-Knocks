/**
 * Like Service
 * Client-side functions to interact with like/unlike cloud functions
 */

import { getFunctions, httpsCallable } from '@react-native-firebase/functions';
import { getAuth } from '@react-native-firebase/auth';
import { getCurrentUserData } from './profileService';

const functions = getFunctions();

/**
 * Like an event using cloud function
 * @param eventId - The ID of the event to like
 * @returns Promise with the result of the like operation
 */
export const likeEvent = async (eventId: string) => {
  try {
    const user = getAuth().currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    const userData = await getCurrentUserData(user.uid);
    if (!userData.profile?.school) {
      throw new Error('User school not found');
    }
    const userSchool = userData.profile.school;

    const likeEventFunction = httpsCallable(functions, 'likeEvent');
    const result = await likeEventFunction({
      eventId,
      userSchool
    });

    return result.data;
  } catch (error: any) {
    console.error('Error liking event:', error);
    throw new Error(error.message || 'Failed to like event');
  }
};

/**
 * Unlike an event using cloud function
 * @param eventId - The ID of the event to unlike
 * @returns Promise with the result of the unlike operation
 */
export const unlikeEvent = async (eventId: string) => {
  try {
    const user = getAuth().currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    const userData = await getCurrentUserData(user.uid);
    if (!userData.profile?.school) {
      throw new Error('User school not found');
    }
    const userSchool = userData.profile.school;

    const unlikeEventFunction = httpsCallable(functions, 'unlikeEvent');
    const result = await unlikeEventFunction({
      eventId,
      userSchool
    });

    return result.data;
  } catch (error: any) {
    console.error('Error unliking event:', error);
    throw new Error(error.message || 'Failed to unlike event');
  }
};
