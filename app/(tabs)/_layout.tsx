import React, { useEffect, useState, useMemo } from 'react';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import { Link, Tabs } from 'expo-router';
import { Pressable, View, Text } from 'react-native';

import Colors from '@/constants/Colors';
import { useClientOnlyValue } from '@/components/useClientOnlyValue';
import { getAuth, onAuthStateChanged } from '@react-native-firebase/auth';
import { getFirestore, doc, getDoc, onSnapshot } from '@react-native-firebase/firestore';
import { getUserProfile } from '../../services/profileService';
import { waitForAppCheck } from '../../lib/firebase';
import { UserDataContext } from '../../context/UserDataContext';


// You can explore the built-in icon families and icons on the web at https://icons.expo.fyi/
function TabBarIcon(props: {
  name: React.ComponentProps<typeof FontAwesome>['name'];
  color: string;
}) {
  return <FontAwesome size={28} style={{ marginBottom: -3 }} {...props} />;
}

function TabBarIcon5(props: {
  name: React.ComponentProps<typeof FontAwesome5>['name'];
  color: string;
}) {
  return <FontAwesome5 size={28} style={{ marginBottom: -3 }} {...props} />;
}
function TabBarIcon6(props: {
  name: React.ComponentProps<typeof FontAwesome6>['name'];
  color: string
}) {
  return <FontAwesome6 size={28} style={{ marginBottom: -3 }} {...props} />;
}

export default function TabLayout() {
  const [user, setUser] = useState<any>(getAuth().currentUser);
  const [profile, setProfile] = useState<any>(null);
  const [privateData, setPrivateData] = useState<any>(null);

  // Memoize user ID to prevent unnecessary re-renders
  const userId = useMemo(() => user?.uid || null, [user?.uid]);

  // Memoize context value to prevent infinite re-renders
  const contextValue = useMemo(() => ({ 
    profile, 
    privateData, 
    userId 
  }), [profile, privateData, userId]);

  // Separate auth listener
  useEffect(() => {
    const auth = getAuth();
    const authUnsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });

    return authUnsubscribe;
  }, []);

  // Data listeners - only set up when user ID changes
  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setPrivateData(null);
      return;
    }

    const db = getFirestore();
    
    // Set up profile listener
    const profileUnsubscribe = onSnapshot(
      doc(db, 'users', userId, 'public', 'profile'),
      (doc) => setProfile(doc.exists() ? doc.data() : null),
      (error: any) => {
        if (error.code !== 'permission-denied') {
          console.error('Profile listener error:', error);
        }
      }
    );

    // Set up private data listener
    const privateDataUnsubscribe = onSnapshot(
      doc(db, 'users', userId, 'private', 'data'),
      (doc) => setPrivateData(doc.exists() ? doc.data() : null),
      (error: any) => {
        if (error.code !== 'permission-denied') {
          console.error('Private data listener error:', error);
        }
      }
    );

    return () => {
      profileUnsubscribe();
      privateDataUnsubscribe();
    };
  }, [userId]); // Only re-run when userId changes

  // If user is not authenticated, return null (handled by index.tsx routing)
  if (!user) {
    return null;
  }

  return (
    <UserDataContext.Provider value={contextValue}>
      <Tabs
        screenOptions={{
          tabBarActiveTintColor: 'rgba(255, 107, 107, 0.9)',
          tabBarInactiveTintColor: 'rgba(147, 112, 219, 0.6)',
          tabBarStyle: {
            backgroundColor: 'rgba(15, 15, 20, 0.95)',
            borderTopColor: 'rgba(147, 112, 219, 0.3)',
            borderTopWidth: 1,
            shadowColor: 'rgba(255, 107, 107, 0.3)',
            shadowOffset: { width: 0, height: -2 },
            shadowOpacity: 0.8,
            shadowRadius: 8,
            elevation: 10,
          },
          headerShown: false,
          headerStyle: {
            backgroundColor: 'rgba(15, 15, 20, 0.95)',
          },
          headerTintColor: 'rgba(255, 255, 255, 0.9)',
        }}>
        <Tabs.Screen
          name="Door"
          options={{
            title: 'Knocks',
            tabBarIcon: ({ color }) => <TabBarIcon6 name="hand-back-fist" color={color} />,
          }}
        />
        <Tabs.Screen
          name="Home"
          options={{
            title: 'Home',
            tabBarIcon: ({ color }) => <TabBarIcon5 name="home" color={color} />, 
          }}
        />
        <Tabs.Screen
          name="Accepted"
          options={{
            title: 'Accepted',
            tabBarIcon: ({ color }) => <TabBarIcon5 name="calendar-check" color={color} />,
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarIcon: ({ color }) => <TabBarIcon5 name="user" color={color} />,
          }}
        />
      </Tabs>
    </UserDataContext.Provider>
  );
}
