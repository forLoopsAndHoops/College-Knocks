import React, { useEffect, useState } from 'react';
import { TouchableOpacity, Text, ActivityIndicator, View, Alert } from 'react-native';
import { getFirestore, collection, doc, getDoc } from '@react-native-firebase/firestore';
import functions from '@react-native-firebase/functions';
import { getUserKnockStatus } from '../services/knockService';

interface KnockButtonProps {
  eventId: string;
  currentUserId: string;
  ownerId: string;
}

const KnockButton: React.FC<KnockButtonProps> = ({ eventId, currentUserId, ownerId }) => {
  const [status, setStatus] = useState<'none' | 'pending' | 'accepted' | 'waitlisted' | 'rejected'>('none');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadKnockStatus = async () => {
      try {
        const knockStatus = await getUserKnockStatus(eventId);
        
        if (knockStatus.hasKnocked) {
          setStatus(knockStatus.knockStatus as 'pending' | 'accepted' | 'waitlisted' | 'rejected');
        } else {
          setStatus('none');
        }
      } catch (error) {
        console.error('Error loading knock status:', error);
        setStatus('none');
      } finally {
        setLoading(false);
      }
    };

    loadKnockStatus();
  }, [eventId, currentUserId]);

  const handleKnock = async () => {
    if (currentUserId === ownerId) {
      Alert.alert("You can't knock your own event");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const sendKnockFunction = functions().httpsCallable('sendKnock');
      const result = await sendKnockFunction({
        eventId: eventId,
      });
      
      const data = result.data as { success: boolean; message?: string };
      
      if (data.success) {
        Alert.alert('Success', 'Knock sent successfully!');
        setStatus('pending');
      } else {
        Alert.alert('Error', data.message || 'Knock failed');
      }
    } catch (error: any) {
      console.error('Error sending knock:', error);
      const errorMessage = error.message || 'Failed to send knock';
      Alert.alert('Error', errorMessage);
      setError('Failed to send request');
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <ActivityIndicator />;
  if (error) return <Text style={{ color: 'red' }}>{error}</Text>;

  if (status === 'accepted') {
    return <Text style={{ color: 'green', fontWeight: 'bold' }}>You're in!</Text>;
  }
  if (status === 'pending') {
    return (
      <Text style={{ color: 'blue', fontWeight: 'bold' }}>Pending</Text>
    );
  }
  if (status === 'waitlisted') {
    return (
      <Text style={{ color: 'orange', fontWeight: 'bold' }}>Waitlisted</Text>
    );
  }
  if (status === 'rejected') {
    return (
      <Text style={{ color: 'red', fontWeight: 'bold' }}>Not Accepted</Text>
    );
  }
  return (
    <TouchableOpacity 
      onPress={status === 'none' ? handleKnock : undefined} 
      style={{ backgroundColor: '#007bff', padding: 10, borderRadius: 8, opacity: status === 'none' ? 1 : 0.5 }}
      disabled={status !== 'none'}
    >
      <Text style={{ color: 'white', textAlign: 'center', fontWeight: 'bold' }}>Knock✊</Text>
    </TouchableOpacity>
  );
};

export default KnockButton;
