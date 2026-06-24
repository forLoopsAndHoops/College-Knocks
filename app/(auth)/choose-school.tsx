import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Alert, SafeAreaView, ImageBackground, StyleSheet } from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { getAuth, signOut } from '@react-native-firebase/auth';
import { Stack, useRouter } from 'expo-router';
import functions from '@react-native-firebase/functions';

const ChooseSchool = () => {
  // Local asset background image
  const backgroundImage = require('../../assets/images/unnamed-2.png');
  
  const [selectedSchool, setSelectedSchool] = useState('Colgate');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSave = async () => {
    const user = getAuth().currentUser;
    if (!user) {
      Alert.alert('Error', 'No user is signed in.');
      return;
    }
    setLoading(true);
    try {
      // Use cloud function to create user profile
      const createUserProfile = functions().httpsCallable('createUserProfile');
      const result = await createUserProfile({ school: selectedSchool });
      
      if (result.data.success) {
        router.replace('/(tabs)/profile');
      } else {
        Alert.alert('Error', result.data.message || 'Failed to create user profile');
      }
    } catch (error: any) {
      console.error('Error creating user profile:', error);
      
      // Check if the error is because profile already exists
      if (error.message && error.message.includes('already exists')) {
        Alert.alert(
          'Profile Already Exists', 
          'Your profile has already been created. Taking you to the home screen.',
          [
            {
              text: 'OK',
              onPress: () => router.replace('/(tabs)/Home')
            }
          ]
        );
      } else {
        Alert.alert('Error', error.message || 'Failed to create user profile. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleBackToSignIn = async () => {
    try {
      await signOut(getAuth());
      router.replace('/(auth)/sign-in');
    } catch (error) {
      console.error('Error signing out:', error);
      Alert.alert('Error', 'Failed to sign out. Please try again.');
    }
  };

  return (
    <ImageBackground 
      source={backgroundImage}
      style={styles.backgroundImage}
      resizeMode="cover"
    >
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView style={styles.container}>
        <View style={styles.contentContainer}>
          <View style={styles.headerContainer}>
            <Text style={styles.collegeText}>College</Text>
            <Text style={styles.knocksText}>Knocks</Text>
          </View>
          
          <View style={styles.pickerContainer}>
            <Picker
              selectedValue={selectedSchool}
              onValueChange={setSelectedSchool}
              style={styles.picker}
              itemStyle={styles.pickerItem}
            >
              <Picker.Item label="Colgate" value="Colgate" />
              <Picker.Item label="testU" value="testU" />
            </Picker>
          </View>
          
          <TouchableOpacity
            onPress={handleSave}
            disabled={loading}
            style={styles.saveButton}
          >
            <Text style={styles.saveButtonText}>
              {loading ? 'Saving...' : 'Save School'}
            </Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            onPress={handleBackToSignIn}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>
              Back to Sign In
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  backgroundImage: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  container: {
    flex: 1,
    backgroundColor: 'rgba(15, 15, 20, 0.7)', // Dark overlay with slight purple tint
  },
  contentContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  headerContainer: {
    paddingTop: 40,
    paddingBottom: 20,
    alignItems: 'center',
    marginTop: 20,
  },
  headerText: {
    fontSize: 42,
    fontWeight: '900',
    color: 'rgba(255, 255, 255, 0.95)',
    textShadowColor: 'rgba(147, 112, 219, 0.9)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 25,
    letterSpacing: 4,
    fontFamily: 'System',
    textTransform: 'uppercase',
    shadowColor: 'rgba(255, 107, 107, 0.6)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 20,
  },
  collegeText: {
    fontSize: 28,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.9)',
    textShadowColor: 'rgba(147, 112, 219, 0.8)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 15,
    letterSpacing: 2,
    fontFamily: 'System',
    textTransform: 'uppercase',
    marginBottom: -5,
  },
  knocksText: {
    fontSize: 52,
    fontWeight: '900',
    color: 'rgba(255, 255, 255, 0.95)',
    textShadowColor: 'rgba(147, 112, 219, 0.9)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 25,
    letterSpacing: 4,
    fontFamily: 'System',
    textTransform: 'uppercase',
    shadowColor: 'rgba(255, 107, 107, 0.6)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 20,
  },
  pickerContainer: {
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    borderRadius: 12,
    padding: 15,
    marginBottom: 30,
    borderWidth: 2,
    borderColor: 'rgba(147, 112, 219, 0.6)',
    shadowColor: 'rgba(147, 112, 219, 0.4)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 8,
    elevation: 5,
  },
  picker: {
    width: 280,
    color: 'rgba(255, 255, 255, 0.9)',
  },
  pickerItem: {
    color: 'rgba(255, 255, 255, 0.9)',
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
  },
  saveButton: {
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    borderWidth: 2,
    borderColor: 'rgba(255, 107, 107, 0.7)',
    paddingHorizontal: 30,
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
    minWidth: 220,
    shadowColor: 'rgba(255, 107, 107, 0.5)',
    shadowOffset: {
      width: 0,
      height: 0,
    },
    shadowOpacity: 0.8,
    shadowRadius: 10,
    elevation: 5,
  },
  saveButtonText: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 16,
    fontWeight: '600',
  },
  backButton: {
    backgroundColor: 'rgba(25, 25, 35, 0.9)',
    borderWidth: 2,
    borderColor: 'rgba(147, 112, 219, 0.7)',
    paddingHorizontal: 30,
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
    minWidth: 220,
    marginTop: 15,
    shadowColor: 'rgba(147, 112, 219, 0.5)',
    shadowOffset: {
      width: 0,
      height: 0,
    },
    shadowOpacity: 0.8,
    shadowRadius: 10,
    elevation: 5,
  },
  backButtonText: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 16,
    fontWeight: '600',
  },
});

export default ChooseSchool; 