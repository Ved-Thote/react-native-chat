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

export default function Notes() {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      const fetchNotes = async () => {
        try {
          if (!auth.currentUser) return;

          const notesRef = collection(database, 'notes');
          const q = query(
            notesRef,
            where('owner', '==', auth.currentUser.email),
            orderBy('createdAt', 'desc')
          );

          const snapshot = await getDocs(q);

          const notesData = snapshot.docs.map((doc) => {
            const data = doc.data();
            return {
              id: doc.id,
              name: data.fileName || data.title || 'Untitled',
              title: data.title,
              uri: data.fileUrl,
              offlineUri: data.offlineUri, // Offline stored URI
              text: data.text,
              fileType: data.fileType,
              date: data.createdAt?.toDate?.() || new Date(),
              category: data.category || 'notes', // 'notes' or 'assignments'
              priority: data.priority || 'none',
            };
          });

          setNotes(notesData);
        } catch (error) {
          console.error('Failed to load notes from Firestore:', error);
        } finally {
          setLoading(false);
        }
      };

      fetchNotes();
    }, [])
  );

  const openPdf = async (item) => {
    try {
      // Try offline URI first (faster and works offline)
      if (item.offlineUri) {
        console.log('[Notes] Trying offline URI:', item.offlineUri);
        const fileInfo = await FileSystem.getInfoAsync(item.offlineUri);

        if (fileInfo.exists) {
          console.log('[Notes] File exists offline, opening...');
          const canShare = await Sharing.isAvailableAsync();
          if (canShare) {
            await Sharing.shareAsync(item.offlineUri);
            return;
          }
        } else {
          console.log('[Notes] Offline file does not exist');
        }
      }

      // Fallback to online URL
      if (item.uri) {
        console.log('[Notes] Opening online URL:', item.uri);
        await Linking.openURL(item.uri);
      } else if (item.text) {
        Alert.alert('Content', item.text);
      } else {
        Alert.alert('No file available');
      }
    } catch (e) {
      console.log('Error opening PDF:', e);
      Alert.alert('Error', 'Could not open file');
    }
  };

  const deleteNote = async (noteId) => {
    Alert.alert('Delete Note', 'Are you sure you want to delete this note?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            // Delete from Firestore
            await deleteDoc(doc(database, 'notes', noteId));

            // Update local state
            setNotes((prev) => prev.filter((note) => note.id !== noteId));

            Alert.alert('Success', 'Note deleted');
          } catch (err) {
            console.log('Delete error:', err);
            Alert.alert('Error', 'Could not delete note');
          }
        },
      },
    ]);
  };

  const getCategoryIcon = (category) => {
    return category === 'assignments' ? 'checkbox-outline' : 'document-text-outline';
  };

  const getCategoryBadge = (category) => {
    if (category === 'assignments') {
      return (
        <View style={styles.assignmentBadge}>
          <Ionicons name="checkbox" size={12} color="#3B82F6" />
          <Text style={styles.assignmentText}>Assignment</Text>
        </View>
      );
    }
    return null;
  };

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color="#2563EB" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.innerContainer}>
        <Text style={styles.title}>📘 Notes & Assignments</Text>

        {notes.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="book-outline" size={64} color="#D1D5DB" />
            <Text style={styles.noNotes}>No notes available yet.</Text>
            <Text style={styles.subText}>Study materials and assignments will appear here</Text>
          </View>
        ) : (
          <FlatList
            data={notes}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingBottom: 20 }}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.noteCard}
                onPress={() => openPdf(item)}
                onLongPress={() => deleteNote(item.id)}
              >
                <View style={styles.noteHeader}>
                  <Ionicons name={getCategoryIcon(item.category)} size={24} color="#2563EB" />
                  <View style={styles.noteContent}>
                    <Text style={styles.noteName} numberOfLines={2} ellipsizeMode="tail">
                      {item.name}
                    </Text>
                    {item.text && item.fileType !== 'pdf' && (
                      <Text style={styles.noteText} numberOfLines={1}>
                        {item.text}
                      </Text>
                    )}
                    <View style={styles.noteFooter}>
                      <Text style={styles.dateText}>
                        {new Date(item.date).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </Text>
                      <View style={styles.badges}>
                        {getCategoryBadge(item.category)}
                        {item.offlineUri && (
                          <View style={styles.offlineBadge}>
                            <Ionicons name="cloud-done" size={12} color="#2563EB" />
                            <Text style={styles.offlineText}>Offline</Text>
                          </View>
                        )}
                      </View>
                    </View>
                  </View>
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
    color: '#1E3A8A',
    marginVertical: 15,
    marginLeft: 10,
  },
  noteCard: {
    backgroundColor: '#BFDBFE',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    marginBottom: 15,
  },
  noteHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  noteContent: {
    flex: 1,
    marginLeft: 12,
  },
  noteName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 4,
  },
  noteText: {
    fontSize: 13,
    color: '#475569',
    marginTop: 2,
  },
  noteFooter: {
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
  badges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  assignmentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  assignmentText: {
    fontSize: 10,
    color: '#3B82F6',
    marginLeft: 4,
    fontWeight: '600',
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  offlineText: {
    fontSize: 10,
    color: '#2563EB',
    marginLeft: 4,
    fontWeight: '600',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 60,
  },
  noNotes: {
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
