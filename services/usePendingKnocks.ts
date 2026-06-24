import { useState, useEffect } from 'react';
import { getFirestore, collection, query, where, orderBy, onSnapshot } from '@react-native-firebase/firestore';
import { useUserData } from '../context/UserDataContext';

export const usePendingKnocks = () => {
  const [pendingKnocks, setPendingKnocks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { userId } = useUserData();

  // Set up real-time listener for pending knocks
  useEffect(() => {
    if (!userId) {
      setLoading(false);
      setProcessedKnockers([]);
      return;
    }

    console.log('🚀 Setting up real-time pending knocks listener...');
    
    const db = getFirestore();
    const knocksQuery = query(
      collection(db, 'knocks'),
      where('hostId', '==', userId),
      where('status', '==', 'pending'),
      where('isDeleted', '==', false),
      orderBy('sentAt', 'desc')
    );
    
    const unsubscribe = onSnapshot(knocksQuery, (snapshot) => {
      const knocks: any[] = [];
      
      snapshot.docs.forEach(doc => {
        const knockData = doc.data();
        // Add the document ID to the data
        const knockWithId = {
          ...knockData,
          knockId: doc.id
        };
        knocks.push(knockWithId);
      });
      
      console.log(`✅ Real-time update: ${knocks.length} pending knocks`);
      setPendingKnocks(knocks);
      setLoading(false);
    }, (error: any) => {
      if (error.code !== 'permission-denied') {
        console.error('❌ Error in pending knocks listener:', error);
      }
      setPendingKnocks([]);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [userId]);

  return { pendingKnocks, loading };
};
