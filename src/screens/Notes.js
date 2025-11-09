// notes.js
import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Linking,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { collection, query, where, getDocs, orderBy } from 'firebase/firestore';
import { database, auth } from '../config/firebase';
import { useFocusEffect } from '@react-navigation/native';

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

          const notesData = snapshot.docs.map((doc) => ({
            id: doc.id,
            name: doc.data().fileName,
            uri: doc.data().fileUrl,
            date: doc.data().createdAt?.toDate?.() || new Date(),
          }));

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

  const openPdf = async (uri) => {
    try {
      await Linking.openURL(uri);
    } catch (e) {
      console.log('Error opening PDF:', e);
    }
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
          <Text style={styles.noNotes}>No notes available yet.</Text>
        ) : (
          <FlatList
            data={notes}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.noteCard} onPress={() => openPdf(item.uri)}>
                <Ionicons name="document-text-outline" size={24} color="#2563EB" />
                <View style={{ paddingHorizontal: 10 }}>
                  <Text style={styles.noteName} numberOfLines={1} ellipsizeMode="tail">
                    {item.name}
                  </Text>
                  <Text style={styles.dateText}>{new Date(item.date).toLocaleString()}</Text>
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
    borderRadius: 20, // <-- Rounded edges for the whole screen
  },
  innerContainer: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 38, // <-- Rounded white area inside
    padding: 16,
    paddingHorizontal: 18,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
    gap: 6, // <-- Space between notes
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
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#BFDBFE',
    paddingVertical: 14,
    paddingLeft: 16,
    paddingRight: 20, // ✅ extra right padding for space at the end
    borderRadius: 16,
    marginBottom: 15,
  },

  noteName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
    flexShrink: 1, // ✅ keeps text inside available space
  },

  noteName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
  },
  dateText: {
    fontSize: 12,
    color: '#64748B',
  },
  noNotes: {
    textAlign: 'center',
    marginTop: 40,
    color: '#94A3B8',
  },
});
