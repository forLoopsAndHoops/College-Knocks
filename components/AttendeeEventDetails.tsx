import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, Dimensions } from 'react-native';
import { router } from 'expo-router';
import { PublicEventInfo } from '../types/type';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { serializeEventData } from '../services/utilityService';

interface AttendeeEventDetailsProps {
  event: PublicEventInfo & { 
    docId: string; 
    publicLocation?: string;
    calendarDate?: string;
  };
  attendeeCount: number;
  onViewAttendees: () => void;
  privateTime?: any; // Firestore timestamp from attending/info
  privateLocation?: string; // from attending/info
  rsvpDetails?: string; // from attending/info
}

const { width } = Dimensions.get('window');

const AttendeeEventDetails: React.FC<AttendeeEventDetailsProps> = ({ 
  event, 
  attendeeCount, 
  onViewAttendees,
  privateTime,
  privateLocation,
  rsvpDetails
}) => {
  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { 
      weekday: 'long', 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric' 
    });
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleTimeString('en-US', { 
      hour: 'numeric', 
      minute: '2-digit',
      hour12: true 
    });
  };

  return (
    <View style={styles.container}>
      {/* Verification Header */}
      <View style={styles.verificationHeader}>
        <View style={styles.verificationIcon}>
          <FontAwesome5 name="check-circle" size={24} color="#4CAF50" />
        </View>
        <Text style={styles.verificationText}>You're In!</Text>
      </View>

      {/* Event Details */}
      <View style={styles.detailsContainer}>
        <Text style={styles.eventTitle}>{event.title}</Text>
        
        {/* Calendar Date - Always show if available */}
        {event.calendarDate && (
          <View style={styles.infoRow}>
            <FontAwesome5 name="calendar" size={16} color="rgba(255, 255, 255, 0.7)" />
            <Text style={styles.infoText}>
              {new Date(event.calendarDate).toLocaleDateString([], { 
                month: 'short', 
                day: 'numeric' 
              })}
            </Text>
          </View>
        )}
        
        {/* Time - try public first, then private */}
        {(event.eventTime || privateTime) && (
          <>
            <View style={styles.infoRow}>
              <FontAwesome5 name="calendar" size={16} color="rgba(255, 255, 255, 0.7)" />
              <Text style={styles.infoText}>
                {formatDate((event.eventTime || privateTime).toDate().toISOString())}
              </Text>
            </View>
            
            <View style={styles.infoRow}>
              <FontAwesome5 name="clock" size={16} color="rgba(255, 255, 255, 0.7)" />
              <Text style={styles.infoText}>
                {formatTime((event.eventTime || privateTime).toDate().toISOString())}
              </Text>
            </View>
          </>
        )}
        
        {/* Location - try public first, then private */}
        {(event.publicLocation || privateLocation) && (
          <View style={styles.infoRow}>
            <FontAwesome5 name="map-marker-alt" size={16} color="rgba(255, 255, 255, 0.7)" />
            <Text style={styles.infoText}>
              {event.publicLocation || privateLocation || 'Location TBD'}
            </Text>
          </View>
        )}

        {event.description && (
          <View style={styles.descriptionContainer}>
            <Text style={styles.descriptionLabel}>About this event</Text>
            <Text style={styles.descriptionText}>{event.description}</Text>
          </View>
        )}

        {rsvpDetails && (
          <View style={styles.rsvpContainer}>
            <Text style={styles.rsvpLabel}>RSVP Details</Text>
            <Text style={styles.rsvpText}>{rsvpDetails}</Text>
          </View>
        )}

        {/* Attendee Info */}
        <View style={styles.attendeeSection}>
          <View style={styles.attendeeHeader}>
            <FontAwesome5 name="users" size={16} color="rgba(255, 255, 255, 0.9)" />
            <Text style={styles.attendeeTitle}>Attendees</Text>
            <Text style={styles.attendeeCount}>{attendeeCount}</Text>
          </View>
          
          <TouchableOpacity 
            style={styles.viewAttendeesButton}
            onPress={onViewAttendees}
          >
            <Text style={styles.viewAttendeesText}>View Attendees</Text>
            <FontAwesome5 name="arrow-right" size={14} color="rgba(255, 255, 255, 0.9)" />
          </TouchableOpacity>
        </View>

        {/* Event Details Button */}
        <TouchableOpacity 
          style={styles.viewEventButton}
          onPress={() => router.push({
            pathname: '/(events)/[id]',
            params: { 
              id: event.docId,
              eventData: serializeEventData(event)
            }
          })}
        >
          <Text style={styles.viewEventText}>View Full Event Details</Text>
          <FontAwesome5 name="external-link-alt" size={14} color="rgba(255, 255, 255, 0.9)" />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'rgba(25, 25, 35, 0.95)',
    borderRadius: 16,
    marginHorizontal: 16,
    marginVertical: 8,
    overflow: 'hidden',
    shadowColor: 'rgba(255, 107, 107, 0.4)',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  verificationHeader: {
    backgroundColor: 'rgba(76, 175, 80, 0.1)',
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(76, 175, 80, 0.2)',
  },
  verificationIcon: {
    marginBottom: 8,
  },
  verificationText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#4CAF50',
    marginBottom: 4,
  },
  verificationSubtext: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
  },


  detailsContainer: {
    padding: 20,
  },

  eventTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'rgba(255, 255, 255, 0.95)',
    marginBottom: 16,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  infoText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.9)',
    marginLeft: 12,
  },
  descriptionContainer: {
    marginTop: 16,
    marginBottom: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
  },
  descriptionLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
    marginBottom: 8,
  },
  descriptionText: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
    lineHeight: 20,
  },
  rsvpContainer: {
    marginTop: 16,
    marginBottom: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
  },
  rsvpLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
    marginBottom: 8,
  },
  rsvpText: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
    lineHeight: 20,
  },
  attendeeSection: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
  },
  attendeeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  attendeeTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
    marginLeft: 8,
    flex: 1,
  },
  attendeeCount: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#4CAF50',
  },
  viewAttendeesButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(147, 112, 219, 0.2)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(147, 112, 219, 0.3)',
  },
  viewAttendeesText: {
    fontSize: 14,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.9)',
  },
  viewEventButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 107, 107, 0.2)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.3)',
    marginTop: 12,
  },
  viewEventText: {
    fontSize: 14,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.9)',
  },
});

export default AttendeeEventDetails;
