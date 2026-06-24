import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';

const SettingsScreen = () => {
  const handleBackPress = () => {
    router.back();
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={handleBackPress} style={styles.backButton}>
          <FontAwesome5 name="arrow-left" size={20} color="rgba(255, 255, 255, 0.9)" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Settings</Text>
        <View style={styles.headerSpacer} />
      </View>

      {/* Settings Content */}
      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {/* Account Settings Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account</Text>
          
          <TouchableOpacity style={styles.settingItem}>
            <View style={styles.settingLeft}>
              <FontAwesome5 name="user" size={16} color="rgba(255, 255, 255, 0.7)" />
              <Text style={styles.settingText}>Edit Profile</Text>
            </View>
            <FontAwesome5 name="chevron-right" size={14} color="rgba(255, 255, 255, 0.5)" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.settingItem}>
            <View style={styles.settingLeft}>
              <FontAwesome5 name="lock" size={16} color="rgba(255, 255, 255, 0.7)" />
              <Text style={styles.settingText}>Privacy</Text>
            </View>
            <FontAwesome5 name="chevron-right" size={14} color="rgba(255, 255, 255, 0.5)" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.settingItem}>
            <View style={styles.settingLeft}>
              <FontAwesome5 name="bell" size={16} color="rgba(255, 255, 255, 0.7)" />
              <Text style={styles.settingText}>Notifications</Text>
            </View>
            <FontAwesome5 name="chevron-right" size={14} color="rgba(255, 255, 255, 0.5)" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.settingItem}>
            <View style={styles.settingLeft}>
              <FontAwesome5 name="check-circle" size={16} color="rgba(255, 255, 255, 0.7)" />
              <Text style={styles.settingText}>Request Blue Checkmark</Text>
            </View>
            <FontAwesome5 name="chevron-right" size={14} color="rgba(255, 255, 255, 0.5)" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.settingItem}>
            <View style={styles.settingLeft}>
              <FontAwesome5 name="trash-alt" size={16} color="#ff3b30" />
              <Text style={[styles.settingText, { color: '#ff3b30' }]}>Delete Account</Text>
            </View>
            <FontAwesome5 name="chevron-right" size={14} color="rgba(255, 255, 255, 0.5)" />
          </TouchableOpacity>
        </View>

        {/* App Settings Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>App</Text>
          
          <TouchableOpacity style={styles.settingItem}>
            <View style={styles.settingLeft}>
              <FontAwesome5 name="moon" size={16} color="rgba(255, 255, 255, 0.7)" />
              <Text style={styles.settingText}>Dark Mode</Text>
            </View>
            <FontAwesome5 name="chevron-right" size={14} color="rgba(255, 255, 255, 0.5)" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.settingItem}>
            <View style={styles.settingLeft}>
              <FontAwesome5 name="language" size={16} color="rgba(255, 255, 255, 0.7)" />
              <Text style={styles.settingText}>Language</Text>
            </View>
            <FontAwesome5 name="chevron-right" size={14} color="rgba(255, 255, 255, 0.5)" />
          </TouchableOpacity>
        </View>

        {/* Support Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Support</Text>
          
          <TouchableOpacity style={styles.settingItem}>
            <View style={styles.settingLeft}>
              <FontAwesome5 name="question-circle" size={16} color="rgba(255, 255, 255, 0.7)" />
              <Text style={styles.settingText}>Help & FAQ</Text>
            </View>
            <FontAwesome5 name="chevron-right" size={14} color="rgba(255, 255, 255, 0.5)" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.settingItem}>
            <View style={styles.settingLeft}>
              <FontAwesome5 name="envelope" size={16} color="rgba(255, 255, 255, 0.7)" />
              <Text style={styles.settingText}>Contact Support</Text>
            </View>
            <FontAwesome5 name="chevron-right" size={14} color="rgba(255, 255, 255, 0.5)" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.settingItem}>
            <View style={styles.settingLeft}>
              <FontAwesome5 name="info-circle" size={16} color="rgba(255, 255, 255, 0.7)" />
              <Text style={styles.settingText}>About</Text>
            </View>
            <FontAwesome5 name="chevron-right" size={14} color="rgba(255, 255, 255, 0.5)" />
          </TouchableOpacity>
        </View>

        {/* Legal Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Legal</Text>
          
          <TouchableOpacity style={styles.settingItem}>
            <View style={styles.settingLeft}>
              <FontAwesome5 name="file-alt" size={16} color="rgba(255, 255, 255, 0.7)" />
              <Text style={styles.settingText}>Terms of Service</Text>
            </View>
            <FontAwesome5 name="chevron-right" size={14} color="rgba(255, 255, 255, 0.5)" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.settingItem}>
            <View style={styles.settingLeft}>
              <FontAwesome5 name="shield-alt" size={16} color="rgba(255, 255, 255, 0.7)" />
              <Text style={styles.settingText}>Privacy Policy</Text>
            </View>
            <FontAwesome5 name="chevron-right" size={14} color="rgba(255, 255, 255, 0.5)" />
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(20, 15, 30, 0.95)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
  },
  headerSpacer: {
    width: 36, // Same width as back button for centering
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
  },
  section: {
    marginTop: 30,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.7)',
    marginBottom: 15,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    paddingHorizontal: 0,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
  },
  settingText: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.9)',
  },
});

export default SettingsScreen;
