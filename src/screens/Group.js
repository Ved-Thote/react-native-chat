import { Ionicons } from '@expo/vector-icons';
import React, { useState, useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';
import { doc, query, setDoc, orderBy, collection, onSnapshot } from 'firebase/firestore';
import {
  Text,
  View,
  Modal,
  TextInput,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';

import ContactRow from '../components/ContactRow';
import { auth, database } from '../config/firebase';

const Group = () => {
  const navigation = useNavigation();
  const [selectedItems, setSelectedItems] = useState([]);
  const [users, setUsers] = useState([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [groupName, setGroupName] = useState('');

  useEffect(() => {
    const collectionUserRef = collection(database, 'users');
    const q = query(collectionUserRef, orderBy('name', 'asc'));
    const unsubscribe = onSnapshot(q, (snapshot) => setUsers(snapshot.docs));
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    navigation.setOptions({
      headerStyle: { backgroundColor: '#1a1a1a' },
      headerTintColor: '#fff',
      headerRight: () =>
        selectedItems.length > 0 && <Text style={styles.itemCount}>{selectedItems.length}</Text>,
    });
  }, [navigation, selectedItems]);

  const handleName = (user) => {
    const name = user.data().name || '';
    const email = user.data().email || '~ No Name ~';
    return email === auth?.currentUser?.email ? `${name} *(You)` : name || email;
  };

  const handleSubtitle = (user) =>
    user.data().email === auth?.currentUser?.email ? 'Message yourself' : 'Tap to select';

  const toggleSelect = (user) => {
    setSelectedItems((prev) =>
      prev.includes(user.id) ? prev.filter((id) => id !== user.id) : [...prev, user.id]
    );
  };

  const handleCreateGroup = () => {
    if (!groupName.trim()) return alert('Group name cannot be empty');

    const usersToAdd = users
      .filter((user) => selectedItems.includes(user.id))
      .map((user) => ({
        email: user.data().email,
        name: user.data().name,
        deletedFromChat: false,
      }));

    usersToAdd.unshift({
      email: auth?.currentUser?.email,
      name: auth?.currentUser?.displayName,
      deletedFromChat: false,
    });

    const newRef = doc(collection(database, 'chats'));
    setDoc(newRef, {
      lastUpdated: Date.now(),
      users: usersToAdd,
      messages: [],
      groupName,
      groupAdmins: [auth?.currentUser?.email],
    }).then(() => {
      navigation.navigate('Chat', { id: newRef.id, chatName: groupName });
      setSelectedItems([]);
      setModalVisible(false);
      setGroupName('');
    });
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContainer}>
        {/* Users List */}
        {users.length === 0 ? (
          <View style={styles.blankContainer}>
            <Text style={styles.blankText}>No registered users yet</Text>
          </View>
        ) : (
          <View style={styles.topCanvas}>
            {users.map(
              (user) =>
                user.data().email !== auth?.currentUser?.email && (
                  <ContactRow
                    key={user.id}
                    style={[
                      styles.contactRow,
                      selectedItems.includes(user.id) && styles.selectedContactRow,
                    ]}
                    name={handleName(user)}
                    subtitle={handleSubtitle(user)}
                    onPress={() => toggleSelect(user)}
                    selected={selectedItems.includes(user.id)}
                    showForwardIcon={false}
                  />
                )
            )}
          </View>
        )}
      </ScrollView>

      {/* FAB */}
      {selectedItems.length > 0 && (
        <TouchableOpacity style={styles.fab} onPress={() => setModalVisible(true)}>
          <View style={styles.fabContainer}>
            <Ionicons name="arrow-forward-outline" size={26} color="#fff" />
          </View>
        </TouchableOpacity>
      )}

      {/* Modal */}
      <Modal
        animationType="slide"
        transparent
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalView}>
            <Text style={styles.modalText}>Enter Group Name</Text>
            <TextInput
              style={styles.input}
              onChangeText={setGroupName}
              value={groupName}
              placeholder="Group Name"
              placeholderTextColor="#999"
              onSubmitEditing={handleCreateGroup}
            />
            <TouchableOpacity style={styles.createBtn} onPress={handleCreateGroup}>
              <Text style={styles.createBtnText}>Create</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#121212',
  },
  scrollContainer: {
    padding: 16,
    paddingBottom: 80,
  },
  topCanvas: {
    backgroundColor: '#f5f5f5',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingVertical: 20,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 5,
  },
  contactRow: {
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    borderRadius: 12,
    marginBottom: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  selectedContactRow: {
    backgroundColor: '#d4c2f2', // Soft pastel purple highlight
  },
  blankContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    marginTop: 40,
  },
  blankText: {
    color: '#888',
    fontSize: 16,
  },
  fab: {
    position: 'absolute',
    bottom: 20,
    right: 20,
  },
  fabContainer: {
    backgroundColor: '#6A5ACD', // muted purple
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
    shadowColor: '#6A5ACD',
    shadowOpacity: 0.5,
    shadowRadius: 10,
  },
  itemCount: {
    color: '#6A5ACD',
    fontSize: 18,
    marginRight: 12,
    fontWeight: '500',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalView: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 25,
    width: '85%',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 15,
    elevation: 10,
  },
  modalText: {
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 15,
    color: '#121212',
  },
  input: {
    borderColor: '#ccc',
    borderWidth: 1,
    borderRadius: 8,
    height: 45,
    paddingHorizontal: 10,
    marginBottom: 20,
    color: '#121212',
  },
  createBtn: {
    backgroundColor: '#6A5ACD',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  createBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
  },
});

export default Group;
