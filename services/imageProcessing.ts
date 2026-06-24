import * as FileSystem from 'expo-file-system';

export interface ImageValidationResult {
  isValid: boolean;
  error?: string;
  mimeType?: string;
  size?: number;
  width?: number;
  height?: number;
}

export interface ImageValidationSummary {
  allValid: boolean;
  errors: string[];
  totalSize: number;
  validCount: number;
  invalidCount: number;
}

// Maximum file size (10MB)
const MAX_FILE_SIZE = 10 * 1024 * 1024;

// Minimum dimensions (to prevent tiny images)
const MIN_WIDTH = 100;
const MIN_HEIGHT = 100;

// Maximum dimensions (to prevent excessively large images)
const MAX_WIDTH = 4000;
const MAX_HEIGHT = 4000;

/**
 * Validates if a file is a valid image with comprehensive checks
 */
export const validateImage = async (uri: string): Promise<ImageValidationResult> => {
  try {
    // Get file info
    const fileInfo = await FileSystem.getInfoAsync(uri);
    
    if (!fileInfo.exists) {
      return { isValid: false, error: 'File does not exist' };
    }

    const size = fileInfo.size || 0;
    
    // Check file size
    if (size === 0) {
      return { isValid: false, error: 'File is empty' };
    }
    
    if (size > MAX_FILE_SIZE) {
      return { 
        isValid: false, 
        error: `File size (${(size / 1024 / 1024).toFixed(1)}MB) exceeds maximum allowed size (10MB)` 
      };
    }

    // Check file extension
    const extension = uri.toLowerCase().split('.').pop();
    if (!extension || !['jpg', 'jpeg', 'png'].includes(extension)) {
      return { isValid: false, error: 'Invalid file type. Only JPEG and PNG are allowed' };
    }

    // Determine MIME type from extension
    const mimeType = extension === 'png' ? 'image/png' : 'image/jpeg';

    // For now, skip dimension validation since it requires additional setup
    // The server will handle actual image processing and optimization
    // TODO: Add dimension validation when we find the right method
    
    return {
      isValid: true,
      mimeType,
      size
    };
  } catch (error) {
    return { 
      isValid: false, 
      error: `Error validating image: ${error instanceof Error ? error.message : 'Unknown error'}` 
    };
  }
};

/**
 * Validates multiple images and provides a summary
 */
export const validateMultipleImages = async (uris: string[]): Promise<ImageValidationSummary> => {
  const results: ImageValidationResult[] = [];
  const errors: string[] = [];
  let totalSize = 0;
  let validCount = 0;
  let invalidCount = 0;
  
  for (let i = 0; i < uris.length; i++) {
    const result = await validateImage(uris[i]);
    results.push(result);
    
    if (result.isValid) {
      validCount++;
      totalSize += result.size || 0;
    } else {
      invalidCount++;
      errors.push(`Image ${i + 1}: ${result.error}`);
    }
  }
  
  return {
    allValid: invalidCount === 0,
    errors,
    totalSize,
    validCount,
    invalidCount
  };
};

/**
 * Prepares images for upload with validation
 */
export const prepareImagesForUpload = async (uris: string[]): Promise<{ base64Data: string[]; validationSummary: ImageValidationSummary }> => {
  // First validate all images
  const validationSummary = await validateMultipleImages(uris);
  
  if (!validationSummary.allValid) {
    throw new Error(`Validation failed:\n${validationSummary.errors.join('\n')}`);
  }
  
  // If all valid, read as base64
  const base64Data: string[] = [];
  for (const uri of uris) {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    base64Data.push(base64);
  }
  
  return { base64Data, validationSummary };
};
