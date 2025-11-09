import React, { useEffect, useState } from 'react';
import { View, FlatList, Text, Image, StyleSheet } from 'react-native';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { database, auth } from '../config/firebase';

export default function Notices() {
  const [notices, setNotices] = useState([]);

  useEffect(() => {
    const ownerEmail = auth?.currentUser?.email;
    const q = query(collection(database, 'notices'), where('owner', '==', ownerEmail));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      setNotices(data);
    });

    return () => unsubscribe();
  }, []);

  const renderItem = ({ item }) => (
    <View style={styles.noticeItem}>
      {item.fileType === 'image' && <Image source={{ uri: item.fileUrl }} style={styles.image} />}
      <Text style={styles.category}>{item.category}</Text>
      <Text style={styles.name}>{item.fileName}</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={notices}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListEmptyComponent={
          <Text style={{ textAlign: 'center', marginTop: 20 }}>No notices yet</Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  noticeItem: { padding: 10, borderBottomWidth: 1, borderColor: '#eee' },
  image: { width: '100%', height: 200, borderRadius: 12, marginBottom: 6 },
  category: { fontWeight: 'bold', fontSize: 16, color: '#1E40AF' },
  name: { fontSize: 14, color: '#111' },
});
