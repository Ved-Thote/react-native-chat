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
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export default function Notices() {
  const [notices, setNotices] = useState([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      const fetchNotices = async () => {
        try {
          if (!auth.currentUser) return;

          const noticesRef = collection(database, 'notices');
          const q = query(
            noticesRef,
            where('owner', '==', auth.currentUser.email),
            orderBy('createdAt', 'desc')
          );

          const snapshot = await getDocs(q);

          const noticesData = snapshot.docs.map((doc) => ({
            id: doc.id,
            title: doc.data().title || doc.data().fileName || 'Untitled Notice',
            fileName: doc.data().fileName,
            text: doc.data().text,
            uri: doc.data().fileUrl,
            offlineUri: doc.data().offlineUri,
            fileType: doc.data().fileType,
            date: doc.data().createdAt?.toDate?.() || new Date(),
            priority: doc.data().priority || 'none',
          }));

          setNotices(noticesData);
        } catch (error) {
          console.error('Failed to load notices:', error);
        } finally {
          setLoading(false);
        }
      };

      fetchNotices();
    }, [])
  );

  const openNotice = async (item) => {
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

      // Fallback to online
      if (item.uri) {
        await Linking.openURL(item.uri);
      } else if (item.text) {
        Alert.alert('Notice Details', item.text);
      }
    } catch (e) {
      console.log('Error opening notice:', e);
      Alert.alert('Error', 'Could not open notice');
    }
  };

  const deleteNotice = async (noticeId) => {
    Alert.alert('Delete Notice', 'Are you sure you want to delete this notice?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteDoc(doc(database, 'notices', noticeId));
            setNotices((prev) => prev.filter((n) => n.id !== noticeId));
            Alert.alert('Success', 'Notice deleted');
          } catch (err) {
            console.log('Delete error:', err);
            Alert.alert('Error', 'Could not delete notice');
          }
        },
      },
    ]);
  };

  const getPriorityColor = (priority) => {
    const colors = {
      urgent: '#DC2626',
      high: '#F97316',
      medium: '#3B82F6',
      low: '#FBBF24',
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
        <Text style={styles.title}>📢 Notices & Announcements</Text>

        {notices.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="megaphone-outline" size={64} color="#D1D5DB" />
            <Text style={styles.noNotices}>No notices posted yet.</Text>
            <Text style={styles.subText}>
              Important notices and announcements will appear here.
            </Text>
          </View>
        ) : (
          <FlatList
            data={notices}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingBottom: 20 }}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[
                  styles.noticeCard,
                  { borderLeftColor: getPriorityColor(item.priority), borderLeftWidth: 4 },
                ]}
                onPress={() => openNotice(item)}
                onLongPress={() => deleteNotice(item.id)}
              >
                <View style={styles.noticeHeader}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.noticeTitleRow}>
                      {item.fileType === 'pdf' ? (
                        <Ionicons name="document-text" size={20} color="#10B981" />
                      ) : (
                        <Ionicons name="megaphone" size={20} color="#10B981" />
                      )}
                      <Text style={styles.noticeTitle} numberOfLines={2} ellipsizeMode="tail">
                        {item.title}
                      </Text>
                    </View>

                    {item.text && item.fileType !== 'pdf' && (
                      <Text style={styles.noticeDescription} numberOfLines={2}>
                        {item.text}
                      </Text>
                    )}

                    <View style={styles.noticeFooter}>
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

                  <TouchableOpacity style={styles.openButton} onPress={() => openNotice(item)}>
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
    color: '#064E3B',
    marginVertical: 15,
    marginLeft: 10,
  },
  noticeCard: {
    backgroundColor: '#ECFDF5',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    marginBottom: 15,
  },
  noticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  noticeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  noticeTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
    marginLeft: 8,
    flex: 1,
  },
  noticeDescription: {
    fontSize: 14,
    color: '#475569',
    marginTop: 4,
    lineHeight: 20,
  },
  noticeFooter: {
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
    backgroundColor: '#D1FAE5',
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
  noNotices: {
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
