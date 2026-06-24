import { useState, useEffect, useCallback, useMemo } from 'react';
import storage from '@react-native-firebase/storage';

// Simple cache for user photo URLs to avoid re-fetching
const userPhotoURLCache = new Map<string, string>();

export const useUserPhotosURL = (photoPaths: string[] | null | undefined) => {
  const [photoURLs, setPhotoURLs] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  // Helper function to convert file path to download URL with caching
  const getDownloadURL = useCallback(async (filePath: string): Promise<string | null> => {
    if (!filePath) return null;
    
    // If it's already a URL, return it as-is
    if (filePath.startsWith('http')) return filePath;
    
    // Check cache first
    if (userPhotoURLCache.has(filePath)) {
      const cachedURL = userPhotoURLCache.get(filePath);
      if (cachedURL) {
        return cachedURL;
      }
    }
    
    // It's a file path, convert to download URL
    try {
      const storageRef = storage().ref(filePath);
      const url = await storageRef.getDownloadURL();
      // Cache the URL for future use
      userPhotoURLCache.set(filePath, url);
      return url;
    } catch (error) {
      console.error('❌ Error generating user photo download URL for:', filePath, error);
      return null;
    }
  }, []);

  // Memoize photoPaths to prevent unnecessary re-renders
  const memoizedPhotoPaths = useMemo(() => {
    if (!photoPaths || !Array.isArray(photoPaths) || photoPaths.length !== 3) {
      return null;
    }
    return photoPaths;
  }, [photoPaths]);

  // Load user photo download URLs
  useEffect(() => {
    if (memoizedPhotoPaths) {
      setLoading(true);
      Promise.all(memoizedPhotoPaths.map(path => getDownloadURL(path)))
        .then(urls => {
          setPhotoURLs(urls.filter(Boolean) as string[]);
        })
        .catch(error => {
          console.error('Error loading user photo URLs:', error);
          setPhotoURLs([]);
        })
        .finally(() => {
          setLoading(false);
        });
    } else {
      setPhotoURLs([]);
      setLoading(false);
    }
  }, [memoizedPhotoPaths]); // Only depend on memoized photo paths

  return { photoURLs, loading };
};

// Utility function to clear user photo cache (useful when photos are deleted)
export const clearUserPhotoCache = (filePath?: string) => {
  if (filePath) {
    userPhotoURLCache.delete(filePath);
  } else {
    userPhotoURLCache.clear();
  }
};
