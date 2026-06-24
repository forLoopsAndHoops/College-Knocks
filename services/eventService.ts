/**
 * Event Service
 * Handles event operations with the new three-tier architecture
 */

import { getFirestore, collection, doc, getDoc, getDocs, query, where, orderBy, limit, startAfter } from '@react-native-firebase/firestore';
import { getAuth } from '@react-native-firebase/auth';
import functions from '@react-native-firebase/functions';
import * as FileSystem from 'expo-file-system';
import { PublicEventInfo } from '../types/type';

const db = getFirestore();
const auth = getAuth();

// Helper function to get user's school from new subcollection structure
const getUserSchool = async (): Promise<string> => {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('User not authenticated');
  }
  
  const publicProfileRef = doc(db, 'users', user.uid, 'public', 'profile');
  const publicProfileSnap = await getDoc(publicProfileRef);
  
  if (!publicProfileSnap.exists()) {
    throw new Error('User profile not found');
  }
  
  const profileData = publicProfileSnap.data();
  
  if (!profileData || !profileData.school) {
    throw new Error('User must have a school set');
  }
  
  return profileData.school;
};

// Helper function to convert Firestore timestamps to dates
const convertTimestampsToDates = (data: any): any => {
  if (!data) return data;

  const converted: any = {};
  Object.keys(data).forEach(key => {
    const value = data[key];
    if (value && typeof value === 'object' && value.toDate) {
      converted[key] = value.toDate();
    } else if (Array.isArray(value)) {
      converted[key] = value.map(item => 
        item && typeof item === 'object' && item.toDate ? item.toDate() : item
      );
    } else {
      converted[key] = value;
    }
  });
  return converted;
};



// Create event (calls cloud function)
export const createEvent = async (eventData: any): Promise<string> => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    // Validate that exclusivity is provided
    if (!eventData.exclusivity) {
      throw new Error('Event exclusivity type is required');
    }

    // Convert photo URI to base64 if provided
    if (eventData.photo && typeof eventData.photo === 'string' && eventData.photo.startsWith('file://')) {
      try {
        console.log('📸 Converting photo to base64...');
        const base64Data = await FileSystem.readAsStringAsync(eventData.photo, {
          encoding: FileSystem.EncodingType.Base64,
        });
        eventData.photo = base64Data; // Replace URI with base64
        console.log('✅ Photo converted to base64 successfully');
      } catch (photoError) {
        console.error('❌ Error converting photo to base64:', photoError);
        throw new Error('Failed to process photo. Please try again.');
      }
    }

    // Call the unified createEvent cloud function
    const cloudFunction = functions().httpsCallable('createEvent');
    
    console.log(`🚀 Creating ${eventData.exclusivity} event`);
    console.log('Event data being sent:', {
        ...eventData,
        photo: eventData.photo ? '[BASE64_PHOTO_DATA]' : undefined
    });
    
    const result = await cloudFunction(eventData);
    
    const response = result.data as { success: boolean; eventId: string; message?: string };
    
    if (response.success) {
      console.log('✅ Event created successfully with ID:', response.eventId);
      return response.eventId;
    } else {
      throw new Error(response.message || 'Failed to create event');
    }
  } catch (error: any) {
    console.error('Error creating event:', error);
    
    // Handle Firebase Functions errors
    if (error.code) {
      switch (error.code) {
        case 'functions/unavailable':
          throw new Error('Event creation service is temporarily unavailable. Please try again later.');
        case 'functions/deadline-exceeded':
          throw new Error('Event creation timed out. Please try again.');
        case 'functions/resource-exhausted':
          throw new Error('Service is currently overloaded. Please try again later.');
        case 'functions/unauthenticated':
          throw new Error('Authentication required. Please sign in and try again.');
        case 'functions/permission-denied':
          throw new Error('You do not have permission to create events.');
        case 'functions/invalid-argument':
          throw new Error('Invalid event data provided. Please check your input.');
        case 'functions/not-found':
          throw new Error('Event creation service not found. Please contact support.');
        case 'functions/already-exists':
          throw new Error('An event with this information already exists.');
        case 'functions/failed-precondition':
          throw new Error('Event creation failed due to invalid state. Please try again.');
        case 'functions/aborted':
          throw new Error('Event creation was cancelled. Please try again.');
        case 'functions/out-of-range':
          throw new Error('Event data is out of valid range. Please check your input.');
        case 'functions/unimplemented':
          throw new Error('This event type is not yet supported.');
        case 'functions/internal':
          throw new Error('Internal server error. Please try again later.');
        case 'functions/data-loss':
          throw new Error('Data loss occurred. Please try again.');
        default:
          // For custom error messages from our cloud functions
          if (error.message) {
            throw new Error(error.message);
          }
          throw new Error(`Event creation failed: ${error.code}`);
      }
    }
    
    // Handle network/connection errors
    if (error.message?.includes('network') || error.message?.includes('connection')) {
      throw new Error('Network connection error. Please check your internet connection and try again.');
    }
    
    // Handle timeout errors
    if (error.message?.includes('timeout') || error.message?.includes('deadline')) {
      throw new Error('Request timed out. Please try again.');
    }
    
    // Re-throw the original error if we can't categorize it
    throw error;
  }
};

// Get all events (updated for three-tier structure)
export const getEvents = async (): Promise<(PublicEventInfo & { docId: string })[]> => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    const userSchool = await getUserSchool();

    // Get events from school collection (excluding deleted events)
    const eventsCollection = collection(db, 'schools', userSchool, 'events');
    const q = query(eventsCollection, where('isDeleted', '==', false), orderBy('createdAt', 'desc'));
    const snapshot = await getDocs(q);

    // For each event, get the public info from subcollection
    const events = await Promise.all(
      snapshot.docs.map(async (eventDoc: any) => {
        const eventId = eventDoc.id;
        
        // Get public info from subcollection
        const publicInfoDoc = await getDoc(doc(db, 'schools', userSchool, 'events', eventId, 'public', 'info'));
        
        if (!publicInfoDoc.exists()) {
          console.warn(`Public info not found for event ${eventId}`);
          return null;
        }

        const publicData = publicInfoDoc.data() as PublicEventInfo;
        return { ...publicData, docId: eventId };
      })
    );

    // Filter out null events and convert timestamps
    return events
      .filter((event: any) => event !== null)
      .map((event: any) => convertTimestampsToDates(event));
  } catch (error) {
    console.error('Error getting events:', error);
    throw error;
  }
};

// Get events with pagination (updated for three-tier structure)
export const getEventsPaginated = async (
  limitNum: number,
  startAfterDoc?: any
): Promise<{ events: (PublicEventInfo & { docId: string; calendarDate?: string })[]; lastDoc: any }> => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    const userSchool = await getUserSchool();

    // Get events from school collection with pagination (excluding deleted events)
    const eventsCollection = collection(db, 'schools', userSchool, 'events');
    
    // Query by createdAt field for safe, consistent ordering (excluding deleted events)
    let q = query(eventsCollection, where('isDeleted', '==', false), orderBy('createdAt', 'desc'), limit(limitNum));
    
    if (startAfterDoc) {
      q = query(q, startAfter(startAfterDoc));
    }
    
    const snapshot = await getDocs(q);
    console.log(`📄 Found ${snapshot.docs.length} event documents`);

    // If no events found, return empty result
    if (snapshot.docs.length === 0) {
      console.log('📄 No events found in database');
      return { events: [], lastDoc: null };
    }

    // For each event, get the public info from subcollection
    const events = await Promise.all(
      snapshot.docs.map(async (eventDoc: any) => {
        const eventId = eventDoc.id;
        console.log(`📄 Processing event ${eventId}`);
        
        try {
          // Get main document data (includes calendarDate)
          const mainDocData = eventDoc.data();
          
          // Get public info from subcollection
          const publicInfoDoc = await getDoc(doc(db, 'schools', userSchool, 'events', eventId, 'public', 'info'));
          
          if (!publicInfoDoc.exists()) {
            console.warn(`Public info not found for event ${eventId}`);
            return null;
          }

          const publicData = publicInfoDoc.data() as PublicEventInfo;
          console.log(`📄 Public data for event ${eventId}:`, publicData);
          
          // Combine main document data (including calendarDate) with public info
          return { 
            ...publicData, 
            calendarDate: mainDocData.calendarDate, // Include calendarDate from main document
            docId: eventId 
          } as PublicEventInfo & { docId: string; calendarDate?: string };
        } catch (error) {
          console.error(`❌ Error processing event ${eventId}:`, error);
          return null;
        }
      })
    );

    // Filter out null events and convert timestamps
    const validEvents = events
      .filter((event: any) => event !== null)
      .map((event: any) => {
        // Convert Firestore timestamps to JavaScript dates
        const convertedEvent = { ...event };
        if (convertedEvent.createdAt && typeof convertedEvent.createdAt === 'object' && convertedEvent.createdAt.toDate) {
          convertedEvent.createdAt = convertedEvent.createdAt.toDate();
        }
        if (convertedEvent.updatedAt && typeof convertedEvent.updatedAt === 'object' && convertedEvent.updatedAt.toDate) {
          convertedEvent.updatedAt = convertedEvent.updatedAt.toDate();
        }
        if (convertedEvent.eventTime && typeof convertedEvent.eventTime === 'object' && convertedEvent.eventTime.toDate) {
          convertedEvent.eventTime = convertedEvent.eventTime.toDate();
        }
        return convertedEvent;
      });
    
    const lastDoc = snapshot.docs[snapshot.docs.length - 1];
  
    return { events: validEvents, lastDoc };
  } catch (error) {
    console.error('Error getting events with pagination:', error);
    throw error;
  }
};

// Get recent events filtered by calendar date (yesterday or later)
export const getRecentEventsPaginated = async (
  limitNum: number,
  startAfterDoc?: any
): Promise<{ events: (PublicEventInfo & { docId: string; calendarDate?: string })[]; lastDoc: any }> => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    const userSchool = await getUserSchool();

    // Calculate yesterday's date in YYYY-MM-DD format
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    // Get events from school collection with pagination and calendar date filter
    const eventsCollection = collection(db, 'schools', userSchool, 'events');
    
    // Query by createdAt field for recent ordering, filtered by calendar date and excluding deleted events
    let q = query(
      eventsCollection, 
      where('isDeleted', '==', false), 
      orderBy('createdAt', 'desc'), 
      limit(limitNum)
    );
    
    if (startAfterDoc) {
      q = query(q, startAfter(startAfterDoc));
    }
    
    const snapshot = await getDocs(q);
    console.log(`📄 Found ${snapshot.docs.length} event documents`);

    // If no events found, return empty result
    if (snapshot.docs.length === 0) {
      console.log('📄 No events found in database');
      return { events: [], lastDoc: null };
    }

    // For each event, get the public info from subcollection and filter by calendar date
    const events = await Promise.all(
      snapshot.docs.map(async (eventDoc: any) => {
        const eventId = eventDoc.id;
        console.log(`📄 Processing event ${eventId}`);
        
        try {
          // Get main document data (includes calendarDate)
          const mainDocData = eventDoc.data();
          
          // Get public info from subcollection
          const publicInfoDoc = await getDoc(doc(db, 'schools', userSchool, 'events', eventId, 'public', 'info'));
          
          if (!publicInfoDoc.exists()) {
            console.warn(`Public info not found for event ${eventId}`);
            return null;
          }

          const publicData = publicInfoDoc.data() as PublicEventInfo;
          
          // Filter out events with calendar date before yesterday
          if (mainDocData.calendarDate && mainDocData.calendarDate < yesterday) {
            console.log(`📄 Filtering out event ${eventId} with calendar date ${mainDocData.calendarDate} (before ${yesterday})`);
            return null;
          }
          
          console.log(`📄 Public data for event ${eventId}:`, publicData);
          
          return { 
            ...publicData, 
            calendarDate: mainDocData.calendarDate, // Include calendarDate from main document
            docId: eventId 
          } as PublicEventInfo & { docId: string; calendarDate?: string };
        } catch (error) {
          console.error(`❌ Error processing event ${eventId}:`, error);
          return null;
        }
      })
    );

    // Filter out null events and convert timestamps
    const validEvents = events
      .filter((event: any) => event !== null)
      .map((event: any) => {
        // Convert Firestore timestamps to JavaScript dates
        const convertedEvent = { ...event };
        if (convertedEvent.createdAt && typeof convertedEvent.createdAt === 'object' && convertedEvent.createdAt.toDate) {
          convertedEvent.createdAt = convertedEvent.createdAt.toDate();
        }
        if (convertedEvent.updatedAt && typeof convertedEvent.updatedAt === 'object' && convertedEvent.updatedAt.toDate) {
          convertedEvent.updatedAt = convertedEvent.updatedAt.toDate();
        }
        if (convertedEvent.eventTime && typeof convertedEvent.eventTime === 'object' && convertedEvent.eventTime.toDate) {
          convertedEvent.eventTime = convertedEvent.eventTime.toDate();
        }
        return convertedEvent;
      });
    
    const lastDoc = snapshot.docs[snapshot.docs.length - 1];
  
    return { events: validEvents, lastDoc };
  } catch (error) {
    console.error('Error getting recent events with pagination:', error);
    throw error;
  }
};

// Get upcoming events ordered by calendar date
export const getUpcomingEventsPaginated = async (
  limitNum: number,
  startAfterDoc?: any
): Promise<{ events: (PublicEventInfo & { docId: string; calendarDate?: string })[]; lastDoc: any }> => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    const userSchool = await getUserSchool();

    // Calculate yesterday's date in YYYY-MM-DD format (no less than one day ago)
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    // Get events from school collection with pagination and calendar date filter
    const eventsCollection = collection(db, 'schools', userSchool, 'events');
    
    // Query by calendar date for proper "happening soon" ordering
    // Note: This will require a compound index: isDeleted + calendarDate
    let q = query(
      eventsCollection, 
      where('isDeleted', '==', false), 
      orderBy('calendarDate', 'asc'),  // Order by calendar date ascending (earliest first)
      limit(limitNum)
    );
    
    if (startAfterDoc) {
      q = query(q, startAfter(startAfterDoc));
    }
    
    const snapshot = await getDocs(q);
    console.log(`📄 Found ${snapshot.docs.length} event documents`);

    // If no events found, return empty result
    if (snapshot.docs.length === 0) {
      console.log('📄 No events found in database');
      return { events: [], lastDoc: null };
    }

    // For each event, get the public info from subcollection and filter by calendar date
    const events = await Promise.all(
      snapshot.docs.map(async (eventDoc: any) => {
        const eventId = eventDoc.id;
        console.log(`📄 Processing event ${eventId}`);
        
        try {
          // Get main document data (includes calendarDate)
          const mainDocData = eventDoc.data();
          
          // Get public info from subcollection
          const publicInfoDoc = await getDoc(doc(db, 'schools', userSchool, 'events', eventId, 'public', 'info'));
          
          if (!publicInfoDoc.exists()) {
            console.warn(`Public info not found for event ${eventId}`);
            return null;
          }

          const publicData = publicInfoDoc.data() as PublicEventInfo;
          
          // Filter out events with calendar date before yesterday (no less than one day ago)
          if (mainDocData.calendarDate && mainDocData.calendarDate < yesterday) {
            console.log(`📄 Filtering out event ${eventId} with calendar date ${mainDocData.calendarDate} (before ${yesterday})`);
            return null;
          }
          
          console.log(`📄 Public data for event ${eventId}:`, publicData);
          
          return { 
            ...publicData, 
            calendarDate: mainDocData.calendarDate, // Include calendarDate from main document
            docId: eventId 
          } as PublicEventInfo & { docId: string; calendarDate?: string };
        } catch (error) {
          console.error(`❌ Error processing event ${eventId}:`, error);
          return null;
        }
      })
    );

    // Filter out null events and convert timestamps
    const validEvents = events
      .filter((event: any) => event !== null)
      .map((event: any) => {
        // Convert Firestore timestamps to JavaScript dates
        const convertedEvent = { ...event };
        if (convertedEvent.createdAt && typeof convertedEvent.createdAt === 'object' && convertedEvent.createdAt.toDate) {
          convertedEvent.createdAt = convertedEvent.createdAt.toDate();
        }
        if (convertedEvent.updatedAt && typeof convertedEvent.updatedAt === 'object' && convertedEvent.updatedAt.toDate) {
          convertedEvent.updatedAt = convertedEvent.updatedAt.toDate();
        }
        if (convertedEvent.eventTime && typeof convertedEvent.eventTime === 'object' && convertedEvent.eventTime.toDate) {
          convertedEvent.eventTime = convertedEvent.eventTime.toDate();
        }
        return convertedEvent;
      });
    
    const lastDoc = snapshot.docs[snapshot.docs.length - 1];
  
    return { events: validEvents, lastDoc };
  } catch (error) {
    console.error('Error getting upcoming events with pagination:', error);
    throw error;
  }
};

// Get event by ID (updated for three-tier structure)
export const getEventById = async (eventId: string): Promise<PublicEventInfo | null> => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    const userSchool = await getUserSchool();

    // Get event main document first to check if it's deleted
    const eventMainDoc = await getDoc(doc(db, 'schools', userSchool, 'events', eventId));
    
    if (!eventMainDoc.exists()) {
      return null;
    }
    
    const eventMainData = eventMainDoc.data();
    if (eventMainData?.isDeleted) {
      return null; // Event is deleted
    }
    
    // Get public info from subcollection
    const publicInfoDoc = await getDoc(doc(db, 'schools', userSchool, 'events', eventId, 'public', 'info'));
    
    if (!publicInfoDoc.exists()) {
      return null;
    }

    const publicData = publicInfoDoc.data() as PublicEventInfo;

    return convertTimestampsToDates(publicData) as PublicEventInfo;
  } catch (error) {
    console.error('Error getting event by ID:', error);
    throw error;
  }
};




