import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Image, ActivityIndicator, Alert, Animated, Easing, Modal, TextInput } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { getUserProfileSafe } from '../services/profileService';
import { UserProfile } from '../types/type';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import * as Linking from 'expo-linking';
import { useProfilePicURL } from '../services/useProfilePicURL';
import { useUserPhotosURL } from '../services/useUserPhotosURL';
import functions from '@react-native-firebase/functions';
import { getAuth } from '@react-native-firebase/auth';

interface KnockProfileProps {
  userId?: string;
  username?: string;
  onClose?: () => void;
  showCloseButton?: boolean;
  embedded?: boolean; // New prop for embedded mode
}

export default function KnockProfile({ userId, username, onClose, showCloseButton = true, embedded = false }: KnockProfileProps) {
  
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [animating, setAnimating] = useState(false);
  const slideAnim = useState(new Animated.Value(0))[0];
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportDescription, setReportDescription] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const user = getAuth().currentUser;
  
  // Use the profile picture hook
  const { profilePicURL, loading: profilePicLoading } = useProfilePicURL(profile?.profilePic);
  
  // Use the user photos hook
  const { photoURLs, loading: photosLoading } = useUserPhotosURL(profile?.photoPaths);

  // Use props if provided, otherwise fall back to params
  const params = useLocalSearchParams();
  const targetUserId = userId || (typeof params.userId === 'string' ? params.userId : '');
  const targetUsername = username || (typeof params.username === 'string' ? params.username : '');

  useEffect(() => {
    const loadProfile = async () => {
      if (!targetUserId && !targetUsername) {
        setError('No user ID or username provided');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        let userProfile: UserProfile | null = null;
        
        if (targetUserId) {
          // Use safe version that handles deleted users
          userProfile = await getUserProfileSafe(targetUserId);
        } else if (targetUsername) {
          // If we only have username, we might need to implement a search function
          // For now, we'll show an error
          setError('User ID is required to load profile');
          setLoading(false);
          return;
        }

        if (userProfile) {
          setProfile(userProfile);
        } else {
          setError('User not found');
        }
      } catch (err) {
        console.error('❌ KnockProfile - Error loading profile:', err);
        setError('Failed to load profile');
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, [targetUserId, targetUsername]);

  const handleClose = () => {
    if (onClose) {
      onClose();
    } else {
      router.back();
    }
  };

  const handleInstagramPress = () => {
    if (profile?.instagram) {
      Linking.openURL(`https://instagram.com/${profile.instagram}`);
    }
  };

  const handleReportUser = async () => {
    if (!user || !targetUserId) return;
    
    if (reportDescription.trim().length === 0) {
      Alert.alert('Error', 'Please provide a reason for reporting this user.');
      return;
    }

    setSubmittingReport(true);
    try {
      const submitReportFunction = functions().httpsCallable('submitReport');
      const result = await submitReportFunction({
        reportedType: 'user',
        reportedId: targetUserId,
        description: reportDescription.trim()
      });
      
      const data = result.data as { success: boolean; message?: string; reportsRemaining?: number };
      
      if (data.success) {
        Alert.alert(
          'Report Submitted', 
          `Thank you for your report. ${data.reportsRemaining || 0} reports remaining this hour.`
        );
        setShowReportModal(false);
        setReportDescription('');
      } else {
        Alert.alert('Error', data.message || 'Failed to submit report. Please try again.');
      }
    } catch (error: any) {
      console.error('Error submitting report:', error);
      Alert.alert('Error', error.message || 'Failed to submit report. Please try again.');
    } finally {
      setSubmittingReport(false);
    }
  };

  const animateToIndex = (newIndex: number, direction: 'left' | 'right') => {
    if (animating) return;
    
    setAnimating(true);
    const startValue = direction === 'left' ? -300 : 300;
    slideAnim.setValue(startValue);
    
    Animated.timing(slideAnim, {
      toValue: 0,
      duration: 300,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setPhotoIndex(newIndex);
      setAnimating(false);
    });
  };

  const nextPhoto = () => {
    if (!photoURLs || photoURLs.length === 0) return;
    const nextIndex = (photoIndex + 1) % photoURLs.length;
    animateToIndex(nextIndex, 'left');
  };

  const prevPhoto = () => {
    if (!photoURLs || photoURLs.length === 0) return;
    const prevIndex = photoIndex === 0 ? photoURLs.length - 1 : photoIndex - 1;
    animateToIndex(prevIndex, 'right');
  };

  // Render deleted user differently
  const renderDeletedUser = () => (
    <View style={styles.deletedUserContainer}>
      <View style={styles.deletedUserAvatar}>
        <FontAwesome5 name="user-slash" size={48} color="rgba(255, 255, 255, 0.5)" />
      </View>
      <Text style={styles.deletedUserText}>Deleted Account</Text>
      <Text style={styles.deletedUserSubtext}>This user has deleted their account</Text>
    </View>
  );

  // Render normal profile
  const renderNormalProfile = () => (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      {/* Profile Header */}
      <View style={styles.profileHeader}>
        <View style={styles.profilePicContainer}>
          {profilePicLoading ? (
            <View style={styles.profilePicPlaceholder}>
              <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.8)" />
            </View>
          ) : profilePicURL ? (
            <Image source={{ uri: profilePicURL }} style={styles.profilePic} />
          ) : (
            <View style={styles.profilePicPlaceholder}>
              <FontAwesome5 name="user" size={48} color="rgba(255, 107, 107, 0.9)" />
            </View>
          )}
        </View>
        
        <Text style={styles.username}>@{profile?.username}</Text>
        
        {profile?.bio && (
          <Text style={styles.bio}>{profile.bio}</Text>
        )}
        
        {profile?.instagram && (
          <TouchableOpacity style={styles.instagramButton} onPress={handleInstagramPress}>
            <FontAwesome5 name="instagram" size={16} color="rgba(255, 107, 107, 0.9)" />
            <Text style={styles.instagramText}>@{profile.instagram}</Text>
          </TouchableOpacity>
        )}

        {/* Report Button */}
        {user && targetUserId !== user.uid && (
          <TouchableOpacity 
            style={styles.reportButton}
            onPress={() => setShowReportModal(true)}
          >
            <FontAwesome5 name="flag" size={16} color="rgba(255, 152, 0, 0.9)" />
            <Text style={styles.reportButtonText}>Report User</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Photos Section */}
      {photoURLs && photoURLs.length > 0 && (
        <View style={styles.photosSection}>
          <Text style={styles.sectionTitle}>Photos</Text>
          <View style={styles.photoContainer}>
            <Animated.View style={[styles.photoSlide, { transform: [{ translateX: slideAnim }] }]}>
              {photosLoading ? (
                <View style={styles.photoPlaceholder}>
                  <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.8)" />
                </View>
              ) : (
                <Image 
                  source={{ uri: photoURLs[photoIndex] }} 
                  style={styles.photo} 
                  resizeMode="cover"
                />
              )}
            </Animated.View>
            
            {photoURLs.length > 1 && (
              <>
                <TouchableOpacity style={[styles.photoNavButton, styles.prevButton]} onPress={prevPhoto}>
                  <FontAwesome5 name="chevron-left" size={20} color="white" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.photoNavButton, styles.nextButton]} onPress={nextPhoto}>
                  <FontAwesome5 name="chevron-right" size={20} color="white" />
                </TouchableOpacity>
                <View style={styles.photoIndicator}>
                  <Text style={styles.photoIndicatorText}>{photoIndex + 1} / {photoURLs.length}</Text>
                </View>
              </>
            )}
          </View>
        </View>
      )}

      {/* Profile Details */}
      <View style={styles.detailsSection}>
        <Text style={styles.sectionTitle}>Details</Text>
        
        {profile?.username && (
          <View style={styles.detailRow}>
            <FontAwesome5 name="user" size={16} color="rgba(255, 107, 107, 0.9)" />
            <Text style={styles.detailText}>@{profile.username}</Text>
          </View>
        )}
        
        {profile?.bio && (
          <View style={styles.detailRow}>
            <FontAwesome5 name="quote-left" size={16} color="rgba(255, 107, 107, 0.9)" />
            <Text style={styles.detailText}>{profile.bio}</Text>
          </View>
        )}
        
        {profile?.homeTown && (
          <View style={styles.detailRow}>
            <FontAwesome5 name="map-marker-alt" size={16} color="rgba(255, 107, 107, 0.9)" />
            <Text style={styles.detailText}>{profile.homeTown}</Text>
          </View>
        )}
        
        {profile?.classYear && (
          <View style={styles.detailRow}>
            <FontAwesome5 name="graduation-cap" size={16} color="rgba(255, 107, 107, 0.9)" />
            <Text style={styles.detailText}>Class of {profile.classYear}</Text>
          </View>
        )}
        
        {profile?.instagram && (
          <TouchableOpacity style={styles.detailRow} onPress={handleInstagramPress}>
            <FontAwesome5 name="instagram" size={16} color="rgba(255, 107, 107, 0.9)" />
            <Text style={styles.detailText}>@{profile.instagram}</Text>
            <FontAwesome5 name="external-link-alt" size={12} color="rgba(255, 107, 107, 0.7)" />
          </TouchableOpacity>
        )}
      </View>
    </ScrollView>
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.9)" />
        <Text style={styles.loadingText}>Loading profile...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.errorContainer}>
        <FontAwesome5 name="exclamation-triangle" size={48} color="rgba(255, 107, 107, 0.9)" />
        <Text style={styles.errorText}>{error}</Text>
        {showCloseButton && (
          <TouchableOpacity style={styles.closeButton} onPress={handleClose}>
            <Text style={styles.closeButtonText}>Close</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={styles.errorContainer}>
        <FontAwesome5 name="user-slash" size={48} color="rgba(255, 255, 255, 0.5)" />
        <Text style={styles.errorText}>User not found</Text>
        {showCloseButton && (
          <TouchableOpacity style={styles.closeButton} onPress={handleClose}>
            <Text style={styles.closeButtonText}>Close</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      {showCloseButton && (
        <View style={styles.header}>
          <TouchableOpacity style={styles.closeButton} onPress={handleClose}>
            <FontAwesome5 name="times" size={20} color="rgba(255, 255, 255, 0.8)" />
          </TouchableOpacity>
        </View>
      )}

      {/* Profile Content */}
      {profile.isDeleted ? renderDeletedUser() : renderNormalProfile()}

      {/* Report Modal */}
      <Modal
        visible={showReportModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowReportModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Report User</Text>
            <Text style={styles.modalSubtitle}>Why are you reporting this user?</Text>
            
            <TextInput
              style={styles.reportInput}
              placeholder="Please describe the issue..."
              placeholderTextColor="rgba(255, 255, 255, 0.5)"
              value={reportDescription}
              onChangeText={setReportDescription}
              multiline
              maxLength={150}
              textAlignVertical="top"
            />
            
            <Text style={styles.characterCount}>
              {reportDescription.length}/150 characters
            </Text>
            
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => {
                  setShowReportModal(false);
                  setReportDescription('');
                }}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[styles.submitButton, submittingReport && styles.submitButtonDisabled]}
                onPress={handleReportUser}
                disabled={submittingReport}
              >
                {submittingReport ? (
                  <ActivityIndicator size="small" color="white" />
                ) : (
                  <Text style={styles.submitButtonText}>Submit Report</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
  },
  embeddedContainer: {
    flex: undefined, // Remove flex when embedded
    backgroundColor: 'transparent', // Make background transparent when embedded
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
  },
  loadingText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.8)',
    marginTop: 12,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
    padding: 20,
  },
  errorText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.8)',
    marginTop: 12,
    textAlign: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 20,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(147, 112, 219, 0.6)',
  },
  closeButton: {
    padding: 10,
  },
  closeButtonText: {
    color: 'rgba(255, 107, 107, 0.9)',
    fontSize: 16,
    fontWeight: '600',
  },
  profileHeader: {
    alignItems: 'center',
    paddingVertical: 30,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(147, 112, 219, 0.6)',
  },
  profilePicContainer: {
    marginBottom: 16,
  },
  profilePic: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 3,
    borderColor: 'rgba(255, 107, 107, 0.8)',
  },
  profilePicPlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: 'rgba(255, 107, 107, 0.8)',
  },
  username: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
    marginBottom: 4,
  },
  bio: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.8)',
    marginHorizontal: 16,
    marginBottom: 16,
    textAlign: 'center',
  },
  instagramButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.6)',
    marginHorizontal: 16,
    marginBottom: 16,
  },
  instagramText: {
    fontSize: 16,
    color: 'rgba(255, 107, 107, 0.9)',
    marginLeft: 8,
    fontWeight: '500',
  },
  photosSection: {
    marginHorizontal: 16,
    marginTop: 16,
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.6)',
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  photoContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
  },
  photoSlide: {
    width: 280,
    height: 280,
    borderRadius: 16,
    marginVertical: 8,
    overflow: 'hidden',
  },
  photoPlaceholder: {
    width: 280,
    height: 280,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'rgba(255, 107, 107, 0.6)',
    marginVertical: 8,
    backgroundColor: 'rgba(25, 25, 35, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  photo: {
    width: 280,
    height: 280,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'rgba(255, 107, 107, 0.6)',
    marginVertical: 8,
  },
  photoNavButton: {
    position: 'absolute',
    top: '50%',
    padding: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.6)',
  },
  prevButton: {
    left: 10,
  },
  nextButton: {
    right: 10,
  },
  photoIndicator: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingVertical: 8,
    alignItems: 'center',
  },
  photoIndicatorText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.8)',
    fontWeight: '600',
  },
  detailsSection: {
    marginHorizontal: 16,
    marginTop: 16,
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.6)',
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  detailText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.8)',
    marginLeft: 8,
  },
  deletedUserContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  deletedUserAvatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: 'rgba(255, 107, 107, 0.8)',
    marginBottom: 16,
  },
  deletedUserText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
    marginBottom: 4,
  },
     deletedUserSubtext: {
     fontSize: 16,
     color: 'rgba(255, 255, 255, 0.7)',
   },
   sectionTitle: {
     fontSize: 18,
     fontWeight: 'bold',
     color: 'rgba(255, 255, 255, 0.95)',
     marginBottom: 12,
   },
   reportButton: {
     flexDirection: 'row',
     alignItems: 'center',
     paddingVertical: 12,
     paddingHorizontal: 16,
     backgroundColor: 'rgba(255, 152, 0, 0.1)',
     borderRadius: 8,
     borderWidth: 1,
     borderColor: 'rgba(255, 152, 0, 0.3)',
     marginTop: 16,
   },
   reportButtonText: {
     color: 'rgba(255, 152, 0, 0.9)',
     fontSize: 16,
     fontWeight: '600',
     marginLeft: 8,
   },
   modalOverlay: {
     flex: 1,
     backgroundColor: 'rgba(0, 0, 0, 0.7)',
     justifyContent: 'center',
     alignItems: 'center',
     padding: 20,
   },
   modalContent: {
     backgroundColor: 'rgba(25, 25, 35, 0.95)',
     borderRadius: 12,
     padding: 20,
     width: '100%',
     maxWidth: 400,
     borderWidth: 1,
     borderColor: 'rgba(255, 107, 107, 0.3)',
   },
   modalTitle: {
     fontSize: 20,
     fontWeight: 'bold',
     color: 'rgba(255, 255, 255, 0.95)',
     textAlign: 'center',
     marginBottom: 8,
   },
   modalSubtitle: {
     fontSize: 16,
     color: 'rgba(255, 255, 255, 0.7)',
     textAlign: 'center',
     marginBottom: 20,
   },
   reportInput: {
     backgroundColor: 'rgba(15, 15, 20, 0.95)',
     borderRadius: 8,
     padding: 12,
     color: 'rgba(255, 255, 255, 0.9)',
     fontSize: 16,
     minHeight: 100,
     borderWidth: 1,
     borderColor: 'rgba(255, 107, 107, 0.3)',
   },
   characterCount: {
     fontSize: 12,
     color: 'rgba(255, 255, 255, 0.5)',
     textAlign: 'right',
     marginTop: 8,
   },
   modalButtons: {
     flexDirection: 'row',
     justifyContent: 'space-between',
     marginTop: 20,
     gap: 12,
   },
   cancelButton: {
     flex: 1,
     paddingVertical: 12,
     borderRadius: 8,
     backgroundColor: 'rgba(255, 255, 255, 0.1)',
     alignItems: 'center',
   },
   cancelButtonText: {
     color: 'rgba(255, 255, 255, 0.8)',
     fontSize: 16,
     fontWeight: '600',
   },
   submitButton: {
     flex: 1,
     paddingVertical: 12,
     borderRadius: 8,
     backgroundColor: 'rgba(255, 107, 107, 0.9)',
     alignItems: 'center',
   },
   submitButtonDisabled: {
     opacity: 0.5,
   },
   submitButtonText: {
     color: 'white',
     fontSize: 16,
     fontWeight: '600',
   },
});
