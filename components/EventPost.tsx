
import { FontAwesome5 } from '@expo/vector-icons';
import React, { useState, useEffect, useCallback } from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ActivityIndicator,
  ScrollView,
  Alert,
  Modal,
  TextInput,
  useWindowDimensions
} from "react-native";
import { Image } from 'expo-image';
import { PublicEventInfo, AttendingEventInfo } from "../types/type";
import AtTheDoorBadge from './exclusivityBadges/AtTheDoorBadge';
import OnTheListBadge from './exclusivityBadges/OnTheListBadge';
import OpenInviteBadge from './exclusivityBadges/OpenInviteBadge';
import EventTypeBadge from './EventTypeBadge';
import KnockButton from './KnockButton';
import { Timestamp } from '@react-native-firebase/firestore';
import { likeEvent, unlikeEvent } from '../services/likeService';
import { getAuth } from '@react-native-firebase/auth';
import storage from '@react-native-firebase/storage';
import { router } from 'expo-router';
import { getUserFriends } from '../services/friendService';
import { UserProfile } from '../types/type';
import { eventTypeBadgeProps } from '../constants/EventTypes';
import { getCurrentUserData, getUserPrivateData } from '../services/profileService';
import { useProfilePicURL } from '../services/useProfilePicURL';
import functions from '@react-native-firebase/functions';

// Simple cache for photo URLs to avoid re-fetching
const photoURLCache = new Map<string, string>();

const exclusivityComponents = {
    'Open Invite': OpenInviteBadge,
    'At the Door': AtTheDoorBadge,
    'On the List': OnTheListBadge,
};



interface Props {
  post: PublicEventInfo & { docId: string; calendarDate?: string };
  hideKnockButton?: boolean;
}

const EventPost: React.FC<Props> = ({ post, hideKnockButton = false }) => {
  console.log('🎯 EventPost component rendered with post data:', {
    postId: post.docId,
    hasPhoto: !!post.photo,
    photoPath: post.photo,
    title: post.title,
    type: post.type
  });

  const [showKnockModal, setShowKnockModal] = useState(false);
  const [userAcceptedStatus, setUserAcceptedStatus] = useState(false);
  const user = getAuth().currentUser;

  const {
    hostUsername,
    hostProfilePic,
    type,
    title,
    description,
    publicLocation,
    eventTime,
    exclusivity,
    totalLikes,
    createdBy,
    calendarDate,
  } = post;

  const ExclusivityComponent = exclusivityComponents[exclusivity];

  const [eventData, setEventData] = useState<PublicEventInfo & { calendarDate?: string }>(post);
  const [isLiking, setIsLiking] = useState(false);
  const [photoURL, setPhotoURL] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [userPrivateData, setUserPrivateData] = useState<any>(null);
  const [buttonState, setButtonState] = useState<'my-event' | 'prepare-knock' | 'knock-sent' | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportDescription, setReportDescription] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const { height: screenHeight } = useWindowDimensions();
  const hasPhoto = !!post.photo;
  const photoContainerHeight = Math.min(220, Math.max(120, screenHeight * 0.23));
  
  // Use the profile picture hook - use eventData.hostProfilePic if available, otherwise fall back to post.hostProfilePic
  const profilePicPath = eventData?.hostProfilePic || hostProfilePic;
  const { profilePicURL, loading: profilePicLoading } = useProfilePicURL(profilePicPath);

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

  // Convert file path to download URL if needed
  useEffect(() => {
    if (post.photo && typeof post.photo === 'string') {
      // Check if it's already a URL or a file path
      if (post.photo.startsWith('http')) {
        setPhotoURL(post.photo);
      } else {
        // Check cache first
        if (photoURLCache.has(post.photo)) {
          const cachedURL = photoURLCache.get(post.photo);
          if (cachedURL) {
            setPhotoURL(cachedURL);
            return;
          }
        }
        
        // It's a file path, convert to download URL
        setPhotoLoading(true);
        const photoPath = post.photo; // TypeScript knows this is string now
        const storageRef = storage().ref(photoPath);
        storageRef.getDownloadURL()
          .then(url => {
            setPhotoURL(url);
            // Cache the URL for future use
            photoURLCache.set(photoPath, url);
            console.log('🖼️ Photo URL generated successfully');
          })
          .catch(error => {
            console.error('❌ Error generating photo URL:', error);
            setPhotoURL(null);
          })
          .finally(() => {
            setPhotoLoading(false);
          });
      }
    } else {
      setPhotoURL(null);
    }
  }, [post.photo]);

  useEffect(() => {
    if (!post.docId) return;
    
    const loadUserPermissions = async () => {
      try {
        const user = getAuth().currentUser;
        if (!user) return;

        // Get user's private data to check accepted events
        const currentUserData = await getCurrentUserData(user.uid);
        const isAccepted = currentUserData.privateData?.eventsAccepted?.includes(post.docId) || false;
        setUserAcceptedStatus(isAccepted);
      } catch (error) {
        console.error('Error loading user permissions:', error);
      }
    };

    loadUserPermissions();
  }, [post.docId]);



  const currentUserId = getAuth().currentUser?.uid || '';

  // Function to determine button state based on user's relationship to event
  const determineButtonState = () => {
    if (!currentUserId || !eventData || !userPrivateData) return null;
    
    // Don't show button for Open Invite events
    if (eventData.exclusivity === 'Open Invite') {
      return null;
    }
    
    // Case 1: User is the event owner
    if (currentUserId === eventData.createdBy) {
      return 'my-event';
    }
    
    // Case 2: User has already knocked (check knockedEventIDs)
    if (userPrivateData.knockedEventIDs?.includes(post.docId)) {
      return 'knock-sent';
    }
    
    // Case 3: User hasn't knocked yet (only for exclusive events)
    if (eventData.exclusivity === 'At the Door' || eventData.exclusivity === 'On the List') {
      return 'prepare-knock';
    }
    
    return null;
  };

  // Load user private data to check knockedEventIDs
  useEffect(() => {
    const loadUserPrivateData = async () => {
      if (!currentUserId) return;
      
      try {
        const privateData = await getUserPrivateData(currentUserId);
        setUserPrivateData(privateData);
      } catch (error) {
        console.error('Error loading user private data:', error);
      }
    };

    loadUserPrivateData();
  }, [currentUserId]);

  // Update button state when userPrivateData or eventData changes
  useEffect(() => {
    const newButtonState = determineButtonState();
    setButtonState(newButtonState);
  }, [userPrivateData, eventData, currentUserId]);





  // Check if user has liked this event
  const isLiked = userPrivateData?.likedEvents?.includes(post.docId) || false;

  const handleLikePress = async (e: any) => {
    e.stopPropagation(); // Prevent triggering the post press
    
    if (!user || isLiking) return;
    
    setIsLiking(true);
    
    const currentLikes = eventData.totalLikes || 0;
    const currentLikedEvents = userPrivateData?.likedEvents || [];
    
    // Optimistic update - update immediately
    if (isLiked) {
      // Optimistically unlike
      setEventData((prev: any) => ({
        ...prev,
        totalLikes: Math.max(0, currentLikes - 1)
      }));
      
      setUserPrivateData((prev: any) => ({
        ...prev,
        likedEvents: prev?.likedEvents?.filter((id: string) => id !== post.docId) || []
      }));
    } else {
      // Optimistically like
      setEventData((prev: any) => ({
        ...prev,
        totalLikes: currentLikes + 1
      }));
      
      setUserPrivateData((prev: any) => ({
        ...prev,
        likedEvents: [...(prev?.likedEvents || []), post.docId]
      }));
    }
    
    try {
      if (isLiked) {
        // Unlike the event
        const result = await unlikeEvent(post.docId) as any;
        console.log('Event unliked successfully');
        
        // Update with actual server response
        setEventData((prev: any) => ({
          ...prev,
          totalLikes: result.newLikeCount
        }));
      } else {
        // Like the event
        const result = await likeEvent(post.docId) as any;
        console.log('Event liked successfully');
        
        // Update with actual server response
        setEventData((prev: any) => ({
          ...prev,
          totalLikes: result.newLikeCount
        }));
      }
    } catch (error: any) {
      console.error('Error toggling like:', error);
      const errorMessage = error.message || 'Failed to toggle like';
      Alert.alert('Error', errorMessage);
      
      // Revert optimistic update on error
      setEventData((prev: any) => ({
        ...prev,
        totalLikes: currentLikes
      }));
      
      setUserPrivateData((prev: any) => ({
        ...prev,
        likedEvents: currentLikedEvents
      }));
    } finally {
      setIsLiking(false);
    }
  };

  const handleProfilePress = () => {
    router.push({
      pathname: '/(profile)/view',
              params: { userId: createdBy, username: hostUsername }
    });
  };



  const handleKnockPress = (e: any) => {
    e.stopPropagation();
    // Knock logic is handled by KnockButton component
  };

  const handleShowKnockModal = async () => {
    if (!user) {
      Alert.alert('Error', 'You must be logged in to knock on events.');
      return;
    }
    router.push({
      pathname: '/(social)/send-knock',
      params: {
        eventId: post.docId,
        eventTitle: title,
        exclusivity: exclusivity,
      }
    });
  };

  const handleReportEvent = async () => {
    if (!user || !post.docId) return;
    
    if (reportDescription.trim().length === 0) {
      Alert.alert('Error', 'Please provide a reason for reporting this event.');
      return;
    }

    setSubmittingReport(true);
    try {
      const submitReportFunction = functions().httpsCallable('submitReport');
      const result = await submitReportFunction({
        reportedType: 'event',
        reportedId: post.docId,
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

  const formatTime = (timeObj: any) => {
    if (!timeObj) return '';
    
    let dateObj;
    if (timeObj instanceof Timestamp) {
      dateObj = timeObj.toDate();
    } else if (timeObj && typeof timeObj === 'object' && 'seconds' in timeObj) {
      dateObj = new Date(timeObj.seconds * 1000);
    } else if (timeObj instanceof Date) {
      dateObj = timeObj;
    } else {
      dateObj = new Date(timeObj);
    }
    
    return dateObj.toLocaleString([], { dateStyle: "short", timeStyle: "short" });
  };

  return (
    <View style={styles.container}>
      <View style={styles.profileRowWrapper}>
                    {false ? (
          <Text style={styles.anonymous}>Anonymous</Text>
        ) : (
          <View style={styles.profileRow}>
            <TouchableOpacity 
              style={styles.profileSection} 
              onPress={handleProfilePress}
              activeOpacity={0.7}
            >
              {profilePicLoading ? (
                <View style={styles.profilePicLoading}>
                  <ActivityIndicator size="small" color="rgba(255, 107, 107, 0.8)" />
                </View>
              ) : (
                <Image
                  source={
                    profilePicURL
                      ? { uri: profilePicURL }
                      : require('../assets/images/default-pfp.webp')
                  }
                  style={styles.profilePic}
                  onError={(e) => {
                    console.error('❌ Profile picture loading error:', e);
                  }}
                  onLoad={() => {
                    console.log('🖼️ Profile picture loaded successfully');
                  }}
                />
              )}
              <View style={styles.handleContainer}>
                <Text style={styles.handle}>
                  {eventData?.hostUsername || hostUsername}
                </Text>
                {eventData?.coHostCount > 0 && (
                  <TouchableOpacity 
                    onPress={() => {
                      router.push({
                        pathname: '/(social)/hostees',
                        params: { 
                          coHosts: JSON.stringify(eventData.coHosts || [])
                        }
                      });
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.cohostCount}>
                      +{eventData.coHostCount} cohost{eventData.coHostCount !== 1 ? 's' : ''}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </TouchableOpacity>
            <View style={styles.badgeContainer}>
              {eventTypeBadgeProps[type] && (
                <EventTypeBadge {...eventTypeBadgeProps[type]} />
              )}
              <ExclusivityComponent />
            </View>
          </View>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.eventInfo}>
          <Text style={styles.eventTitle}>{title}</Text>
          <View style={styles.titleUnderline} />
          <Text style={styles.eventDescription} numberOfLines={hasPhoto ? 3 : undefined}>
            {description}
          </Text>
          

        </View>
        
        {/* Event Photo */}
        {post.photo && (
          <View style={[styles.photoContainer, { height: photoContainerHeight }]}>
            {photoLoading ? (
              <ActivityIndicator size="large" color="#007AFF" />
            ) : photoURL ? (
              <Image 
                source={{ uri: photoURL }} 
                style={styles.eventPhoto}
                contentFit="contain"
                contentPosition="center"
                onLoad={() => console.log('🖼️ Photo loaded successfully')}
                onError={(error) => console.log('❌ Photo load error:', error)}
              />
            ) : (
              <Text style={styles.photoErrorText}>Failed to load photo</Text>
            )}
          </View>
        )}
        
        {/* Calendar Date - Always show if available */}
        {eventData.calendarDate && (
          <View style={styles.infoSection}>
            <View style={styles.infoRow}>
              <FontAwesome5 name="calendar" size={16} color="#666" />
              <Text style={styles.date}>
                {new Date(eventData.calendarDate).toLocaleDateString([], { 
                  month: 'short', 
                  day: 'numeric' 
                })}
              </Text>
            </View>
          </View>
        )}

        {/* Location - Show public location or lock icon for private location */}
        {exclusivity === 'Open Invite' ? (
          // Open Invite events always show location
                      eventData.publicLocation && (
            <View style={styles.infoSection}>
                          <View style={styles.infoRow}>
              <FontAwesome5 name="map-marker-alt" size={16} color="#666" />
              <Text style={styles.location}>
                {eventData.publicLocation}
              </Text>
            </View>
            </View>
          )
        ) : (
          // Exclusive events: show location if public, lock icon if private
          <View style={styles.infoSection}>
            <View style={styles.infoRow}>
              <FontAwesome5 name="map-marker-alt" size={16} color="#666" />
              {eventData.publicLocation ? (
                <Text style={styles.location}>
                  {eventData.publicLocation}
                </Text>
              ) : (
                <View style={styles.lockedInfoRow}>
                  <Text style={styles.lockedText}>Location</Text>
                  <FontAwesome5 name="lock" size={14} color="#999" />
                </View>
              )}
            </View>
            {!userAcceptedStatus && (exclusivity === 'At the Door' || exclusivity === 'On the List') && !eventData.publicLocation && (
              <TouchableOpacity 
                style={styles.infoButton}
                onPress={() => Alert.alert(
                  "Private Information",
                  "Only accepted knockers can view these fields"
                )}
              >
                <FontAwesome5 name="info-circle" size={16} color="#666" />
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Time - Show time if public, lock icon if private */}
        {exclusivity === 'Open Invite' ? (
          // Open Invite events always show time
          eventData.eventTime && (
            <View style={styles.infoSection}>
              <View style={styles.infoRow}>
                <FontAwesome5 name="clock" size={16} color="#666" />
                <Text style={styles.time}>
                  {formatTime(eventData.eventTime)}
                </Text>
              </View>
            </View>
          )
        ) : (
          // Exclusive events: show time if public, lock icon if private
          <View style={styles.infoSection}>
            <View style={styles.infoRow}>
              <FontAwesome5 name="clock" size={16} color="#666" />
              {eventData.eventTime ? (
                <Text style={styles.time}>
                  {formatTime(eventData.eventTime)}
                </Text>
              ) : (
                <View style={styles.lockedInfoRow}>
                  <Text style={styles.lockedText}>Time</Text>
                  <FontAwesome5 name="lock" size={14} color="#999" />
                </View>
              )}
            </View>
            {!userAcceptedStatus && (exclusivity === 'At the Door' || exclusivity === 'On the List') && !eventData.eventTime && (
              <TouchableOpacity 
                style={styles.infoButton}
                onPress={() => Alert.alert(
                  "Private Information",
                  "Only accepted knockers can view these fields"
                )}
              >
                <FontAwesome5 name="info-circle" size={16} color="#666" />
              </TouchableOpacity>
            )}
          </View>
        )}


        
                {/* Knock Button - Different states based on user's relationship to event */}
        {!hideKnockButton && buttonState && (
          <View style={styles.knockButtonContainer}>
            {buttonState === 'my-event' && (
              <View style={styles.myEventContainer}>
                <Text style={styles.myEventText}>
                  My Event
                </Text>
              </View>
            )}
            
            {buttonState === 'prepare-knock' && (
              <TouchableOpacity 
                style={styles.prepareKnockButton} 
                onPress={handleShowKnockModal}
              >
                <Text style={styles.prepareKnockButtonText}>
                  Prepare Knock
                </Text>
                <FontAwesome5 
                  name="arrow-right" 
                  size={14} 
                  color="rgba(255, 255, 255, 0.9)"
                  style={{ marginLeft: 8 }}
                />
              </TouchableOpacity>
            )}
            
            {buttonState === 'knock-sent' && (
              <View style={styles.knockSentContainer}>
                <Text style={styles.knockSentText}>
                  Knock Sent
                </Text>
              </View>
            )}
          </View>
        )}
        
        {/* Creation time - bottom left */}
        <View style={styles.creationTimeContainer}>
          <Text style={styles.creationTimeText}>
            Posted on {formatTime(eventData.createdAt)}
          </Text>
        </View>
        
        <View style={styles.interactions}>
          <TouchableOpacity 
            style={[
              styles.interactionButton, 
              isLiking && styles.disabledButton
            ]} 
            onPress={handleLikePress}
            disabled={isLiking}
          >
            <FontAwesome5 
              name="heart" 
              size={22} 
              color={isLiked ? "#ff4757" : "#666"}
            />
            <Text style={styles.interactionText}>
              {eventData.totalLikes}
            </Text>
          </TouchableOpacity>
          
          {/* Report Button */}
          <TouchableOpacity 
            style={styles.reportButton}
            onPress={() => setShowReportModal(true)}
          >
            <FontAwesome5 name="flag" size={16} color="rgba(255, 152, 0, 0.9)" />
            <Text style={styles.reportButtonText}>Report</Text>
          </TouchableOpacity>

        </View>
        <View style={styles.postDivider} />
      </View>

      {/* Report Modal */}
      <Modal
        visible={showReportModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowReportModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Report Event</Text>
            <Text style={styles.modalSubtitle}>Why are you reporting this event?</Text>
            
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
                onPress={handleReportEvent}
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
};

const styles = StyleSheet.create({
  profileRowWrapper: {
    width: '100%',
    paddingHorizontal: 18,
    marginTop: 18,
    marginBottom: 0,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  profilePic: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginRight: 10,
    backgroundColor: '#ccc',
  },
  profilePicLoading: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginRight: 10,
    backgroundColor: 'rgba(25, 25, 35, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  handle: {
    fontWeight: 'bold',
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.9)',
  },
  handleContainer: {
    flexDirection: 'column',
    alignItems: 'flex-start',
  },
  cohostCount: {
    fontSize: 12,
    color: 'rgba(147, 112, 219, 0.9)',
    fontWeight: '600',
    marginTop: 2,
    backgroundColor: 'rgba(147, 112, 219, 0.15)',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.3)',
    shadowColor: 'rgba(147, 112, 219, 0.3)',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3,
    shadowRadius: 2,
    elevation: 2,
  },
  anonymous: { fontStyle: "italic", color: "rgba(255, 255, 255, 0.6)" },
  card: {
    backgroundColor: 'rgba(30, 20, 45, 0.95)',
    alignSelf: 'center',
    padding: 20,
    borderRadius: 16,
    shadowColor: 'rgba(255, 107, 107, 0.5)',
    shadowOpacity: 0.7,
    shadowRadius: 15,
    elevation: 8,
    width: '95%',
    marginBottom: 8,
    borderWidth: 2,
    borderColor: 'rgba(147, 112, 219, 0.6)',
    borderTopWidth: 4,
    borderTopColor: 'rgba(255, 107, 107, 0.8)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'flex-end', // Move content to the right
  },
  badgeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 'auto',
    marginTop: 0,
    marginBottom: 12,
  },
  divider: {
    height: 2,
    backgroundColor: 'rgba(100, 149, 237, 0.4)',
    marginVertical: 12,
    borderRadius: 1,
    shadowColor: 'rgba(100, 149, 237, 0.3)',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.6,
    shadowRadius: 2,
  },
  title: { 
    fontSize: 28, 
    fontWeight: "bold", 
    marginTop: 6,
    color: 'rgba(255, 255, 255, 0.95)',
  },
  titleUnderline: {
    height: 3,
    backgroundColor: 'rgba(255, 107, 107, 0.8)', // neon red underline
    width: '70%', // longer underline
    marginTop: 0,
    marginBottom: 8,
    borderRadius: 2,
    alignSelf: 'flex-start', // left-aligned with title
    shadowColor: 'rgba(255, 107, 107, 0.5)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  description: { 
    marginTop: 4, 
    color: 'rgba(255, 255, 255, 0.8)', 
    fontSize: 18, 
    fontWeight: '400', 
    lineHeight: 26, 
    letterSpacing: 0.1, 
  },
  location: { 
    fontSize: 15,
    fontWeight: "600",
    color: 'rgba(255, 255, 255, 0.9)',
    letterSpacing: 0.3,
    marginBottom: 4,
  },
  time: { 
    fontSize: 14,
    color: "rgba(255, 255, 255, 0.7)", 
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  rsvpDetails: { 
    fontSize: 14,
    color: "rgba(0, 122, 255, 0.9)", 
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  acceptedCount: { 
    fontSize: 14,
    color: "rgba(0, 122, 255, 0.9)", 
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  requestButton: {
    marginTop: 8,
    padding: 8,
    backgroundColor: "#007bff",
    borderRadius: 8,
  },
  requestText: { color: "white", textAlign: "center" },
  interactions: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12,
  },
  privacySection: {
    marginTop: 8,
    marginBottom: 4,
  },
  privacyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  privacyText: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 14,
  },
  infoSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    marginBottom: 8,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  infoButton: {
    padding: 4,
  },
  postDivider: {
    height: 1,
    backgroundColor: 'rgba(147, 112, 219, 0.3)',
    width: '100%',
    marginTop: 20,
    marginBottom: 10,
  },
  knockButtonContainer: {
    marginTop: 12,
    alignSelf: 'center',
  },
  interactionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.25)',
  },
  interactionText: {
    fontSize: 18,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.85)',
  },
  likedText: {
    color: 'rgba(255, 107, 107, 0.9)',
  },
  additionalInfoSection: {
    marginTop: 12,
    padding: 12,
    backgroundColor: 'rgba(25, 25, 35, 0.8)',
    borderRadius: 8,
    borderLeftWidth: 4,
    borderLeftColor: 'rgba(255, 107, 107, 0.7)',
  },
  additionalInfoTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: 'rgba(255, 107, 107, 0.9)',
    marginBottom: 4,
  },
  additionalInfoText: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.8)',
    lineHeight: 20,
    marginTop: 4,
  },

  container: {
    width: '100%',
  },
  disabledButton: {
    opacity: 0.5,
  },
  profileSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sendKnockButton: {
    marginTop: 10,
    paddingVertical: 12,
    paddingHorizontal: 20,
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    borderWidth: 2,
    borderColor: 'rgba(255, 107, 107, 0.7)',
    borderRadius: 8,
    alignSelf: 'center',
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  sendKnockButtonText: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 16,
    fontWeight: 'bold',
  },
  knockSentContainer: {
    marginTop: 10,
    paddingVertical: 12,
    paddingHorizontal: 20,
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    borderWidth: 2,
    borderColor: 'rgba(147, 112, 219, 0.6)',
    borderRadius: 8,
    alignSelf: 'center',
    shadowColor: 'rgba(147, 112, 219, 0.4)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  knockSentText: {
    color: 'rgba(147, 112, 219, 0.9)',
    fontSize: 16,
    fontWeight: 'bold',
  },
  acceptedContainer: {
    marginTop: 10,
    paddingVertical: 12,
    paddingHorizontal: 20,
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    borderWidth: 2,
    borderColor: 'rgba(0, 255, 0, 0.6)',
    borderRadius: 8,
    alignSelf: 'center',
    shadowColor: 'rgba(0, 255, 0, 0.4)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  acceptedText: {
    color: 'rgba(0, 255, 0, 0.9)',
    fontSize: 16,
    fontWeight: 'bold',
  },
  myEventContainer: {
    marginTop: 10,
    paddingVertical: 12,
    paddingHorizontal: 20,
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    borderRadius: 8,
    alignSelf: 'center',
    shadowColor: 'rgba(255, 255, 255, 0.2)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 4,
  },
  myEventText: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: 16,
    fontWeight: 'bold',
  },
  prepareKnockButton: {
    marginTop: 10,
    paddingVertical: 12,
    paddingHorizontal: 20,
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    borderWidth: 2,
    borderColor: 'rgba(255, 107, 107, 0.7)',
    borderRadius: 8,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  prepareKnockButtonText: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 16,
    fontWeight: 'bold',
  },
  eventInfo: {
    marginBottom: 16,
  },
  eventTitle: {
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 12,
    color: 'rgba(255, 255, 255, 0.98)',
    letterSpacing: 0.5,
    lineHeight: 28,
    textShadowColor: 'rgba(255, 107, 107, 0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  eventDescription: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.8)',
    lineHeight: 22,
    fontWeight: '400',
    letterSpacing: 0.2,
    marginBottom: 12,
  },
  hostSection: {
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(25, 25, 35, 0.8)',
    borderRadius: 8,
    borderLeftWidth: 4,
    borderLeftColor: 'rgba(255, 107, 107, 0.7)',
  },
  hostLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: 'rgba(255, 107, 107, 0.9)',
    marginBottom: 4,
  },
  hostNames: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.8)',
    lineHeight: 20,
  },
  hostLoading: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.6)',
  },
    hostMore: {
    fontSize: 14,
    color: 'rgba(255, 107, 107, 0.9)',
    marginTop: 4,
  },
  lockedInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  lockedText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.6)',
    fontStyle: 'italic',
  },
  cohostIndicator: {
    fontSize: 14,
    color: 'rgba(147, 112, 219, 0.9)',
    fontWeight: '600',
  },
  photoContainer: {
    width: '100%',
    borderRadius: 12,
    marginTop: 12,
    marginBottom: 12,
    backgroundColor: 'rgba(25, 25, 35, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.3)',
    shadowColor: 'rgba(147, 112, 219, 0.3)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.6,
    shadowRadius: 4,
    elevation: 3,
  },
  eventPhoto: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
  },
  photoErrorText: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 14,
    textAlign: 'center',
  },
  creationTimeContainer: {
    marginTop: 8,
    marginBottom: 12,
  },
  creationTimeText: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.5)',
    fontStyle: 'italic',
  },
  date: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  reportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255, 152, 0, 0.1)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 152, 0, 0.3)',
    marginLeft: 12,
  },
  reportButtonText: {
    color: 'rgba(255, 152, 0, 0.9)',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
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

export default EventPost;