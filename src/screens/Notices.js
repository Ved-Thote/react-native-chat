import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Linking,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { collection, query, where, getDocs, orderBy, deleteDoc, doc } from 'firebase/firestore';
import { database, auth } from '../config/firebase';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export default function Events() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      const fetchEvents = async () => {
        try {
          if (!auth.currentUser) return;

          const eventsRef = collection(database, 'events');
          const q = query(
            eventsRef,
            where('owner', '==', auth.currentUser.email),
            orderBy('createdAt', 'desc')
          );

          const snapshot = await getDocs(q);

          const eventsData = snapshot.docs.map((doc) => ({
            id: doc.id,
            title: doc.data().title || doc.data().fileName || 'Untitled',
            fileName: doc.data().fileName,
            text: doc.data().text,
            uri: doc.data().fileUrl,
            offlineUri: doc.data().offlineUri,
            fileType: doc.data().fileType,
            date: doc.data().createdAt?.toDate?.() || new Date(),
            priority: doc.data().priority || 'none',
          }));

          setEvents(eventsData);
        } catch (error) {
          console.error('Failed to load events from Firestore:', error);
        } finally {
          setLoading(false);
        }
      };

      fetchEvents();
    }, [])
  );

  const openItem = async (item) => {
    try {
      // Try offline first
      if (item.offlineUri) {
        const fileInfo = await FileSystem.getInfoAsync(item.offlineUri);
        if (fileInfo.exists) {
          const canShare = await Sharing.isAvailableAsync();
          if (canShare) {
            await Sharing.shareAsync(item.offlineUri);
            return;
          }
        }
      }

      // Fallback to online URL
      if (item.uri) {
        await Linking.openURL(item.uri);
      } else if (item.text) {
        Alert.alert('Event Details', item.text);
      }
    } catch (e) {
      console.log('Error opening event:', e);
      Alert.alert('Error', 'Could not open event');
    }
  };

  const deleteEvent = async (eventId) => {
    Alert.alert('Delete Event', 'Are you sure you want to delete this event?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteDoc(doc(database, 'events', eventId));
            setEvents((prev) => prev.filter((e) => e.id !== eventId));
            Alert.alert('Success', 'Event deleted');
          } catch (err) {
            console.log('Delete error:', err);
            Alert.alert('Error', 'Could not delete event');
          }
        },
      },
    ]);
  };

  const getPriorityColor = (priority) => {
    const colors = {
      high: '#EF4444',
      medium: '#3B82F6',
      low: '#FBBF24',
      custom: '#8B5CF6',
      none: '#10B981',
    };
    return colors[priority] || colors.none;
  };

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color="#10B981" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.innerContainer}>
        <Text style={styles.title}>📅 Events & Webinars</Text>

        {events.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="calendar-outline" size={64} color="#D1D5DB" />
            <Text style={styles.noEvents}>No events available yet.</Text>
            <Text style={styles.subText}>Events, seminars, and workshops will appear here</Text>
          </View>
        ) : (
          <FlatList
            data={events}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingBottom: 20 }}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[
                  styles.eventCard,
                  { borderLeftColor: getPriorityColor(item.priority), borderLeftWidth: 4 },
                ]}
                onPress={() => openItem(item)}
                onLongPress={() => deleteEvent(item.id)}
              >
                <View style={styles.eventHeader}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.eventTitleRow}>
                      {item.fileType === 'pdf' ? (
                        <Ionicons name="document-text" size={20} color="#10B981" />
                      ) : (
                        <Ionicons name="calendar" size={20} color="#10B981" />
                      )}
                      <Text style={styles.eventTitle} numberOfLines={2} ellipsizeMode="tail">
                        {item.title}
                      </Text>
                    </View>

                    {item.text && item.fileType !== 'pdf' && (
                      <Text style={styles.eventDescription} numberOfLines={2}>
                        {item.text}
                      </Text>
                    )}

                    <View style={styles.eventFooter}>
                      <Text style={styles.dateText}>
                        {new Date(item.date).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </Text>
                      {item.offlineUri && (
                        <View style={styles.offlineBadge}>
                          <Ionicons name="cloud-done" size={12} color="#10B981" />
                          <Text style={styles.offlineText}>Offline</Text>
                        </View>
                      )}
                    </View>
                  </View>

                  <TouchableOpacity style={styles.openButton} onPress={() => openItem(item)}>
                    <Ionicons name="chevron-forward" size={20} color="#6B7280" />
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            )}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
    borderRadius: 20,
  },
  innerContainer: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 38,
    padding: 16,
    paddingHorizontal: 18,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    paddingBottom: 10,
    color: '#065F46',
    marginVertical: 15,
    marginLeft: 10,
  },
  eventCard: {
    backgroundColor: '#D1FAE5',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    marginBottom: 15,
  },
  eventHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  eventTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  eventTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
    marginLeft: 8,
    flex: 1,
  },
  eventDescription: {
    fontSize: 14,
    color: '#475569',
    marginTop: 4,
    lineHeight: 20,
  },
  eventFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  dateText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  offlineText: {
    fontSize: 10,
    color: '#10B981',
    marginLeft: 4,
    fontWeight: '600',
  },
  openButton: {
    padding: 8,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 60,
  },
  noEvents: {
    textAlign: 'center',
    marginTop: 16,
    color: '#6B7280',
    fontSize: 16,
    fontWeight: '600',
  },
  subText: {
    textAlign: 'center',
    marginTop: 8,
    color: '#9CA3AF',
    fontSize: 14,
  },
});
