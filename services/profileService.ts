/**
 * Profile Service
 * Handles user profile read operations and utility functions
 * Updated for field-level security using subcollections
 */

import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  limit as limitQ,
} from '@react-native-firebase/firestore';
import { UserProfile, UserPrivateData } from '../types/type';

const db = getFirestore();

// Get public user profile by UID (readable by anyone)
export const getUserProfile = async (uid: string): Promise<UserProfile | null> => {
  console.log('👤 getUserProfile called for uid:', uid);
  console.log('📄 Getting public profile document...');
  
  try {
    const userDoc = await getDoc(doc(db, 'users', uid, 'public', 'profile'));
    console.log('📄 Public profile document exists:', userDoc.exists());
    
    if (userDoc.exists()) {
      console.log('✅ Public profile found');
      return userDoc.data() as UserProfile;
    }
    console.log('❌ Public profile not found');
    return null;
  } catch (error) {
    console.error('Error getting public profile:', error);
    return null;
  }
};

// Safe version that shows "Deleted Account" for deleted users
export const getUserProfileSafe = async (uid: string): Promise<UserProfile | null> => {
  try {
    // Check main user document first
    const userMainDoc = await getDoc(doc(db, 'users', uid));
    if (!userMainDoc.exists()) {
      return null;
    }
    
    const userMainData = userMainDoc.data();
    if (userMainData?.isDeleted) {
      // Return a "deleted user" profile instead of null
      return {
        username: "Deleted Account",
        school: "",
        profilePic: "",
        bio: "",
        instagram: "",
        homeTown: "",
        classYear: null,
        photoPaths: [],
        createdAt: userMainData.createdAt,
        updatedAt: userMainData.updatedAt,
        isDeleted: true // Flag to identify deleted users
      } as UserProfile;
    }
    
    // User is not deleted, fetch normal profile
    return await getUserProfile(uid);
  } catch (error) {
    console.error('Error fetching user profile safely:', error);
    return null;
  }
};

// Strict version that filters out deleted users entirely
export const getUserProfileIfNotDeleted = async (uid: string): Promise<UserProfile | null> => {
  const profile = await getUserProfileSafe(uid);
  return profile?.isDeleted ? null : profile;
};

// Get private user data by UID (readable only by owner)
export const getUserPrivateData = async (uid: string): Promise<UserPrivateData | null> => {
  console.log('🔒 getUserPrivateData called for uid:', uid);
  
  try {
    const privateDoc = await getDoc(doc(db, 'users', uid, 'private', 'data'));
    console.log('📄 Private data document exists:', privateDoc.exists());
    
    if (privateDoc.exists()) {
      console.log('✅ Private data found');
      return privateDoc.data() as UserPrivateData;
    }
    console.log('❌ Private data not found');
    return null;
  } catch (error) {
    console.error('Error getting private data:', error);
    return null;
  }
};

// Safe version for private data (only for current user)
export const getUserPrivateDataSafe = async (uid: string): Promise<UserPrivateData | null> => {
  try {
    // Check main user document first
    const userMainDoc = await getDoc(doc(db, 'users', uid));
    if (!userMainDoc.exists()) {
      return null;
    }
    
    const userMainData = userMainDoc.data();
    if (userMainData?.isDeleted) {
      return null; // Don't return private data for deleted users
    }
    
    // User is not deleted, fetch normal private data
    return await getUserPrivateData(uid);
  } catch (error) {
    console.error('Error fetching private data safely:', error);
    return null;
  }
};

// Get combined user data (public + private) for the current user
export const getCurrentUserData = async (uid: string): Promise<{ profile: UserProfile | null; privateData: UserPrivateData | null }> => {
  console.log('👤 getCurrentUserData called for uid:', uid);
  
  try {
    const [profile, privateData] = await Promise.all([
      getUserProfile(uid),
      getUserPrivateData(uid)
    ]);
    
    return { profile, privateData };
  } catch (error) {
    console.error('Error getting current user data:', error);
    return { profile: null, privateData: null };
  }
};

// Safe version for current user data
export const getCurrentUserDataSafe = async (uid: string): Promise<{ profile: UserProfile | null; privateData: UserPrivateData | null }> => {
  console.log('👤 getCurrentUserDataSafe called for uid:', uid);
  
  try {
    const [profile, privateData] = await Promise.all([
      getUserProfileSafe(uid),
      getUserPrivateDataSafe(uid)
    ]);
    
    return { profile, privateData };
  } catch (error) {
    console.error('Error getting current user data safely:', error);
    return { profile: null, privateData: null };
  }
};

// Check if user has completed profile setup
export const hasCompletedProfileSetup = async (uid: string): Promise<boolean> => {
  try {
    const profile = await getUserProfile(uid);
    return !!(profile && profile.username && profile.username.trim() !== '');
  } catch (error) {
    console.error('Error checking profile setup:', error);
    return false;
  }
};

// Safe version for profile setup check
export const hasCompletedProfileSetupSafe = async (uid: string): Promise<boolean> => {
  try {
    const profile = await getUserProfileSafe(uid);
    return !!(profile && !profile.isDeleted && profile.username && profile.username.trim() !== '');
  } catch (error) {
    console.error('Error checking profile setup safely:', error);
    return false;
  }
};

// Get user by username
export const getUserByUsername = async (username: string): Promise<UserProfile | null> => {
  try {
    const usersCollection = collection(db, 'users');
    const snapshot = await getDocs(usersCollection);
    
    for (const userDoc of snapshot.docs) {
      const profile = await getUserProfile(userDoc.id);
      if (profile && profile.username === username) {
        return profile;
      }
    }
    return null;
  } catch (error) {
    console.error('Error getting user by username:', error);
    return null;
  }
};

// Safe version for username lookup
export const getUserByUsernameSafe = async (username: string): Promise<UserProfile | null> => {
  try {
    const usersCollection = collection(db, 'users');
    const snapshot = await getDocs(usersCollection);
    
    for (const userDoc of snapshot.docs) {
      const profile = await getUserProfileSafe(userDoc.id);
      if (profile && profile.username === username) {
        return profile;
      }
    }
    return null;
  } catch (error) {
    console.error('Error getting user by username safely:', error);
    return null;
  }
};

// Get user by email
export const getUserByEmail = async (email: string): Promise<UserPrivateData | null> => {
  try {
    // This would need to be implemented with a proper email index
    // For now, return null as this function needs proper implementation
    console.warn('getUserByEmail not fully implemented - needs email index');
    return null;
  } catch (error) {
    console.error('Error getting user by email:', error);
    return null;
  }
};

// Safe version for email lookup
export const getUserByEmailSafe = async (email: string): Promise<UserPrivateData | null> => {
  try {
    // This would need to be implemented with a proper email index
    // For now, return null as this function needs proper implementation
    console.warn('getUserByEmailSafe not fully implemented - needs email index');
    return null;
  } catch (error) {
    console.error('Error getting user by email safely:', error);
    return null;
  }
};

// Get unviewed accepted events count (from private data)
export const getUnviewedAcceptedEventsCount = async (uid: string): Promise<number> => {
  try {
    const privateData = await getUserPrivateData(uid);
    return privateData?.unviewedAcceptedEvents || 0;
  } catch (error) {
    console.error('Error getting unviewed accepted events count:', error);
    return 0;
  }
};


