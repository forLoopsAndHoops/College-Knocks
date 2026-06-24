/**
 * Friend Service
 * Handles friend system operations (client-side read operations)
 */

import { getFirestore, collection, doc, getDoc, getDocs, query, where } from '@react-native-firebase/firestore';
import { getAuth } from '@react-native-firebase/auth';
import { UserProfile } from '../types/type';
import { getUserProfileSafe, getUserProfileIfNotDeleted } from './profileService';

const db = getFirestore();
const usersCollection = collection(db, 'users');
const auth = getAuth();

// Get user's friends - show "Deleted Account" for deleted friends
export const getUserFriends = async (userId: string): Promise<{ data: UserProfile; uid: string }[]> => {
  try {
    // Get friend IDs from current user's private data
    const userPrivateDataRef = doc(usersCollection, userId, 'private', 'data');
    const userPrivateDataDoc = await getDoc(userPrivateDataRef);
    
    if (!userPrivateDataDoc.exists()) {
      throw new Error('User private data not found');
    }

    const userPrivateData = userPrivateDataDoc.data();
    if (!userPrivateData) {
      throw new Error('User private data is corrupted');
    }

    const friendIds = userPrivateData.friends || [];

    const friends: { data: UserProfile; uid: string }[] = [];
    for (const friendId of friendIds) {
      try {
        // Use safe version that shows "Deleted Account" for deleted users
        const friendProfile = await getUserProfileSafe(friendId);
        
        if (friendProfile) {
          friends.push({
            data: friendProfile,
            uid: friendId
          });
        }
      } catch (error) {
        console.error(`Error fetching friend ${friendId}:`, error);
      }
    }

    return friends;
  } catch (error) {
    console.error('Error getting user friends:', error);
    throw error;
  }
};

// Get user's friend requests - filter out deleted users
export const getUserFriendRequests = async (userId: string): Promise<{ data: UserProfile; uid: string }[]> => {
  try {
    // Get friend request IDs from current user's private data
    const userPrivateDataRef = doc(usersCollection, userId, 'private', 'data');
    const userPrivateDataDoc = await getDoc(userPrivateDataRef);
    
    if (!userPrivateDataDoc.exists()) {
      throw new Error('User private data not found');
    }

    const userPrivateData = userPrivateDataDoc.data();
    if (!userPrivateData) {
      throw new Error('User private data is corrupted');
    }

    const friendRequestIds = userPrivateData.friendRequests || [];

    const friendRequests: { data: UserProfile; uid: string }[] = [];
    for (const requestId of friendRequestIds) {
      try {
        // Use strict version that filters out deleted users
        const requesterProfile = await getUserProfileIfNotDeleted(requestId);
        
        if (requesterProfile) {
          friendRequests.push({
            data: requesterProfile,
            uid: requestId
          });
        }
      } catch (error) {
        console.error(`Error fetching friend request ${requestId}:`, error);
      }
    }

    return friendRequests;
  } catch (error) {
    console.error('Error getting friend requests:', error);
    throw error;
  }
};

// Get user's sent friend requests - filter out deleted users
export const getSentFriendRequests = async (userId: string): Promise<{ data: UserProfile; uid: string }[]> => {
  try {
    // Get sent friend request IDs from current user's private data
    const userPrivateDataRef = doc(usersCollection, userId, 'private', 'data');
    const userPrivateDataDoc = await getDoc(userPrivateDataRef);
    
    if (!userPrivateDataDoc.exists()) {
      throw new Error('User private data not found');
    }

    const userPrivateData = userPrivateDataDoc.data();
    if (!userPrivateData) {
      throw new Error('User private data is corrupted');
    }

    const sentRequestIds = userPrivateData.sentFriendRequests || [];

    const sentRequests: { data: UserProfile; uid: string }[] = [];
    for (const requestId of sentRequestIds) {
      try {
        // Use strict version that filters out deleted users
        const recipientProfile = await getUserProfileIfNotDeleted(requestId);
        
        if (recipientProfile) {
          sentRequests.push({
            data: recipientProfile,
            uid: requestId
          });
        }
      } catch (error) {
        console.error(`Error fetching sent friend request ${requestId}:`, error);
      }
    }

    return sentRequests;
  } catch (error) {
    console.error('Error getting sent friend requests:', error);
    throw error;
  }
};
