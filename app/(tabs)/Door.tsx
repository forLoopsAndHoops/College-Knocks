import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, Animated, Easing, Alert, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { usePendingKnocks } from '../../services/usePendingKnocks';
import KnockView from '../../components/KnockView';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import functions from '@react-native-firebase/functions';

export default function DoorTab() {
  const router = useRouter();
  const { pendingKnocks: knockers, loading } = usePendingKnocks();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [animating, setAnimating] = useState(false);
  const slideAnim = useState(new Animated.Value(0))[0];

  const animateToIndex = (newIndex: number, direction: 'left' | 'right') => {
    setAnimating(true);
    Animated.timing(slideAnim, {
      toValue: direction === 'left' ? 400 : -400,
      duration: 200,
      useNativeDriver: true,
      easing: Easing.out(Easing.ease),
    }).start(() => {
      setCurrentIndex(newIndex);
      slideAnim.setValue(direction === 'left' ? -400 : 400);
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
        easing: Easing.out(Easing.ease),
      }).start(() => setAnimating(false));
    });
  };

  const handleAction = async (action: 'accept' | 'waitlist' | 'bin') => {
    const knocker = knockers[currentIndex];
    const knockId = knocker.knockId;
    
    try {
      if (action === 'accept') {
        const acceptKnock = functions().httpsCallable('acceptKnock');
        await acceptKnock({ knockId });
      } else if (action === 'waitlist') {
        const waitlistKnock = functions().httpsCallable('waitlistKnock');
        await waitlistKnock({ knockId });
      } else if (action === 'bin') {
        const rejectKnock = functions().httpsCallable('rejectKnock');
        await rejectKnock({ knockId });
      }

      // Update current index if needed
      if (currentIndex >= knockers.length - 1) {
        setCurrentIndex(Math.max(0, knockers.length - 2));
      }
    } catch (error) {
      console.error('Error handling knock action:', error);
      Alert.alert('Error', 'Failed to process knock. Please try again.');
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.8)" />
          <Text style={styles.infoText}>Loading knockers...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!knockers.length) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <Text style={styles.infoText}>No new knockers to review right now.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const knocker = knockers[currentIndex];

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* Event Title */}
        <Text style={styles.eventTitle}>Event: {knocker.eventTitle}</Text>
        
        {/* Navigation */}
        <View style={styles.navRow}>
          <TouchableOpacity
            style={[styles.navButton, currentIndex === 0 && styles.navButtonDisabled]}
            onPress={() => !animating && animateToIndex(currentIndex - 1, 'left')}
            disabled={currentIndex === 0 || animating}
          >
            <FontAwesome5 name="arrow-left" size={18} color={currentIndex === 0 ? 'rgba(255, 255, 255, 0.4)' : 'rgba(255, 107, 107, 0.9)'} />
            <Text style={styles.navText}>Prev</Text>
          </TouchableOpacity>
          <Text style={styles.navIndex}>{currentIndex + 1} / {knockers.length}</Text>
          <TouchableOpacity
            style={[styles.navButton, currentIndex === knockers.length - 1 && styles.navButtonDisabled]}
            onPress={() => !animating && animateToIndex(currentIndex + 1, 'right')}
            disabled={currentIndex === knockers.length - 1 || animating}
          >
            <Text style={styles.navText}>Next</Text>
            <FontAwesome5 name="arrow-right" size={18} color={currentIndex === knockers.length - 1 ? 'rgba(255, 255, 255, 0.4)' : 'rgba(255, 107, 107, 0.9)'} />
          </TouchableOpacity>
        </View>

        {/* Knock Content */}
        <View style={[
          styles.contentContainer,
          knocker.isGroupKnock && styles.groupKnockContainer
        ]}>
          <Animated.View style={{ transform: [{ translateX: slideAnim }], flex: 1 }}>
            <KnockView knockData={knocker} />
          </Animated.View>
        </View>

        {/* Action Buttons */}
        <View style={styles.actionContainer}>
          <TouchableOpacity style={[styles.actionButton, styles.acceptButton]} onPress={() => handleAction('accept')}>
            <FontAwesome5 name="check" size={20} color="white" />
            <Text style={styles.actionButtonText}>Accept</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionButton, styles.reviewButton]} onPress={() => handleAction('waitlist')}>
            <FontAwesome5 name="clock" size={20} color="white" />
            <Text style={styles.actionButtonText}>Review Later</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionButton, styles.binButton]} onPress={() => handleAction('bin')}>
            <FontAwesome5 name="times" size={20} color="white" />
            <Text style={styles.actionButtonText}>Bin</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: 'rgba(20, 15, 30, 0.95)',
  },
  container: {
    flex: 1,
    backgroundColor: 'rgba(20, 15, 30, 0.95)',
    padding: 16,
  },
  infoText: {
    fontSize: 18,
    color: 'rgba(255, 255, 255, 0.8)',
    textAlign: 'center',
    fontWeight: '500',
    marginTop: 16,
  },
  eventTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 'rgba(100, 64, 99, 0.9)',
    marginBottom: 12,
    marginTop: 8,
    textAlign: 'center',
    textShadowColor: 'rgba(147, 112, 219, 0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    paddingHorizontal: 16,
  },
  navButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.6)',
  },
  navButtonDisabled: {
    opacity: 0.4,
  },
  navText: {
    fontSize: 14,
    color: 'rgba(255, 107, 107, 0.9)',
    marginHorizontal: 4,
    fontWeight: '600',
  },
  navIndex: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.8)',
    marginHorizontal: 20,
    fontWeight: '600',
  },
  contentContainer: {
    flex: 1,
    width: '100%',
    marginBottom: 16,
    minHeight: 0, // Allow flex to work properly
  },
  groupKnockContainer: {
    borderRadius: 12,
    borderTopWidth: 4.5, // 1.5x thicker (3 * 1.5 = 4.5)
    borderTopColor: 'rgba(255, 215, 0, 0.8)', // Yellow top border
    borderLeftWidth: 2, // Thicker sides
    borderLeftColor: 'rgba(147, 112, 219, 0.6)', // Purple left border
    borderRightWidth: 2, // Thicker sides
    borderRightColor: 'rgba(147, 112, 219, 0.6)', // Purple right border
    borderBottomWidth: 2, // Thicker bottom
    borderBottomColor: 'rgba(147, 112, 219, 0.6)', // Purple bottom border
    shadowColor: 'rgba(147, 112, 219, 0.6)', // Purple glow
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
    elevation: 8,
  },
  actionContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 16,
    paddingHorizontal: 8,
    backgroundColor: 'rgba(20, 15, 30, 0.95)', // Ensure background
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    minWidth: 100,
    justifyContent: 'center',
    shadowColor: 'rgba(0, 0, 0, 0.3)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  acceptButton: {
    backgroundColor: 'rgba(76, 175, 80, 0.9)',
  },
  reviewButton: {
    backgroundColor: 'rgba(255, 152, 0, 0.9)',
  },
  binButton: {
    backgroundColor: 'rgba(244, 67, 54, 0.9)',
  },
  actionButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
}); 