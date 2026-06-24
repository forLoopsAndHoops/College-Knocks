import { useState, useEffect, useCallback } from 'react';
import storage from '@react-native-firebase/storage';

// Simple cache for profile picture URLs to avoid re-fetching
const profilePicURLCache = new Map<string, string>();

export const useProfilePicURL = (profilePicPath: string | null | undefined) => {
  const [profilePicURL, setProfilePicURL] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Helper function to convert file path to download URL with caching
  const getDownloadURL = useCallback(async (filePath: string): Promise<string | null> => {
    if (!filePath) return null;
    
    // If it's already a URL, return it as-is
    if (filePath.startsWith('http')) return filePath;
    
    // Check cache first
    if (profilePicURLCache.has(filePath)) {
      const cachedURL = profilePicURLCache.get(filePath);
      if (cachedURL) {
        return cachedURL;
      }
    }
    
    // It's a file path, convert to download URL
    try {
      const storageRef = storage().ref(filePath);
      const url = await storageRef.getDownloadURL();
      // Cache the URL for future use
      profilePicURLCache.set(filePath, url);
      return url;
    } catch (error) {
      console.error('❌ Error generating profile picture download URL for:', filePath, error);
      return null;
    }
  }, []);

  // Load profile picture download URL
  useEffect(() => {
    if (profilePicPath && typeof profilePicPath === 'string') {
      setLoading(true);
      getDownloadURL(profilePicPath)
        .then(url => {
          setProfilePicURL(url);
        })
        .catch(error => {
          console.error('Error loading profile picture URL:', error);
          setProfilePicURL(null);
        })
        .finally(() => {
          setLoading(false);
        });
    } else {
      setProfilePicURL(null);
      setLoading(false);
    }
  }, [profilePicPath, getDownloadURL]);

  return { profilePicURL, loading };
};

// Utility function to clear profile picture cache (useful when profile pictures are deleted)
export const clearProfilePicCache = (filePath?: string) => {
  if (filePath) {
    profilePicURLCache.delete(filePath);
  } else {
    profilePicURLCache.clear();
  }
};
