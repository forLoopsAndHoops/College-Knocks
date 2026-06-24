import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { LinearGradient } from 'expo-linear-gradient';
import { FontAwesome5 } from "@expo/vector-icons";

const OpenInviteBadge = () => {
    return (
        <LinearGradient
            colors={['#4CAF50', 'lightgreen', '#2E7D32']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.container}
        >
            <TouchableOpacity onPress={() => Alert.alert("Completely Open", "All are welcome!")}>
                <FontAwesome5 name="info-circle" size={16} color="white" />
            </TouchableOpacity>
            <Text style={styles.icon}>🔓</Text>
            <Text style={styles.label}>Open Invite</Text>
            
        </LinearGradient>
    )
}

const styles = StyleSheet.create({
    container: {
        flexDirection: 'column',
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 20,
        marginTop: 6,
        borderWidth: 2,
        borderColor: '#4CAF50',
        width: 80,
        height: 70,
    },
    label: {
        fontSize: 14,
        fontWeight: '600',
        color: 'white',
        textShadowColor: 'rgba(0, 0, 0, 0.3)',
        textShadowOffset: { width: 1, height: 1 },
        textShadowRadius: 2,
        alignSelf: 'flex-start',
        fontFamily: 'Roboto',
        marginTop: -5,
        position: 'absolute',
        top: 35,
        left:5
    },
    icon: {
        fontSize: 16,
        fontWeight: 'bold',
        color: 'white',
        textShadowColor: 'rgba(0, 0, 0, 0.3)',
        textShadowOffset: { width: 1, height: 1 },
        textShadowRadius: 1,
        alignSelf: 'flex-end',
        marginTop: 0,
        position: 'absolute',
        top: 8,
        left: 50,
    },
});

export default OpenInviteBadge;

