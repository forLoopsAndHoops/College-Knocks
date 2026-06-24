import { useState } from 'react';
import { Image, View, StyleSheet, ScrollView, TouchableOpacity, Text, Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';

interface PhotoPickerProps {
  images: string[];
  setImages: (images: string[]) => void;
  maxPhotos?: number;
  aspectRatio?: [number, number];
  quality?: number;
  allowsEditing?: boolean;
  title?: string;
  showRemoveButtons?: boolean;
}

export default function PhotoPicker({ 
  images, 
  setImages, 
  maxPhotos = 10,
  aspectRatio = [4, 3], // Default to 4:3 for events
  quality = 0.85, // Match server-side quality
  allowsEditing = true,
  title = "Photos",
  showRemoveButtons = true
}: PhotoPickerProps) {
  const [loading, setLoading] = useState(false);

  const requestPermissions = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        'Permission Required',
        'Please grant permission to access your photo library.',
        [{ text: 'OK' }]
      );
      return false;
    }
    return true;
  };

  const pickImage = async () => {
    if (images.length >= maxPhotos) {
      Alert.alert('Maximum Photos Reached', `You can only add up to ${maxPhotos} photos.`);
      return;
    }

    const hasPermission = await requestPermissions();
    if (!hasPermission) return;

    setLoading(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing,
        aspect: aspectRatio,
        quality,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        setImages([...images, result.assets[0].uri]);
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to pick image. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const removeImage = (index: number) => {
    Alert.alert(
      'Remove Photo',
      'Are you sure you want to remove this photo?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Remove', 
          style: 'destructive',
          onPress: () => {
            const newImages = images.filter((_, i) => i !== index);
            setImages(newImages);
          }
        }
      ]
    );
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.count}>{images.length}/{maxPhotos}</Text>
      </View>

      {/* Add Photo Button */}
      <TouchableOpacity 
        style={[styles.addButton, images.length >= maxPhotos && styles.addButtonDisabled]} 
        onPress={pickImage}
        disabled={images.length >= maxPhotos || loading}
      >
        <FontAwesome5 
          name={loading ? "spinner" : "plus"} 
          size={16} 
          color={images.length >= maxPhotos ? "#ccc" : "#007AFF"} 
        />
        <Text style={[styles.addButtonText, images.length >= maxPhotos && styles.addButtonTextDisabled]}>
          {loading ? 'Adding...' : 'Add Photo'}
        </Text>
      </TouchableOpacity>

      {/* Photos Grid */}
      {images.length > 0 && (
        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={false}
          style={styles.photosContainer}
          contentContainerStyle={styles.photosContent}
        >
          {images.map((uri, idx) => (
            <View key={idx} style={styles.photoWrapper}>
              <Image source={{ uri }} style={styles.photo} />
              {showRemoveButtons && (
                <TouchableOpacity 
                  style={styles.removeButton} 
                  onPress={() => removeImage(idx)}
                >
                  <FontAwesome5 name="times" size={10} color="white" />
                </TouchableOpacity>
              )}
            </View>
          ))}
        </ScrollView>
      )}

      {/* Empty State */}
      {images.length === 0 && (
        <View style={styles.emptyState}>
          <FontAwesome5 name="images" size={32} color="#ccc" />
          <Text style={styles.emptyText}>No photos added yet</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  count: {
    fontSize: 14,
    color: '#666',
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f8f9fa',
    borderWidth: 2,
    borderColor: '#007AFF',
    borderStyle: 'dashed',
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 20,
    gap: 8,
  },
  addButtonDisabled: {
    borderColor: '#ccc',
    backgroundColor: '#f8f9fa',
  },
  addButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#007AFF',
  },
  addButtonTextDisabled: {
    color: '#ccc',
  },
  photosContainer: {
    marginTop: 12,
  },
  photosContent: {
    paddingRight: 20,
  },
  photoWrapper: {
    position: 'relative',
    marginRight: 12,
  },
  photo: {
    width: 80,
    height: 80,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#e9ecef',
  },
  removeButton: {
    position: 'absolute',
    top: -6,
    right: -6,
    backgroundColor: '#dc3545',
    borderRadius: 12,
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'white',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 20,
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
    marginTop: 12,
  },
  emptyText: {
    marginTop: 8,
    fontSize: 14,
    color: '#666',
  },
});
