import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { LinearGradient } from 'expo-linear-gradient';
import { FontAwesome5 } from "@expo/vector-icons";

const AtTheDoorBadge = () => {
    return (
        <LinearGradient
            colors={['orange', 'pink', '#FF7F00']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.container}
        >
            <TouchableOpacity onPress={() => Alert.alert("Check-In needed", "Generally open, but knocking required")}>
                <FontAwesome5 name="info-circle" size={16} color="white" />
            </TouchableOpacity>
            <Text style={styles.icon}>🚪</Text>
            
            <Text style={styles.label}>At the Door</Text>
            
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
        borderColor: '#FFA500',
        width: 80,
        height: 70,
        position: 'relative',
    },
    label: {
        fontSize: 14,
        fontWeight: '600',
        color: 'white',
        textShadowColor: 'rgba(0, 0, 0, 0.3)',
        textShadowOffset: { width: 1, height: 1 },
        textShadowRadius: 2,
        position: 'absolute',
        top: 30,
        left:5
    },
    icon: {
        fontSize: 25,
        fontWeight: 'bold',
        color: 'white',
        textShadowColor: 'rgba(0, 0, 0, 0.3)',
        textShadowOffset: { width: 1, height: 1 },
        textShadowRadius: 1,
        alignSelf: 'flex-end',
        marginTop: -8,
        position: 'absolute',
        top: 14,
        left: 45,
    },
});

export default AtTheDoorBadge;
