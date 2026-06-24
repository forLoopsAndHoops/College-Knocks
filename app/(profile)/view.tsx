import React from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import KnockProfile from '../../components/KnockProfile';

export default function ViewProfileScreen() {
  const params = useLocalSearchParams();
  
  console.log('👁️ View Screen - Received params:', {
    params,
    userId: params.userId,
    username: params.username,
    userIdType: typeof params.userId,
    usernameType: typeof params.username
  });
  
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
          title: 'Profile'
        }} 
      />
      <KnockProfile 
        userId={typeof params.userId === 'string' ? params.userId : undefined}
        username={typeof params.username === 'string' ? params.username : undefined}
        showCloseButton={false} 
      />
    </>
  );
}
