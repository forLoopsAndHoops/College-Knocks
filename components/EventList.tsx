import { FlatList, StyleSheet, RefreshControlProps, ListRenderItemInfo, View } from "react-native";
import { PublicEventInfo } from "../types/type";
import EventPost from "./EventPost";
import React from "react";

interface Props {
  events: (PublicEventInfo & { docId: string })[];
  refreshControl?: React.ReactElement<RefreshControlProps>;
  onEndReached?: () => void;
  onEndReachedThreshold?: number;
  ListFooterComponent?: React.ReactElement | null;
}

const EventList = ({ events, refreshControl, onEndReached, onEndReachedThreshold, ListFooterComponent }: Props) => {
  
  const renderSeparator = () => (
    <View style={styles.separator} />
  );

  const renderEvent = React.useCallback(({ item }: ListRenderItemInfo<PublicEventInfo & { docId: string }>) => {
    return <EventPost post={item} hideKnockButton={false} />;
  }, []);
  
  const keyExtractor = React.useCallback((item: PublicEventInfo & { docId: string }) => item.docId, []);
  
  return (
    <FlatList
      data={events}
      renderItem={renderEvent}
      keyExtractor={keyExtractor}
      ItemSeparatorComponent={renderSeparator}
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={true}
      bounces={true}
      overScrollMode="always"
      removeClippedSubviews={true}
      maxToRenderPerBatch={3}
      windowSize={5}
      initialNumToRender={5}
      refreshControl={refreshControl}
      onEndReached={onEndReached}
      onEndReachedThreshold={onEndReachedThreshold}
      ListFooterComponent={ListFooterComponent}
    />
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(20, 15, 30, 0.95)',
  },
  contentContainer: {
    paddingTop: 20,
    paddingBottom: 140, // Space for floating button
    width: '100%',
  },
  separator: {
    height: 2,
    backgroundColor: 'rgba(147, 112, 219, 0.3)',
    marginVertical: 8,
    marginHorizontal: '2.5%',
  },
});

export default EventList;