import { FontAwesome5 } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import EventList from "../../components/EventList";
import { getRecentEventsPaginated, getUpcomingEventsPaginated } from '../../services/eventService';
import { PublicEventInfo } from "@/types/type";

const PAGE_SIZE = 5;

type TabType = 'recent' | 'upcoming';

const HomeScreen = () => {
    // Tab state
    const [activeTab, setActiveTab] = useState<TabType>('recent');
    
    // Recent events state
    const [recentEvents, setRecentEvents] = useState<(PublicEventInfo & { docId: string })[]>([]);
    const [recentLoading, setRecentLoading] = useState(true);
    const [recentLoadingMore, setRecentLoadingMore] = useState(false);
    const [recentError, setRecentError] = useState<string | null>(null);
    const [recentLastDoc, setRecentLastDoc] = useState<any>(null);
    const [recentHasMore, setRecentHasMore] = useState(true);
    const [recentCached, setRecentCached] = useState(false);
    
    // Upcoming events state
    const [upcomingEvents, setUpcomingEvents] = useState<(PublicEventInfo & { docId: string })[]>([]);
    const [upcomingLoading, setUpcomingLoading] = useState(false);
    const [upcomingLoadingMore, setUpcomingLoadingMore] = useState(false);
    const [upcomingError, setUpcomingError] = useState<string | null>(null);
    const [upcomingLastDoc, setUpcomingLastDoc] = useState<any>(null);
    const [upcomingHasMore, setUpcomingHasMore] = useState(true);
    const [upcomingCached, setUpcomingCached] = useState(false);

    // Get current events based on active tab
    const currentEvents = activeTab === 'recent' ? recentEvents : upcomingEvents;
    const currentLoading = activeTab === 'recent' ? recentLoading : upcomingLoading;
    const currentLoadingMore = activeTab === 'recent' ? recentLoadingMore : upcomingLoadingMore;
    const currentError = activeTab === 'recent' ? recentError : upcomingError;
    const currentHasMore = activeTab === 'recent' ? recentHasMore : upcomingHasMore;

    useEffect(() => {
        fetchInitialRecentEvents();
    }, []);

    const fetchInitialRecentEvents = async () => {
        try {
            setRecentLoading(true);
            setRecentError(null);
            console.log('🔄 Fetching initial recent events...');
            const { events: fetchedEvents, lastDoc: last } = await getRecentEventsPaginated(PAGE_SIZE);
            console.log(`✅ Fetched ${fetchedEvents.length} recent events`);
            setRecentEvents(fetchedEvents);
            setRecentLastDoc(last);
            setRecentHasMore(fetchedEvents.length === PAGE_SIZE && !!last);
            setRecentCached(true);
            
            if (fetchedEvents.length === 0) {
                setRecentError('No recent events found. Create the first event!');
            }
        } catch (err) {
            console.error('❌ Error loading recent events:', err);
            setRecentError('Failed to load recent events. Pull down to refresh.');
        } finally {
            setRecentLoading(false);
        }
    };

    const fetchInitialUpcomingEvents = async () => {
        try {
            setUpcomingLoading(true);
            setUpcomingError(null);
            console.log('🔄 Fetching initial upcoming events...');
            const { events: fetchedEvents, lastDoc: last } = await getUpcomingEventsPaginated(PAGE_SIZE);
            console.log(`✅ Fetched ${fetchedEvents.length} upcoming events`);
            setUpcomingEvents(fetchedEvents);
            setUpcomingLastDoc(last);
            setUpcomingHasMore(fetchedEvents.length === PAGE_SIZE && !!last);
            setUpcomingCached(true);
            
            if (fetchedEvents.length === 0) {
                setUpcomingError('No upcoming events found.');
            }
        } catch (err) {
            console.error('❌ Error loading upcoming events:', err);
            setUpcomingError('Failed to load upcoming events.');
        } finally {
            setUpcomingLoading(false);
        }
    };

    const handleTabSwitch = (tab: TabType) => {
        if (tab === activeTab) return;
        
        setActiveTab(tab);
        
        // Fetch data for the new tab if not cached
        if (tab === 'upcoming' && !upcomingCached) {
            fetchInitialUpcomingEvents();
        }
    };

    const handleNewPostPress = () => {
        router.push('/(events)/create');
    };

    const fetchMoreRecentEvents = async () => {
        if (recentLoadingMore || !recentHasMore) return;
        setRecentLoadingMore(true);
        try {
            const { events: moreEvents, lastDoc: newLastDoc } = await getRecentEventsPaginated(PAGE_SIZE, recentLastDoc);
            setRecentEvents(prev => [...prev, ...moreEvents]);
            setRecentLastDoc(newLastDoc);
            setRecentHasMore(!!newLastDoc && moreEvents.length > 0);
        } catch (err) {
            setRecentError('Failed to load more recent events');
        } finally {
            setRecentLoadingMore(false);
        }
    };

    const fetchMoreUpcomingEvents = async () => {
        if (upcomingLoadingMore || !upcomingHasMore) return;
        setUpcomingLoadingMore(true);
        try {
            const { events: moreEvents, lastDoc: newLastDoc } = await getUpcomingEventsPaginated(PAGE_SIZE, upcomingLastDoc);
            setUpcomingEvents(prev => [...prev, ...moreEvents]);
            setUpcomingLastDoc(newLastDoc);
            setUpcomingHasMore(!!newLastDoc && moreEvents.length > 0);
        } catch (err) {
            setUpcomingError('Failed to load more upcoming events');
        } finally {
            setUpcomingLoadingMore(false);
        }
    };

    const fetchMoreEvents = () => {
        if (activeTab === 'recent') {
            fetchMoreRecentEvents();
        } else {
            fetchMoreUpcomingEvents();
        }
    };

    if (currentLoading) {
        return (
            <View style={[styles.container, styles.centerContent]}>
                <ActivityIndicator size="large" color="rgba(255, 107, 107, 0.8)" />
                <Text style={styles.loadingText}>Loading {activeTab} events...</Text>
            </View>
        );
    }

    if (currentError) {
        return (
            <View style={[styles.container, styles.centerContent]}>
                <Text style={styles.errorText}>
                    {currentError === 'Failed to load recent events' && recentEvents.length === 0 
                        ? 'No recent events found. Create the first event!' 
                        : currentError}
                </Text>
                <TouchableOpacity 
                    style={styles.retryButton}
                    onPress={activeTab === 'recent' ? fetchInitialRecentEvents : fetchInitialUpcomingEvents}
                >
                    <Text style={styles.retryButtonText}>Retry</Text>
                </TouchableOpacity>
                {currentEvents.length === 0 && (
                    <TouchableOpacity 
                        style={[styles.retryButton, { marginTop: 10 }]}
                        onPress={handleNewPostPress}
                    >
                        <Text style={styles.retryButtonText}>Create Event</Text>
                    </TouchableOpacity>
                )}
            </View>
        );
    }

    return (
        <SafeAreaView style={styles.container}>
            {/* Tab Navigation */}
            <View style={styles.tabContainer}>
                <TouchableOpacity 
                    style={[styles.tabButton, activeTab === 'recent' && styles.activeTabButton]}
                    onPress={() => handleTabSwitch('recent')}
                >
                    <Text style={[styles.tabText, activeTab === 'recent' && styles.activeTabText]}>
                        Recent
                    </Text>
                </TouchableOpacity>
                <TouchableOpacity 
                    style={[styles.tabButton, activeTab === 'upcoming' && styles.activeTabButton]}
                    onPress={() => handleTabSwitch('upcoming')}
                >
                    <Text style={[styles.tabText, activeTab === 'upcoming' && styles.activeTabText]}>
                        Happening Soon!
                    </Text>
                </TouchableOpacity>
            </View>

            <EventList
                events={currentEvents}
                onEndReached={fetchMoreEvents}
                onEndReachedThreshold={0.5}
                ListFooterComponent={currentLoadingMore ? <ActivityIndicator style={{ margin: 16 }} /> : null}
            />
            <TouchableOpacity 
                onPress={handleNewPostPress}
                style={styles.newPostButton}
            >
                <FontAwesome5 name="plus" size={24} color="white" />
            </TouchableOpacity>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: 'rgba(20, 15, 30, 0.95)',
    },
    centerContent: {
        justifyContent: 'center',
        alignItems: 'center',
    },
    loadingText: {
        marginTop: 10,
        fontSize: 16,
        color: 'rgba(255, 255, 255, 0.7)',
    },
    errorText: {
        fontSize: 16,
        color: 'rgba(255, 107, 107, 0.9)',
        textAlign: 'center',
        marginBottom: 20,
    },
    retryButton: {
        backgroundColor: 'rgba(25, 25, 35, 0.9)',
        borderWidth: 2,
        borderColor: 'rgba(255, 107, 107, 0.7)',
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 8,
        shadowColor: 'rgba(255, 107, 107, 0.4)',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.8,
        shadowRadius: 6,
    },
    retryButtonText: {
        color: 'rgba(255, 255, 255, 0.9)',
        fontSize: 16,
        fontWeight: '600',
    },
    newPostButton: {
        position: 'absolute',
        bottom: 30,
        right: 30,
        width: 65,
        height: 65,
        borderRadius: 32.5,
        backgroundColor: 'rgba(121, 58, 125, 0.9)',
        borderWidth: 3,
        borderColor: 'rgba(248, 165, 197, 0.8)',
        justifyContent: 'center',
        alignItems: 'center',
        shadowColor: 'rgba(255, 107, 107, 0.6)',
        shadowOffset: {
            width: 0,
            height: 4,
        },
        shadowOpacity: 0.8,
        shadowRadius: 15,
        elevation: 10,
    },
    tabContainer: {
        flexDirection: 'row',
        justifyContent: 'space-around',
        marginTop: 20,
        marginBottom: 10,
        paddingHorizontal: 10,
    },
    tabButton: {
        paddingVertical: 10,
        paddingHorizontal: 20,
        borderRadius: 20,
        borderWidth: 2,
        borderColor: 'transparent',
    },
    activeTabButton: {
        borderColor: 'rgba(255, 107, 107, 0.7)',
        backgroundColor: 'rgba(255, 107, 107, 0.1)',
    },
    tabText: {
        fontSize: 16,
        fontWeight: '600',
        color: 'rgba(255, 255, 255, 0.7)',
    },
    activeTabText: {
        color: 'rgba(255, 107, 107, 0.9)',
    },
});

export default HomeScreen;
