import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, SafeAreaView, TouchableOpacity, Alert, TextInput, Modal } from 'react-native';
import { useLocalSearchParams, Stack } from 'expo-router';
import auth from '@react-native-firebase/auth';
import { getFirestore, doc, getDoc } from '@react-native-firebase/firestore';
import EventPost from '../../components/EventPost';
import { PublicEventInfo } from '../../types/type';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import functions from '@react-native-firebase/functions';

export default function EventDetailScreen() {
  const params = useLocalSearchParams();
  const eventId = params.id as string;
  const eventDataParam = params.eventData as string; // New parameter for passed event data
  
  const [event, setEvent] = useState<PublicEventInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportDescription, setReportDescription] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const user = auth().currentUser;

  useEffect(() => {
    if (!eventId || !user) {
      setLoading(false);
      return;
    }

    const fetchEvent = async () => {
      try {
        // If event data was passed as a parameter, use it directly
        if (eventDataParam) {
          try {
            const parsedEventData = JSON.parse(eventDataParam) as PublicEventInfo;
            console.log('✅ Using passed event data for:', eventId);
            setEvent(parsedEventData);
            setLoading(false);
            return;
          } catch (parseError) {
            console.warn('Failed to parse passed event data, falling back to Firestore fetch:', parseError);
          }
        }

        // Fallback: Fetch from Firestore if no data was passed or parsing failed
        console.log('🔄 Fetching event data from Firestore for:', eventId);
        const db = getFirestore();
        
        // Get user's school
        const userProfileRef = doc(db, 'users', user.uid, 'public', 'profile');
        const userProfileDoc = await getDoc(userProfileRef);
        
        if (!userProfileDoc.exists()) {
          setLoading(false);
          return;
        }

        const userData = userProfileDoc.data();
        const userSchool = userData?.school;

        if (!userSchool) {
          setLoading(false);
          return;
        }

        // Get event main document first to check if it's deleted
        const eventMainRef = doc(db, 'schools', userSchool, 'events', eventId);
        const eventMainDoc = await getDoc(eventMainRef);
        
        if (!eventMainDoc.exists()) {
          setLoading(false);
          return;
        }
        
        const eventMainData = eventMainDoc.data();
        if (eventMainData?.isDeleted) {
          setLoading(false);
          return; // Event is deleted
        }
        
        // Get event public info
        const eventPublicRef = doc(db, 'schools', userSchool, 'events', eventId, 'public', 'info');
        const eventPublicDoc = await getDoc(eventPublicRef);

        if (eventPublicDoc.exists()) {
          const eventData = eventPublicDoc.data() as PublicEventInfo;
          
          // Use PublicEventInfo format directly
          const event: PublicEventInfo = {
            title: eventData.title,
            description: eventData.description,
            type: eventData.type,
            exclusivity: eventData.exclusivity,
            publicLocation: eventData.publicLocation || '',
            eventTime: eventData.eventTime,
            createdBy: eventData.createdBy || eventId,
            hostUsername: eventData.hostUsername || 'Anonymous',
            hostProfilePic: eventData.hostProfilePic,
            createdAt: eventData.createdAt,
            updatedAt: eventData.updatedAt,
            totalLikes: eventData.totalLikes || 0,
            photo: eventData.photo,
            coHosts: eventData.coHosts || [],
          };
          
          setEvent(event);
        }
        
        setLoading(false);
      } catch (error) {
        console.error('Error fetching event:', error);
        setLoading(false);
      }
    };

    fetchEvent();
  }, [eventId, user, eventDataParam]);

  const handleReportEvent = async () => {
    if (!user || !eventId) return;
    
    if (reportDescription.trim().length === 0) {
      Alert.alert('Error', 'Please provide a reason for reporting this event.');
      return;
    }

    setSubmittingReport(true);
    try {
      const submitReportFunction = functions().httpsCallable('submitReport');
      const result = await submitReportFunction({
        reportedType: 'event',
        reportedId: eventId,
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

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.9)" />
          <Text style={styles.loadingText}>Loading event...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!event) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>Event not found</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <>
      <Stack.Screen 
        options={{ 
          headerShown: true,
          headerStyle: {
            backgroundColor: 'rgba(25, 25, 35, 0.95)',
          },
          headerTintColor: 'rgba(255, 107, 107, 0.9)',
          headerTitleStyle: {
            color: 'rgba(255, 255, 255, 0.95)',
            fontWeight: 'bold',
          },
          title: 'Event Details'
        }} 
      />
      <SafeAreaView style={styles.container}>
        <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
          <View style={styles.eventContainer}>
            <EventPost post={{...event, docId: eventId}} hideKnockButton={true} />
          </View>
          
          {/* Report Button */}
          <View style={styles.reportSection}>
            <TouchableOpacity 
              style={styles.reportButton}
              onPress={() => setShowReportModal(true)}
            >
              <FontAwesome5 name="flag" size={16} color="rgba(255, 152, 0, 0.9)" />
              <Text style={styles.reportButtonText}>Report Event</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>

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
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(15, 15, 20, 0.95)',
  },
  scrollView: {
    flex: 1,
  },
  eventContainer: {
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    marginBottom: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.7)',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.7)',
  },
  reportSection: {
    padding: 16,
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 8,
  },
  reportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(255, 152, 0, 0.1)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 152, 0, 0.3)',
  },
  reportButtonText: {
    color: 'rgba(255, 152, 0, 0.9)',
    fontSize: 14,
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