/**
 * File Service
 * Handles file upload and management operations
 */

import { getFirestore, doc, updateDoc, arrayUnion, arrayRemove, getDoc } from '@react-native-firebase/firestore';
import { getAuth } from '@react-native-firebase/auth';
import storage from '@react-native-firebase/storage';
import functions from '@react-native-firebase/functions';
import * as FileSystem from 'expo-file-system';
import { validateImage, prepareImagesForUpload } from './imageProcessing';

const db = getFirestore();
const auth = getAuth();

/**
 * Uploads a profile picture to Firebase Storage via a secure Cloud Function.
 * @param imageUri The local file URI of the image to upload.
 * @returns An object with success status and the new profile picture's file path.
 */
export const uploadProfilePicture = async (imageUri: string) => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    // Validate image on client side first
    const validation = await validateImage(imageUri);
    if (!validation.isValid) {
      throw new Error(validation.error);
    }

    console.log(`Profile picture validation passed: ${(validation.size! / 1024 / 1024).toFixed(2)}MB ${validation.mimeType}`);

    // Read the image file as a Base64 string
    const base64Data = await FileSystem.readAsStringAsync(imageUri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    // Call the secure Cloud Function with the image data (server validates file type)
    const uploadProfilePictureFunction = functions().httpsCallable('uploadProfilePicture');
    const result = await uploadProfilePictureFunction({
      imageData: base64Data,
    });

    const responseData = result.data as { success: boolean; profilePicPath: string };
    console.log('Profile picture uploaded successfully via Cloud Function');
    
    // Return the file path directly - the client will generate the download URL when needed
    return { success: true, profilePicPath: responseData.profilePicPath };
  } catch (error) {
    console.error('Error uploading profile picture:', error);
    // Re-throw the error to be handled by the UI with improved error messages
    throw error;
  }
};

// Upload user photos
export const uploadUserPhotos = async (imageUris: string[]) => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    const userId = user.uid;

    // Validate files
    for (const imageUri of imageUris) {
      const fileInfo = await FileSystem.getInfoAsync(imageUri);
      if (!fileInfo.exists) {
        throw new Error('One or more files do not exist');
      }

      const fileSize = fileInfo.size || 0;
      const maxSize = 10 * 1024 * 1024; // 10MB
      if (fileSize > maxSize) {
        throw new Error('All files must be less than 10MB');
      }
    }

    const uploadedPhotos: string[] = [];

    // Upload each photo
    for (let i = 0; i < imageUris.length; i++) {
      const imageUri = imageUris[i];
      const timestamp = Date.now();
      const randomId = Math.random().toString(36).substring(2, 15);
      const fileName = `userPhotos/${userId}/${timestamp}_${randomId}_${i}.jpg`;

      const storageRef = storage().ref(fileName);
      await storageRef.putFile(imageUri);

      const downloadUrl = await storageRef.getDownloadURL();
      uploadedPhotos.push(downloadUrl);
    }

    // Update user profile
    const userRef = doc(db, 'users', userId);
    await updateDoc(userRef, {
      photos: arrayUnion(...uploadedPhotos),
      updatedAt: new Date(),
    });

    console.log('User photos uploaded successfully');
    return { success: true, photos: uploadedPhotos };
  } catch (error) {
    console.error('Error uploading user photos:', error);
    throw error;
  }
};

/**
 * Uploads exactly 3 user photos to Firebase Storage via a secure Cloud Function.
 * This function provides server-side validation and atomic updates.
 * @param imageUris Array of exactly 3 local file URIs of the images to upload.
 * @returns An object with success status and the uploaded photo URLs.
 */
export const uploadThreeUserPhotosViaCloudFunction = async (imageUris: string[]) => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    if (imageUris.length !== 3) {
      throw new Error('Exactly 3 photos are required');
    }

    // Validate and prepare all images on client side first
    console.log('Validating 3 user photos on client side...');
    const { base64Data: imageDataArray, validationSummary } = await prepareImagesForUpload(imageUris);
    
    console.log(`Validation passed: ${validationSummary.validCount}/3 images, total size: ${(validationSummary.totalSize / 1024 / 1024).toFixed(2)}MB`);

    // Call the secure Cloud Function with the image data (server validates file type)
    const uploadThreeUserPhotosFunction = functions().httpsCallable('uploadThreeUserPhotos');
    const result = await uploadThreeUserPhotosFunction({
      imageDataArray: imageDataArray,
    });

    const responseData = result.data as { 
      success: boolean; 
      photoPaths: string[];
      message: string;
    };
    
    console.log('Three user photos uploaded successfully via Cloud Function');
    
    // Generate download URLs for the file paths (same as profile picture function)
    const downloadUrls: string[] = [];
    for (const filePath of responseData.photoPaths) {
      try {
        const storageRef = storage().ref(filePath);
        const downloadUrl = await storageRef.getDownloadURL();
        downloadUrls.push(downloadUrl);
      } catch (error) {
        console.error('Error generating download URL for:', filePath, error);
        // If we can't get a download URL, use the file path as fallback
        downloadUrls.push(filePath);
      }
    }
    
    return { 
      success: true, 
      photos: downloadUrls, // Return as photos for client compatibility
      photoPaths: responseData.photoPaths,
      message: responseData.message
    };
  } catch (error) {
    console.error('Error uploading three user photos:', error);
    // Re-throw the error to be handled by the UI
    throw error;
  }
};

// Upload event photo
export const uploadEventPhoto = async (imageUri: string, eventId: string) => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    const userId = user.uid;

    // Get user's school
    const userDoc = await getDoc(doc(db, 'users', userId));
    if (!userDoc.exists()) {
      throw new Error('User profile not found');
    }
    const userData = userDoc.data();
    if (!userData) {
      throw new Error('User profile data is corrupted');
    }
    const userSchool = userData.school;

    if (!userSchool) {
      throw new Error('User must have a school set');
    }

    // Validate image on client side first
    const validation = await validateImage(imageUri);
    if (!validation.isValid) {
      throw new Error(validation.error);
    }

    console.log(`Event photo validation passed: ${(validation.size! / 1024 / 1024).toFixed(2)}MB ${validation.mimeType}`);

    // Generate unique filename
    const timestamp = Date.now();
    const randomId = Math.random().toString(36).substring(2, 15);
    const fileName = `eventPhotos/${userSchool}/${eventId}/${timestamp}_${randomId}.jpg`;

    // Upload to Firebase Storage
    const storageRef = storage().ref(fileName);
    await storageRef.putFile(imageUri);

    // Get download URL
    const downloadUrl = await storageRef.getDownloadURL();

    // Update event document
    const eventRef = doc(db, 'schools', userSchool, 'events', eventId);
    await updateDoc(eventRef, {
      photos: arrayUnion(downloadUrl),
      updatedAt: new Date(),
    });

    console.log('Event photo uploaded successfully');
    return { success: true, downloadUrl };
  } catch (error) {
    console.error('Error uploading event photo:', error);
    throw error;
  }
};



// Delete photo
export const deletePhoto = async (filePath: string) => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    // Delete from Firebase Storage
    const storageRef = storage().ref(filePath);
    await storageRef.delete();

    console.log('Photo deleted successfully');
    return { success: true };
  } catch (error) {
    console.error('Error deleting photo:', error);
    throw error;
  }
};

// Refresh signed URL
export const refreshSignedUrl = async (filePath: string): Promise<string> => {
  try {
    const refreshSignedUrlFunction = functions().httpsCallable('refreshSignedUrl');
    const result = await refreshSignedUrlFunction({ filePath });
    const responseData = result.data as { signedUrl: string };
    return responseData.signedUrl;
  } catch (error) {
    console.error('Error refreshing signed URL:', error);
    throw error;
  }
};

// Delete profile picture
export const deleteProfilePicture = async (): Promise<void> => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    const userId = user.uid;

    // Get current profile picture from the public profile subcollection
    const publicProfileRef = doc(db, 'users', userId, 'public', 'profile');
    const publicProfileDoc = await getDoc(publicProfileRef);
    
    if (!publicProfileDoc.exists()) {
      throw new Error('User public profile not found');
    }

    const publicProfileData = publicProfileDoc.data();
    if (!publicProfileData) {
      throw new Error('User public profile data is corrupted');
    }
    
    const currentProfilePic = publicProfileData.profilePic;

    if (currentProfilePic) {
      // Delete from Firebase Storage using the file path directly
      const storageRef = storage().ref(currentProfilePic);
      await storageRef.delete();
    }

    // Update the public profile
    await updateDoc(publicProfileRef, {
      profilePic: '', // Clear file path
      updatedAt: new Date(),
    });

    console.log('Profile picture deleted successfully');
  } catch (error) {
    console.error('Error deleting profile picture:', error);
    throw error;
  }
};

/**
 * Deletes all user photos from Firebase Storage via a secure Cloud Function.
 * This function provides server-side validation and atomic updates.
 * @returns An object with success status and deletion results.
 */
export const deleteAllUserPhotosViaCloudFunction = async () => {
  try {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }

    // Call the secure Cloud Function
    const deleteAllUserPhotosFunction = functions().httpsCallable('deleteAllUserPhotos');
    const result = await deleteAllUserPhotosFunction({});

    const responseData = result.data as { 
      success: boolean; 
      message: string;
      deletedCount: number;
      errorCount: number;
      totalPhotos: number;
    };
    
    console.log('All user photos deleted successfully via Cloud Function');
    
    return { 
      success: true, 
      message: responseData.message,
      deletedCount: responseData.deletedCount,
      errorCount: responseData.errorCount,
      totalPhotos: responseData.totalPhotos
    };
  } catch (error) {
    console.error('Error deleting all user photos:', error);
    // Re-throw the error to be handled by the UI
    throw error;
  }
};
