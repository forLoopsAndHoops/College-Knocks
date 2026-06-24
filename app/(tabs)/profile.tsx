import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity, Alert, ScrollView, TextInput, Modal } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { getAuth } from '@react-native-firebase/auth';
import storage from '@react-native-firebase/storage';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { useEffect, useState, useCallback, useMemo } from 'react';
import { getCurrentUserData, getUserProfile, getUserPrivateData } from '../../services/profileService';
import { uploadProfilePicture, uploadThreeUserPhotosViaCloudFunction, deleteProfilePicture, deletePhoto, deleteAllUserPhotosViaCloudFunction } from '../../services/fileService';
import { useUserPhotosURL } from '../../services/useUserPhotosURL';
import { useFilteredInvitations } from '../../services/useFilteredInvitations';

import functions from '@react-native-firebase/functions';
import { ClassYear, GroupKnockRequest, KnockGroup, CoHostInvitation } from '../../types/type';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import { Image } from 'expo-image';

import { Button, ActivityIndicator } from 'react-native';
import { getFirestore, collection, doc, query, where, getDocs, getDoc, updateDoc, serverTimestamp } from '@react-native-firebase/firestore';
import { UserProfile, UserPrivateData } from '../../types/type';
import { useUserData } from '../../context/UserDataContext';

// Simple cache for photo URLs to avoid re-fetching
const photoURLCache = new Map<string, string>();

export default function ProfileScreen() {
  const user = getAuth().currentUser;
  
  // Use Firebase hooks for real-time data
  const { profile, privateData } = useUserData();
  
  // Use filtered invitations hook to exclude deleted events
  const { coHostInvitations, groupKnockRequests, loading: invitationsLoading } = useFilteredInvitations();
  
  // Extract data from context with memoization to prevent infinite re-renders
  const friendRequests = useMemo(() => privateData?.friendRequests || [], [privateData?.friendRequests]);
  const profilePicPath = useMemo(() => profile?.profilePic || null, [profile?.profilePic]);
  const photoPaths = useMemo(() => profile?.photoPaths || [], [profile?.photoPaths]);
  
  // Download URL states with loading indicators
  const [profilePicURL, setProfilePicURL] = useState<string | null>(null);
  const [profilePicLoading, setProfilePicLoading] = useState(false);
  
  // Use the user photos hook
  const { photoURLs, loading: photosLoading } = useUserPhotosURL(photoPaths);
  
  // Upload states
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  
  // Batch photo selection state
  const [selectedPhotos, setSelectedPhotos] = useState<string[]>([]);
  const [showPhotoSelector, setShowPhotoSelector] = useState(false);
  const [photoSelectionLoading, setPhotoSelectionLoading] = useState(false);

  // Friend system state
  const [friendUsername, setFriendUsername] = useState<string>('');
  const [sendingRequest, setSendingRequest] = useState(false);
  const [acceptingFriendRequest, setAcceptingFriendRequest] = useState<string | null>(null);
  const [rejectingFriendRequest, setRejectingFriendRequest] = useState<string | null>(null);
  const [acceptingGroupKnock, setAcceptingGroupKnock] = useState<string | null>(null);
  const [rejectingGroupKnock, setRejectingGroupKnock] = useState<string | null>(null);
  const [acceptingCoHostInvite, setAcceptingCoHostInvite] = useState<string | null>(null);
  const [rejectingCoHostInvite, setRejectingCoHostInvite] = useState<string | null>(null);

  // Helper function to convert file path to download URL with caching
  const getDownloadURL = useCallback(async (filePath: string): Promise<string | null> => {
    if (!filePath) return null;
    
    // If it's already a URL, return it as-is
    if (filePath.startsWith('http')) return filePath;
    
    // Check cache first
    if (photoURLCache.has(filePath)) {
      const cachedURL = photoURLCache.get(filePath);
      if (cachedURL) {
        return cachedURL;
      }
    }
    
    // It's a file path, convert to download URL
    try {
      const storageRef = storage().ref(filePath);
      const url = await storageRef.getDownloadURL();
      // Cache the URL for future use
      photoURLCache.set(filePath, url);
      return url;
    } catch (error) {
      console.error('❌ Error generating download URL for:', filePath, error);
      return null;
    }
  }, []);

  // Load profile picture download URL
  useEffect(() => {
    if (profilePicPath) {
      setProfilePicLoading(true);
      getDownloadURL(profilePicPath)
        .then(url => {
          setProfilePicURL(url);
        })
        .catch(error => {
          console.error('Error loading profile picture URL:', error);
          setProfilePicURL(null);
        })
        .finally(() => {
          setProfilePicLoading(false);
        });
    } else {
      setProfilePicURL(null);
      setProfilePicLoading(false);
    }
  }, [profilePicPath]); // Removed getDownloadURL from dependencies since it's stable



  // No manual loading needed - Firebase hooks handle it automatically

  // No manual refresh needed - Firebase hooks handle real-time updates automatically

  // Profile picture is now managed by Firebase hooks - no manual state needed

  // Delete profile picture function
  const handleDeleteProfilePicture = useCallback(async () => {
    if (!user || !profilePicPath) return;
    
    Alert.alert(
      'Delete Profile Picture',
      'Are you sure you want to delete your profile picture?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              setUploading(true);
              
              // Use the new deleteProfilePicture function
              await deleteProfilePicture();
              
              // Update local state
              setProfilePicURL(null);
              
              // Remove from cache
              if (profilePicPath) {
                photoURLCache.delete(profilePicPath);
              }
              
              Alert.alert('Success', 'Profile picture deleted successfully');
            } catch (error: any) {
              console.error('Error deleting profile picture:', error);
              Alert.alert('Error', error.message || 'Failed to delete profile picture');
            } finally {
              setUploading(false);
            }
          }
        }
      ]
    );
  }, [user, profilePicPath]);

  const handlePickProfilePhoto = useCallback(async () => {
    if (!user) return;
    try {
      // Request permissions
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Please grant permission to access your photo library.');
        return;
      }
      
      // Launch image picker
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const selectedUri = result.assets[0].uri;
        
        setUploading(true);
        try {
          console.log("=== Profile Picture Upload Started ===");
          console.log("Selected URI:", selectedUri);
          
          // Upload using cloud function first
          const uploadResult = await uploadProfilePicture(selectedUri);
          console.log("Upload result:", uploadResult);
          
          // Profile picture path is now managed by Firebase hooks - no manual state needed
          
        } catch (e: any) {
          console.error('Profile picture upload error:', e);
          // No need to revert since we never updated the UI
          Alert.alert('Upload Failed', e.message || 'Failed to upload profile picture');
        } finally {
          setUploading(false);
        }
      }
    } catch (error) {
      console.error('Error picking image:', error);
      Alert.alert('Error', 'Failed to pick image. Please try again.');
    }
  }, [user, profilePicPath]);

  // Batch photo selection - opens photo picker for multiple selection
  const handleSelectBatchPhotos = useCallback(async () => {
    if (!user) return;
    try {
      // Request permissions
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Please grant permission to access your photo library.');
        return;
      }
      
      // Launch image picker for multiple selection
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false, // Disable editing for batch selection
        allowsMultipleSelection: true,
        selectionLimit: 3, // Limit to exactly 3 photos
        quality: 0.8,
      });
      
      if (!result.canceled && result.assets && result.assets.length > 0) {
        if (result.assets.length !== 3) {
          Alert.alert('Invalid Selection', 'Please select exactly 3 photos.');
          return;
        }
        
        // Store selected photo URIs temporarily
        const photoUris = result.assets.map(asset => asset.uri);
        setSelectedPhotos(photoUris);
        setShowPhotoSelector(true);
      }
    } catch (error) {
      console.error('Error picking images:', error);
      Alert.alert('Error', 'Failed to pick images. Please try again.');
    }
  }, [user]);

  // Upload batch photos to Firebase Storage
  const handleUploadBatchPhotos = useCallback(async () => {
    if (!user || selectedPhotos.length !== 3) return;
    
    setPhotoSelectionLoading(true);
    try {
      // Upload using cloud function for secure server-side validation
      const result = await uploadThreeUserPhotosViaCloudFunction(selectedPhotos);
      
      // Photo paths are now managed by Firebase hooks - no manual state needed
      
      // Clear selection state
      setSelectedPhotos([]);
      setShowPhotoSelector(false);
      
      Alert.alert('Success', 'Photos uploaded successfully!');
    } catch (error: any) {
      console.error('Error uploading photos:', error);
      // No need to revert since we never updated the UI
      Alert.alert('Upload Failed', error.message || 'Failed to upload photos');
    } finally {
      setPhotoSelectionLoading(false);
    }
  }, [user, selectedPhotos]);

  // Batch delete all photos
  const handleRemoveAllPhotos = useCallback(() => {
    if (!user) return;
    
    Alert.alert(
      'Remove All Photos',
      'Are you sure you want to remove all photos? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Remove All', 
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              // Use cloud function for secure server-side deletion
              const result = await deleteAllUserPhotosViaCloudFunction();
              
              // Photo paths are now managed by Firebase hooks - no manual state needed
              
              // Clear from cache
              photoPaths.forEach(path => photoURLCache.delete(path));
              
              Alert.alert('Success', result.message);
            } catch (error: any) {
              console.error('Error removing photos:', error);
              // No need to revert since we never updated the UI
              Alert.alert('Error', error.message || 'Failed to remove photos');
            } finally {
              setDeleting(false);
            }
          }
        }
      ]
    );
  }, [user, photoPaths]);



  const handleLogout = () => {
    Alert.alert(
      'Logout',
      'Are you sure you want to logout?',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Logout',
          style: 'destructive',
          onPress: async () => {
            try {
              // Clear any cached data
              photoURLCache.clear();
              
              // Sign out - this will trigger listener cleanup in TabLayout
              await getAuth().signOut();
              
              // Navigate to auth screen
              router.replace('/');
            } catch (error) {
              console.error('Logout error:', error);
              Alert.alert('Error', 'Failed to logout');
            }
          },
        },
      ]
    );
  };





  // Client-side username validation function
  const checkUsernameExists = async (username: string): Promise<{ exists: boolean; sameSchool: boolean }> => {
    try {
      const { getFirestore, doc, getDoc } = await import('@react-native-firebase/firestore');
      const db = getFirestore();
      const usernameDoc = await getDoc(doc(db, "usernames", username.toLowerCase()));
      
      if (!usernameDoc.exists()) {
        return { exists: false, sameSchool: false };
      }
      
      const usernameData = usernameDoc.data();
      const sameSchool = usernameData?.school === profile?.school;
      
      return { exists: true, sameSchool };
    } catch (error) {
      console.error('Error checking username existence:', error);
      return { exists: false, sameSchool: false }; // Assume doesn't exist on error
    }
  };

  // Friend system functions
  const handleSendFriendRequest = async () => {
    if (!user || !friendUsername.trim()) return;
    
    // 0. Early validation: Check if user has a username
    if (!profile || !profile.username || profile.username.trim() === '') {
      Alert.alert('Profile Incomplete', 'You must set a username before sending friend requests.');
      return;
    }
    
    const trimmedUsername = friendUsername.trim().toLowerCase();
    
    // 1. Client-side pre-check: Validate it's not your own username
    if (trimmedUsername === profile.username.toLowerCase()) {
      Alert.alert('Invalid Request', 'You cannot send a friend request to yourself.');
      return;
    }
    
    // 2. Client-side pre-check: Validate username exists and is from same school
    setSendingRequest(true);
    try {
      const { exists, sameSchool } = await checkUsernameExists(trimmedUsername);
      if (!exists) {
        Alert.alert('User Not Found', 'This username does not exist. Please check the spelling and try again.');
        return;
      }
      
      if (!sameSchool) {
        Alert.alert('Invalid Request', 'You can only send friend requests to users at your school.');
        return;
      }

      // 2. Call cloud function only if username exists
      const sendFriendRequestFunction = functions().httpsCallable('sendFriendRequest');
      await sendFriendRequestFunction({ toUsername: trimmedUsername });
      Alert.alert('Success', 'Friend request sent!');
      setFriendUsername('');
    } catch (error: any) {
      console.log('Raw error object:', error);
      console.log('Error type:', typeof error);
      console.log('Error keys:', Object.keys(error));
      
      // Handle specific error types
      let errorMessage = 'Failed to send friend request';
      if (error?.details?.message) {
        const serverMessage = error.details.message;
        if (serverMessage.includes("already friends")) {
          errorMessage = "You are already friends with this user";
        } else if (serverMessage.includes("already sent")) {
          errorMessage = "Friend request already sent to this user";
        } else if (serverMessage.includes("already sent you")) {
          errorMessage = "This user has already sent you a friend request";
        } else if (serverMessage.includes("Rate limit exceeded")) {
          errorMessage = "Too many friend requests. Please wait before trying again.";
        } else if (serverMessage.includes("users at your school")) {
          errorMessage = "You can only send friend requests to users at your school";
        } else {
          errorMessage = serverMessage;
        }
      } else if (error?.message) {
        errorMessage = error.message;
      }
      
      Alert.alert('Send Friend Request Failed', errorMessage);
    } finally {
      setSendingRequest(false);
    }
  };

  const handleAcceptFriendRequest = async (fromUserId: string) => {
    if (!user) return;
    
    setAcceptingFriendRequest(fromUserId);
    try {
      const acceptFriendRequestFunction = functions().httpsCallable('acceptFriendRequest');
      await acceptFriendRequestFunction({ fromUserId });
      
      // No manual refresh needed - Firebase hooks handle real-time updates automatically
      
      Alert.alert('Success', 'Friend request accepted!');
    } catch (error: any) {
      Alert.alert('Accept Friend Request Failed', error.message || 'Failed to accept friend request');
    } finally {
      setAcceptingFriendRequest(null);
    }
  };

  const handleRejectFriendRequest = async (fromUserId: string) => {
    if (!user) return;
    
    setRejectingFriendRequest(fromUserId);
    try {
      const rejectFriendRequestFunction = functions().httpsCallable('rejectFriendRequest');
      await rejectFriendRequestFunction({ fromUserId });
      
      // No manual refresh needed - Firebase hooks handle real-time updates automatically
      
      Alert.alert('Success', 'Friend request rejected');
    } catch (error: any) {
      Alert.alert('Reject Friend Request Failed', error.message || 'Failed to reject friend request');
    } finally {
      setRejectingFriendRequest(null);
    }
  };

  // Group knock request functions
  const handleAcceptGroupKnockRequest = async (request: GroupKnockRequest) => {
    if (!user) return;

    setAcceptingGroupKnock(request.invitationId);
    try {
      const acceptKnockInvitationFunction = functions().httpsCallable('acceptKnockInvitation');
      await acceptKnockInvitationFunction({ invitationId: request.invitationId });
      
      // No manual refresh needed - Firebase hooks handle real-time updates automatically
      
      Alert.alert('Success', 'Group knock invitation accepted!');
    } catch (error: any) {
      console.error('Error accepting knock invitation:', error);
      Alert.alert('Error', error.message || 'Failed to accept invitation');
    } finally {
      setAcceptingGroupKnock(null);
    }
  };

  const handleRejectGroupKnockRequest = async (request: GroupKnockRequest) => {
    if (!user) return;

    setRejectingGroupKnock(request.invitationId);
    try {
      const rejectGroupKnockRequestFunction = functions().httpsCallable('rejectGroupKnockRequest');
      await rejectGroupKnockRequestFunction({ request });
      
      // No manual refresh needed - Firebase hooks handle real-time updates automatically
      
      Alert.alert('Success', 'Group knock request rejected');
    } catch (error: any) {
      Alert.alert('Error', error.message);
    } finally {
      setRejectingGroupKnock(null);
    }
  };

  const handleAcceptCoHostInvitation = async (invitation: CoHostInvitation) => {
    if (!user) return;
    setAcceptingCoHostInvite(invitation.eventId);
    try {
      console.log('Accepting co-host invitation:', invitation);
      const acceptCoHostInvitationFunction = functions().httpsCallable('acceptCoHostInvite');
      await acceptCoHostInvitationFunction({ 
        eventId: invitation.eventId, 
        fromUserId: invitation.fromUserId 
      });
      console.log('Co-host invitation accepted successfully');
      Alert.alert('Success', 'You are now a co-host for this event!');
      // No manual refresh needed - Firebase hooks handle real-time updates automatically
    } catch (error) {
      console.error('Error accepting co-host invitation:', error);
      Alert.alert('Error', 'Failed to accept co-host invitation.');
    } finally {
      setAcceptingCoHostInvite(null);
    }
  };

  const handleRejectCoHostInvitation = async (invitation: CoHostInvitation) => {
    if (!user) return;
    setRejectingCoHostInvite(invitation.eventId);
    try {
      const rejectCoHostInvitationFunction = functions().httpsCallable('rejectCoHostInvite');
      await rejectCoHostInvitationFunction({ 
        eventId: invitation.eventId, 
        fromUserId: invitation.fromUserId 
      });
      // No manual refresh needed - Firebase hooks handle real-time updates automatically
    } catch (error) {
      console.error('Error rejecting co-host invitation:', error);
      Alert.alert('Error', 'Failed to reject co-host invitation.');
    } finally {
      setRejectingCoHostInvite(null);
    }
  };



  // No manual loading needed - Firebase hooks handle real-time updates automatically



  // No manual refresh needed - Firebase hooks handle real-time updates automatically

  // No manual refresh needed - Firebase hooks handle real-time updates automatically



  // Show loading state while Firebase hooks are initializing
  if (!profile || !privateData) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Loading profile...</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      {/* Header Section */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Profile</Text>
        <View style={styles.headerButtons}>
          <TouchableOpacity 
            style={styles.settingsButton} 
            onPress={() => router.push('/(profile)/settings')}
          >
            <FontAwesome5 name="cog" size={16} color="rgba(255, 255, 255, 0.7)" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
            <FontAwesome5 name="sign-out-alt" size={16} color="#ff3b30" />
          </TouchableOpacity>
        </View>
      </View>



      {/* Profile Photo Section */}
      <View style={styles.profilePhotoSection}>
        <View style={styles.profilePhotoContainer}>
          {profilePicLoading ? (
            <View style={styles.profilePhotoPlaceholder}>
              <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.8)" />
            </View>
          ) : profilePicURL ? (
            <View style={styles.profilePhotoWithDelete}>
              <Image 
                source={{ uri: profilePicURL }} 
                style={styles.profilePhoto}
                cachePolicy="memory-disk"
                placeholder={require('../../assets/images/default-pfp.webp')}
                onLoad={() => console.log('🖼️ Profile picture loaded successfully')}
                onError={(error) => console.log('❌ Profile picture load error:', error)}
              />
              <TouchableOpacity 
                style={styles.deleteProfilePicButton}
                onPress={handleDeleteProfilePicture}
              >
                <FontAwesome5 name="times" size={12} color="white" />
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.profilePhotoPlaceholder}>
              <FontAwesome5 name="user" size={40} color="rgba(255, 255, 255, 0.6)" />
            </View>
          )}
        </View>
        
        <TouchableOpacity 
          style={styles.changeProfilePicButton} 
          onPress={handlePickProfilePhoto}
          disabled={uploading}
        >
          {uploading ? (
            <ActivityIndicator size="small" color="rgb(247, 247, 247)" />
          ) : (
            <FontAwesome5 name="camera" size={14} color="rgb(247, 247, 247)" />
          )}
          <Text style={styles.changeProfilePicText}>
            {uploading ? 'Uploading...' : (profilePicPath ? 'Change Profile Picture' : 'Add Profile Picture')}
          </Text>
        </TouchableOpacity>
        
        {!profilePicPath && (
          <View style={styles.addProfilePicIndicator}>
            <FontAwesome5 name="exclamation-triangle" size={12} color="#ffc107" />
            <Text style={styles.addProfilePicText}>Add Profile Picture</Text>
          </View>
        )}
      </View>

      {/* Action Buttons Section */}
      <View style={styles.actionButtonsContainer}>
        <TouchableOpacity 
          style={styles.editProfileButton} 
          onPress={() => {
            router.push('/(profile)/edit');
          }}
        >
          <FontAwesome5 name="edit" size={16} color="rgba(255, 255, 255, 0.9)" />
          <Text style={styles.editProfileButtonText}>Edit Profile</Text>
        </TouchableOpacity>
        
        <TouchableOpacity 
          style={styles.myKnockButton} 
          onPress={() => {
            console.log('👤 Profile Screen - My Knock Press:', {
              userId: user?.uid,
              username: profile?.username
            });
            router.push({
              pathname: '/(profile)/view',
              params: { 
                userId: user?.uid || '',
                username: profile?.username || ''
              }
            });
          }}
        >
          <FontAwesome5 name="eye" size={16} color="white" />
          <Text style={styles.myKnockButtonText}>My Knock</Text>
        </TouchableOpacity>
      </View>

      {/* Photos Section */}
      <View style={styles.section}>
        <View style={styles.photosSectionHeader}>
          <Text style={styles.sectionTitle}>Your Photos ({photoURLs.length}/3)</Text>
          {photoURLs.length < 3 && (
            <View style={styles.actionRequiredBadge}>
              <FontAwesome5 name="exclamation-triangle" size={12} color="#ffc107" />
              <Text style={styles.actionRequiredText}>Missing Photos</Text>
            </View>
          )}
        </View>
        
        {/* Add Photo Button */}
        <TouchableOpacity 
          style={[styles.addPhotoButton, photoURLs.length === 3 && styles.addPhotoButtonDisabled]} 
          onPress={handleSelectBatchPhotos}
          disabled={photoURLs.length === 3 || photoSelectionLoading}
        >
          {photoSelectionLoading ? (
            <ActivityIndicator size="small" color="rgb(247, 247, 247)" />
          ) : (
            <FontAwesome5 
              name={photoURLs.length === 3 ? "check" : "plus"} 
              size={16} 
              color={photoURLs.length === 3 ? "rgba(255, 255, 255, 0.5)" : "rgb(247, 247, 247)"} 
            />
          )}
          <Text style={[styles.addPhotoText, photoURLs.length === 3 && styles.addPhotoTextDisabled]}>
            {photoSelectionLoading ? 'Uploading...' : (photoURLs.length === 3 ? 'Complete' : 'Select 3 Photos')}
          </Text>
        </TouchableOpacity>
        
        {/* Photos Display */}
        {photosLoading ? (
          <View style={styles.photosLoadingContainer}>
            <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.8)" />
            <Text style={styles.photosLoadingText}>Loading photos...</Text>
          </View>
        ) : photoURLs.length > 0 && (
          <View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photosContainer}>
              {photoURLs.map((url, idx) => (
                <View key={idx} style={styles.photoItem}>
                  <Image 
                    source={{ uri: url }} 
                    style={styles.photoThumbnail}
                    cachePolicy="memory-disk"
                    onLoad={() => console.log(`🖼️ Photo ${idx + 1} loaded successfully`)}
                    onError={(error) => console.log(`❌ Photo ${idx + 1} load error:`, error)}
                  />
                </View>
              ))}
            </ScrollView>
            
            {/* Reselect Photos Button */}
            <TouchableOpacity 
              style={styles.reselectPhotosButton} 
              onPress={handleSelectBatchPhotos}
            >
              <FontAwesome5 name="sync" size={14} color="rgba(147, 112, 219, 0.9)" />
              <Text style={styles.reselectPhotosText}>Reselect Photos</Text>
            </TouchableOpacity>
            
            {/* Batch Delete Button */}
            <TouchableOpacity 
              style={styles.removeAllPhotosButton} 
              onPress={handleRemoveAllPhotos}
              disabled={deleting}
            >
              {deleting ? (
                <ActivityIndicator size="small" color="rgba(255, 107, 107, 0.9)" />
              ) : (
                <FontAwesome5 name="trash" size={14} color="rgba(255, 107, 107, 0.9)" />
              )}
              <Text style={styles.removeAllPhotosText}>
                {deleting ? 'Deleting...' : 'Remove All Photos'}
              </Text>
            </TouchableOpacity>
          </View>
        )}
        
        {/* Empty State */}
        {photoURLs.length === 0 && (
          <View style={styles.emptyPhotosState}>
            <FontAwesome5 name="images" size={32} color="#ccc" />
            <Text style={styles.emptyPhotosText}>No photos added yet</Text>
          </View>
        )}
      </View>

      {/* Photo Selection Modal */}
      {showPhotoSelector && (
        <Modal
          visible={showPhotoSelector}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setShowPhotoSelector(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.photoSelectorContainer}>
              <View style={styles.photoSelectorHeader}>
                <Text style={styles.photoSelectorTitle}>Review Selected Photos</Text>
              </View>
              
              <View style={styles.selectedPhotosPreview}>
                {selectedPhotos.map((uri, index) => (
                  <View key={index} style={styles.selectedPhotoItem}>
                    <Image 
                      source={{ uri }} 
                      style={styles.selectedPhotoPreview}
                      cachePolicy="memory-disk"
                    />
                  </View>
                ))}
              </View>
              
              <View style={styles.photoSelectorActions}>
                <TouchableOpacity 
                  style={styles.cancelButton}
                  onPress={() => {
                    setSelectedPhotos([]);
                    setShowPhotoSelector(false);
                  }}
                >
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={[styles.uploadButton, photoSelectionLoading && styles.uploadButtonDisabled]}
                  onPress={handleUploadBatchPhotos}
                  disabled={photoSelectionLoading}
                >
                  {photoSelectionLoading ? (
                    <Text style={styles.uploadButtonText}>Uploading...</Text>
                  ) : (
                    <Text style={styles.uploadButtonText}>Upload</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* User Info Section */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Account Info</Text>
          {/* No manual refresh needed - Firebase hooks handle real-time updates automatically */}
        </View>
        
        <View style={styles.infoRow}>
          <FontAwesome5 name="at" size={16} color="#666" />
          <Text style={styles.infoLabel}>Username</Text>
          <Text style={styles.infoValue}>{profile?.username ? `@${profile.username}` : 'Not set'}</Text>
        </View>
        
        <View style={styles.infoRow}>
          <FontAwesome5 name="envelope" size={16} color="#666" />
          <Text style={styles.infoLabel}>Email</Text>
          <Text style={styles.infoValue}>{user?.email || 'Not available'}</Text>
        </View>
        
        <View style={styles.infoRow}>
          <FontAwesome5 name="phone" size={16} color="#666" />
          <Text style={styles.infoLabel}>Phone</Text>
          <Text style={styles.infoValue}>{user?.phoneNumber || 'Not available'}</Text>
        </View>
        <View style={styles.infoRow}>
          <FontAwesome5 name="home" size={16} color="#666" />
          <Text style={styles.infoLabel}>Home Town</Text>
          <Text style={styles.infoValue}>{profile?.homeTown || 'Not set'}</Text>
        </View> 
        <View style={styles.infoRow}>
          <FontAwesome5 name="user" size={16} color="#666" />
          <Text style={styles.infoLabel}>Bio</Text>
          <Text style={styles.infoValue}>{profile?.bio || 'Not set'}</Text>
        </View>
        
        <View style={styles.infoRow}>
          <FontAwesome5 name="instagram" size={16} color="#666" />
          <Text style={styles.infoLabel}>Instagram</Text>
          <Text style={styles.infoValue}>{profile?.instagram ? `@${profile.instagram}` : 'Not set'}</Text>
        </View>
      </View>











      {/* Profile Photo Selector Modal */}
      {/* Removed as per edit hint */}

      {/* Friends Section */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Friends</Text>
          <TouchableOpacity 
            style={styles.friendsButton}
            onPress={() => router.push('/(social)/friends')}
          >
            <FontAwesome5 name="users" size={16} color="rgb(247, 247, 247)" />
            <Text style={styles.friendsButtonText}>View Friends</Text>
          </TouchableOpacity>
        </View>
        
        {/* Add Friend Section */}
        <View style={styles.addFriendContainer}>
          <TextInput
            style={styles.friendUsernameInput}
            placeholder="Username" 
            placeholderTextColor="grey"
            value={friendUsername}
            onChangeText={setFriendUsername}
            autoCapitalize="none"
          />
          <TouchableOpacity 
            style={[styles.addFriendButton, sendingRequest && styles.addFriendButtonDisabled]}
            onPress={handleSendFriendRequest}
            disabled={sendingRequest}
          >
            <Text style={styles.addFriendButtonText}>
              {sendingRequest ? 'Sending...' : 'Add Friend'}
            </Text>
          </TouchableOpacity>
        </View>



        
      </View>

      {/* All Requests Section */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            Requests & Invitations (
            {friendRequests.length + groupKnockRequests.length + coHostInvitations.length}
            )
          </Text>
          {/* No manual refresh needed - Firebase hooks handle real-time updates automatically */}
        </View>
        
        {/* Friend Requests Section */}
        <View style={styles.requestsSubsection}>
          <View style={styles.subsectionHeader}>
            <Text style={styles.subsectionTitle}>Friend Requests ({friendRequests.length})</Text>
          </View>
          {friendRequests.length > 0 ? (
            <>
              {friendRequests.map((request) => (
                <View key={request.userId} style={styles.friendRequestItem}>
                  <View style={styles.friendRequestInfo}>
                    <View style={styles.friendRequestUserInfo}>
                      <Text style={styles.friendRequestUsername}>@{request.username}</Text>
                    </View>
                  </View>
                  <View style={styles.friendRequestActions}>
                    <TouchableOpacity 
                      style={[
                        styles.acceptButton,
                        acceptingFriendRequest === request.userId && styles.acceptButtonDisabled
                      ]}
                      onPress={() => handleAcceptFriendRequest(request.userId)}
                      disabled={acceptingFriendRequest === request.userId}
                    >
                      {acceptingFriendRequest === request.userId ? (
                        <ActivityIndicator size="small" color="white" />
                      ) : (
                        <Text style={styles.acceptButtonText}>Accept</Text>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity 
                      style={[
                        styles.rejectButton,
                        rejectingFriendRequest === request.userId && styles.rejectButtonDisabled
                      ]}
                      onPress={() => handleRejectFriendRequest(request.userId)}
                      disabled={rejectingFriendRequest === request.userId}
                    >
                      {rejectingFriendRequest === request.userId ? (
                        <ActivityIndicator size="small" color="white" />
                      ) : (
                        <Text style={styles.rejectButtonText}>Reject</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </>
          ) : (
            <Text style={styles.noRequestsText}>No friend requests</Text>
          )}
        </View>

        {/* Group Knock Requests Section */}
        <View style={styles.requestsSubsection}>
          <View style={styles.subsectionHeader}>
            <Text style={styles.subsectionTitle}>Group Knock Requests ({groupKnockRequests.length})</Text>
          </View>
          {groupKnockRequests.length > 0 ? (
            <>
              {groupKnockRequests.map((request, index) => (
                <View key={`${request.fromUserId}-${request.eventId}-${index}`} style={styles.friendRequestItem}>
                  <View style={styles.friendRequestInfo}>
                    <Text style={styles.friendRequestUsername}>@{request.fromUsername}</Text>
                    <Text style={styles.friendRequestDisplayName}>{request.eventTitle}</Text>
                  </View>
                  <View style={styles.friendRequestActions}>
                    <TouchableOpacity 
                      style={[
                        styles.acceptButton,
                        acceptingGroupKnock === request.invitationId && styles.acceptButtonDisabled
                      ]}
                      onPress={() => handleAcceptGroupKnockRequest(request)}
                      disabled={acceptingGroupKnock === request.invitationId}
                    >
                      {acceptingGroupKnock === request.invitationId ? (
                        <ActivityIndicator size="small" color="white" />
                      ) : (
                        <Text style={styles.acceptButtonText}>Accept</Text>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity 
                      style={[
                        styles.rejectButton,
                        rejectingGroupKnock === request.invitationId && styles.rejectButtonDisabled
                      ]}
                      onPress={() => handleRejectGroupKnockRequest(request)}
                      disabled={rejectingGroupKnock === request.invitationId}
                    >
                      {rejectingGroupKnock === request.invitationId ? (
                        <ActivityIndicator size="small" color="white" />
                      ) : (
                        <Text style={styles.rejectButtonText}>Reject</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </>
          ) : (
            <Text style={styles.noRequestsText}>No group knock requests</Text>
          )}
        </View>

        {/* Co-Host Invitations Section */}
        <View style={styles.requestsSubsection}>
          <View style={styles.subsectionHeader}>
            <Text style={styles.subsectionTitle}>Co-Host Invitations ({coHostInvitations.length})</Text>
          </View>
          {coHostInvitations.length > 0 ? (
            <>
              {coHostInvitations.map((invitation, index) => (
                <View key={index} style={styles.friendRequestItem}>
                  <View style={styles.friendRequestInfo}>
                    <Text style={styles.friendRequestUsername}>@{invitation.fromUsername}</Text>
                    <Text style={styles.friendRequestDisplayName}>"{invitation.eventTitle}"</Text>
                  </View>
                  <View style={styles.friendRequestActions}>
                    <TouchableOpacity
                      style={[
                        styles.acceptButton,
                        acceptingCoHostInvite === invitation.eventId && styles.acceptButtonDisabled
                      ]}
                      onPress={() => handleAcceptCoHostInvitation(invitation)}
                      disabled={acceptingCoHostInvite === invitation.eventId}
                    >
                      {acceptingCoHostInvite === invitation.eventId ? (
                        <ActivityIndicator size="small" color="white" />
                      ) : (
                        <Text style={styles.acceptButtonText}>Accept</Text>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.rejectButton,
                        rejectingCoHostInvite === invitation.eventId && styles.rejectButtonDisabled
                      ]}
                      onPress={() => handleRejectCoHostInvitation(invitation)}
                      disabled={rejectingCoHostInvite === invitation.eventId}
                    >
                      {rejectingCoHostInvite === invitation.eventId ? (
                        <ActivityIndicator size="small" color="white" />
                      ) : (
                        <Text style={styles.rejectButtonText}>Reject</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </>
          ) : (
            <Text style={styles.noRequestsText}>No co-host invitations</Text>
          )}
        </View>
      </View>

      {/* Actions Section */}
      <View style={styles.section}>
        <TouchableOpacity style={styles.actionButton} onPress={() => router.push('/(events)/my-events')}>
          <FontAwesome5 name="calendar-alt" size={16} color="white" />
          <Text style={styles.actionButtonText}>Manage My Events</Text>
        </TouchableOpacity>
      </View>


    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
  },
  loadingText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.7)',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 20,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(147, 112, 219, 0.3)',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
  },
  logoutButton: {
    padding: 8,
  },
  profilePhotoSection: {
    alignItems: 'center',
    paddingVertical: 30,
    backgroundColor: 'rgba(30, 20, 45, 0.95)',
    marginBottom: 20,
  },
  profilePhotoContainer: {
    position: 'relative',
    marginBottom: 20,
  },
  profilePhoto: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 4,
    borderColor: 'rgba(147, 112, 219, 0.8)',
  },
  profilePhotoWithDelete: {
    position: 'relative',
  },
  deleteProfilePicButton: {
    position: 'absolute',
    top: -5,
    right: -5,
    backgroundColor: 'rgba(255, 107, 107, 0.9)',
    borderRadius: 12,
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'rgba(175, 56, 56, 0.9)',
    shadowColor: 'rgba(0, 0, 0, 0.3)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
  },
  profilePhotoPlaceholder: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(252, 252, 252, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: 'rgba(147, 112, 219, 0.8)',
  },
  profilePhotoBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: 'rgba(255, 107, 107, 0.9)',
    borderRadius: 15,
    width: 30,
    height: 30,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'rgba(175, 56, 56, 0.9)',
  },
  changeProfilePicButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(30, 20, 45, 0.9)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 20,
    gap: 8,
    borderWidth: 2,
    borderColor: 'rgba(147, 112, 219, 0.7)',
    shadowColor: 'rgba(147, 112, 219, 0.4)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  changeProfilePicText: {
    fontSize: 14,
    color: 'rgb(255, 255, 255)',
    fontWeight: '500',
  },
  statusSection: {
    paddingHorizontal: 20,
    marginBottom: 20,
    paddingTop: 20,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff3cd',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  statusBadgeComplete: {
    backgroundColor: '#d4edda',
  },
  statusText: {
    fontSize: 14,
    color: '#856404',
    fontWeight: '500',
  },
  statusTextComplete: {
    color: '#155724',
  },
  editProfileButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(30, 20, 45, 0.9)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    gap: 8,
    borderWidth: 2,
    borderColor: 'rgba(147, 112, 219, 0.7)',
    shadowColor: 'rgba(147, 112, 219, 0.4)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  editProfileButtonText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.9)',
    fontWeight: '600',
  },
  actionButtonsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 20,
    gap: 12,
  },
  myKnockButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(30, 20, 45, 0.9)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    gap: 8,
    borderWidth: 2,
    borderColor: 'rgba(147, 112, 219, 0.7)',
    shadowColor: 'rgba(147, 112, 219, 0.4)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  myKnockButtonText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.9)',
    fontWeight: '600',
  },
  photosSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  actionRequiredBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 193, 7, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 193, 7, 0.3)',
    gap: 4,
  },
  actionRequiredText: {
    fontSize: 12,
    color: '#ffc107',
    fontWeight: '600',
  },
  addProfilePicIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 193, 7, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 193, 7, 0.3)',
    marginTop: 8,
    gap: 6,
  },
  addProfilePicText: {
    fontSize: 12,
    color: '#ffc107',
    fontWeight: '600',
  },
  section: {
    backgroundColor: 'rgba(30, 20, 45, 0.95)',
    marginHorizontal: 20,
    marginBottom: 20,
    borderRadius: 12,
    padding: 20,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 4,
    elevation: 3,
    shadowColor: 'rgba(147, 112, 219, 0.4)',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 'white',
    marginBottom: 16,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f3f4',
  },
  infoLabel: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.6)',
    marginLeft: 12,
    flex: 1,
  },
  infoValue: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.6)',
    fontWeight: '500',
  },
  homeTownInputContainer: {
    flexDirection: 'row',
    gap: 12,
  },
  pickerContainer: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  pickerOption: {
    borderWidth: 2,
    borderColor: 'rgba(147, 112, 219, 0.6)',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: 'rgba(30, 20, 45, 0.9)',
  },
  pickerOptionSelected: {
    borderColor: 'rgba(255, 107, 107, 0.8)',
    backgroundColor: 'rgba(255, 107, 107, 0.9)',
  },
  pickerOptionText: {
    fontSize: 16,
    color: 'rgba(69, 15, 15, 0.7)',
    fontWeight: '500',
  },
  pickerOptionTextSelected: {
    color: 'rgba(255, 255, 255, 0.95)',
    fontWeight: '600',
  },
  instagramInput: {
    flex: 1,
    borderWidth: 2,
    borderColor: 'rgba(147, 112, 219, 0.6)',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    backgroundColor: 'rgba(12, 12, 12, 0.9)',
    color: 'rgba(102, 59, 59, 0.9)',
  },
  submitButton: {
    backgroundColor: 'rgba(1, 1, 1, 0.9)',
    borderWidth: 2,
    borderColor: 'rgba(255, 107, 107, 0.7)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    justifyContent: 'center',
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  submitButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  addPhotoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    borderWidth: 2,
    borderColor: 'rgba(255, 107, 107, 0.7)',
    borderStyle: 'dashed',
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 20,
    gap: 8,
    marginBottom: 16,
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  addPhotoText: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
  },
  photosContainer: {
    marginBottom: 16,
  },
  photoItem: {
    position: 'relative',
    marginRight: 12,
  },
  photoThumbnail: {
    width: 80,
    height: 80,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: 'rgba(147, 112, 219, 0.4)',
  },
  removePhotoButton: {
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
  emptyPhotosState: {
    alignItems: 'center',
    paddingVertical: 20,
    backgroundColor: 'rgba(25, 25, 35, 0.8)',
    borderRadius: 12,
  },
  emptyPhotosText: {
    marginTop: 8,
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.6)',
  },
  photosLoadingContainer: {
    alignItems: 'center',
    paddingVertical: 20,
    backgroundColor: 'rgba(25, 25, 35, 0.8)',
    borderRadius: 12,
  },
  photosLoadingText: {
    marginTop: 8,
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
  },
  photoSelectorContainer: {
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    margin: 20,
    borderRadius: 12,
    padding: 20,
    shadowColor: 'rgba(147, 112, 219, 0.3)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 8,
    elevation: 5,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.2)',
  },
  photoSelectorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  photoSelectorTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
  },
  photoSelectorItem: {
    position: 'relative',
    marginRight: 12,
  },
  photoSelectorImage: {
    width: 100,
    height: 100,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#ddd',
  },
  photoSelectorSelected: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: '#007AFF',
    borderRadius: 12,
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 107, 107, 0.7)',
    paddingVertical: 16,
    borderRadius: 12,
    gap: 12,
  },
  actionButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  // Friend system styles
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  friendsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(83, 54, 99, 0.7)',
  },
  friendsButtonText: {
    fontSize: 14,
    color: 'rgb(247, 247, 247)',
    fontWeight: '500',
  },
  addFriendContainer: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  friendUsernameInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: 'white',
  },
  addFriendButton: {
    backgroundColor: 'rgba(255, 107, 107, 0.7)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    justifyContent: 'center',
  },
  addFriendButtonDisabled: {
    backgroundColor: '#ccc',
  },
  addFriendButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  friendRequestsContainer: {
    marginBottom: 16,
  },
  friendRequestsTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
  },
  friendRequestItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(147, 112, 219, 0.2)',
  },
  friendRequestInfo: {
    flex: 1,
  },
  friendRequestUsername: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.95)',
  },
  friendRequestDisplayName: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.6)',
    marginTop: 2,
  },
  friendRequestActions: {
    flexDirection: 'row',
    gap: 8,
  },
  acceptButton: {
    backgroundColor: 'rgba(255, 107, 107, 0.8)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.9)',
  },
  acceptButtonDisabled: {
    backgroundColor: 'rgba(255, 107, 107, 0.4)',
    borderColor: 'rgba(255, 107, 107, 0.5)',
  },
  acceptButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },
  rejectButton: {
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.6)',
  },
  rejectButtonDisabled: {
    backgroundColor: 'rgba(25, 25, 35, 0.5)',
    borderColor: 'rgba(147, 112, 219, 0.3)',
  },
  rejectButtonText: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 14,
    fontWeight: '600',
  },
  friendsCountContainer: {
    marginTop: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 8,
  },
  friendsCountTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
  },
  viewFriendsButton: {
    backgroundColor: 'rgba(255, 107, 107, 0.8)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.9)',
  },
  viewFriendsButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },
  viewMoreButton: {
    alignItems: 'center',
    paddingVertical: 8,
    marginTop: 8,
  },
  viewMoreButtonText: {
    fontSize: 14,
    color: '#007AFF',
    fontWeight: '500',
  },
  badge: {
    backgroundColor: '#ff3b30',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  badgeText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  requestItem: {
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#e9ecef',
  },
  requestText: {
    fontSize: 14,
    color: '#333',
    marginBottom: 8,
  },
  requestButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  requestButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  requestButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },
  viewMoreText: {
    fontSize: 14,
    color: '#007AFF',
    fontWeight: '500',
  },
  // Photo selector modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  selectedPhotosPreview: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 20,
  },
  selectedPhotoItem: {
    alignItems: 'center',
    flex: 1,
    marginHorizontal: 5,
  },
  selectedPhotoPreview: {
    width: 80,
    height: 80,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: 'rgba(255, 107, 107, 0.8)',
    marginBottom: 8,
  },
  photoNumber: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.7)',
    textAlign: 'center',
  },
  photoSelectorActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.6)',
  },
  cancelButtonText: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 16,
    fontWeight: '600',
  },
  uploadButton: {
    flex: 1,
    backgroundColor: 'rgba(255, 107, 107, 0.8)',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.9)',
  },
  uploadButtonDisabled: {
    opacity: 0.5,
  },
  uploadButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  reselectPhotosButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    marginTop: 12,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.6)',
    gap: 8,
  },
  reselectPhotosText: {
    color: 'rgba(147, 112, 219, 0.9)',
    fontSize: 14,
    fontWeight: '600',
  },
  removeAllPhotosButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    marginTop: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.6)',
    gap: 8,
  },
  removeAllPhotosText: {
    color: 'rgba(255, 107, 107, 0.9)',
    fontSize: 14,
    fontWeight: '600',
  },
  addPhotoButtonDisabled: {
    opacity: 0.5,
    backgroundColor: 'rgba(25, 25, 35, 0.5)',
  },
  addPhotoTextDisabled: {
    color: 'rgba(255, 255, 255, 0.5)',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  refreshButton: {
    padding: 8,
    borderRadius: 6,
    backgroundColor: '#f8f9fa',
    borderWidth: 1,
    borderColor: '#e9ecef',
  },
  requestsSubsection: {
    marginBottom: 20,
  },
  subsectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    paddingHorizontal: 20,
  },
  subsectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
  },
  noRequestsContainer: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
  },
  noRequestsText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.7)',
    textAlign: 'center',
    marginBottom: 8,
  },
  noRequestsSubtext: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.5)',
    textAlign: 'center',
  },
  friendRequestUserInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  settingsButton: {
    padding: 8,
  },

}); 