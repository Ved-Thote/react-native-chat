import PropTypes from 'prop-types';
import { Ionicons } from '@expo/vector-icons';
import React, { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import {
  doc,
  where,
  query,
  setDoc,
  orderBy,
  deleteDoc,
  collection,
  onSnapshot,
} from 'firebase/firestore';
import {
  Text,
  View,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  ScrollView,
  BackHandler,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';

import { colors } from '../config/constants';
import ContactRow from '../components/ContactRow';
import { auth, database } from '../config/firebase';

const Chats = ({ setUnreadCount }) => {
  const navigation = useNavigation();
  const [chats, setChats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedItems, setSelectedItems] = useState([]);
  const [newMessages, setNewMessages] = useState({});

  // Handle Android back button
  useEffect(() => {
    if (Platform.OS === 'android') {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (selectedItems.length > 0) {
          setSelectedItems([]);
          return true;
        }
        return false;
      });
      return () => subscription.remove();
    }
    return () => {};
  }, [selectedItems.length]);

  // Load and sync chats + new messages
  useFocusEffect(
    useCallback(() => {
      let unsubscribe = () => {};
      const loadNewMessages = async () => {
        try {
          const storedMessages = await AsyncStorage.getItem('newMessages');
          const parsed = storedMessages ? JSON.parse(storedMessages) : {};
          setNewMessages(parsed);
          setUnreadCount(Object.values(parsed).reduce((total, num) => total + num, 0));
        } catch (error) {
          console.log('Error loading new messages from storage', error);
        }
      };

      const chatsRef = collection(database, 'chats');
      const q = query(
        chatsRef,
        where('users', 'array-contains', {
          email: auth?.currentUser?.email,
          name: auth?.currentUser?.displayName,
          deletedFromChat: false,
        }),
        orderBy('lastUpdated', 'desc')
      );

      unsubscribe = onSnapshot(q, (snapshot) => {
        setChats(snapshot.docs);
        setLoading(false);
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'modified') {
            const chatId = change.doc.id;
            const { messages } = change.doc.data();
            if (Array.isArray(messages) && messages.length > 0) {
              const firstMessage = messages[0];
              if (firstMessage.user && firstMessage.user._id !== auth?.currentUser?.email) {
                setNewMessages((prev) => {
                  const updated = { ...prev, [chatId]: (prev[chatId] || 0) + 1 };
                  AsyncStorage.setItem('newMessages', JSON.stringify(updated));
                  setUnreadCount(Object.values(updated).reduce((total, num) => total + num, 0));
                  return updated;
                });
              }
            }
          }
        });
      });

      loadNewMessages();
      return () => {
        if (unsubscribe) unsubscribe();
      };
    }, [setUnreadCount])
  );

  const getChatName = useCallback((chat) => {
    const { users, groupName } = chat.data();
    const currentUser = auth?.currentUser;
    if (groupName) return groupName;
    if (Array.isArray(users) && users.length === 2) {
      if (currentUser?.displayName) {
        return users[0].name === currentUser.displayName ? users[1].name : users[0].name;
      }
      if (currentUser?.email) {
        return users[0].email === currentUser.email ? users[1].email : users[0].email;
      }
    }
    return '~ No Name or Email ~';
  }, []);

  const handleChatPress = async (chat) => {
    const chatId = chat.id;
    if (selectedItems.length) {
      selectItems(chat);
      return;
    }
    setNewMessages((prev) => {
      const updated = { ...prev, [chatId]: 0 };
      AsyncStorage.setItem('newMessages', JSON.stringify(updated));
      setUnreadCount(Object.values(updated).reduce((total, num) => total + num, 0));
      return updated;
    });
    navigation.navigate('Chat', { id: chatId, chatName: getChatName(chat) });
  };

  const handleChatLongPress = (chat) => selectItems(chat);

  const selectItems = (chat) => {
    setSelectedItems((prev) =>
      prev.includes(chat.id) ? prev.filter((id) => id !== chat.id) : [...prev, chat.id]
    );
  };

  const getSelected = (chat) => selectedItems.includes(chat.id);

  const deSelectItems = useCallback(() => setSelectedItems([]), []);

  const handleFabPress = () => navigation.navigate('Users');

  const handleDeleteChat = useCallback(() => {
    Alert.alert(
      selectedItems.length > 1 ? 'Delete selected chats?' : 'Delete this chat?',
      'Messages will be removed from this device.',
      [
        {
          text: 'Delete chat',
          style: 'destructive',
          onPress: async () => {
            const deletePromises = selectedItems.map((chatId) => {
              const chat = chats.find((c) => c.id === chatId);
              if (!chat) return Promise.resolve();
              const updatedUsers = chat
                .data()
                .users.map((user) =>
                  user.email === auth?.currentUser?.email
                    ? { ...user, deletedFromChat: true }
                    : user
                );
              return setDoc(
                doc(database, 'chats', chatId),
                { users: updatedUsers },
                { merge: true }
              ).then(() => {
                const deletedCount = updatedUsers.filter((u) => u.deletedFromChat).length;
                if (deletedCount === updatedUsers.length) {
                  return deleteDoc(doc(database, 'chats', chatId));
                }
                return Promise.resolve();
              });
            });
            Promise.all(deletePromises).then(() => {
              deSelectItems();
            });
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ],
      { cancelable: true }
    );
  }, [selectedItems, chats, deSelectItems]);

  useEffect(() => {
    navigation.setOptions({
      headerRight:
        selectedItems.length > 0
          ? () => (
              <TouchableOpacity style={styles.trashBin} onPress={handleDeleteChat}>
                <Ionicons name="trash" size={24} color={colors.teal} />
              </TouchableOpacity>
            )
          : undefined,
      headerLeft:
        selectedItems.length > 0
          ? () => <Text style={styles.itemCount}>{selectedItems.length}</Text>
          : undefined,
    });
  }, [selectedItems, navigation, handleDeleteChat]);

  const getSubtitle = useCallback((chat) => {
    const { messages } = chat.data();
    if (!messages || messages.length === 0) return 'No messages yet';
    const message = messages[0];
    const isCurrentUser = auth?.currentUser?.email === message.user._id;
    const userName = isCurrentUser ? 'You' : (message.user.name || '').split(' ')[0];
    let messageText = '';
    if (message.image) messageText = 'sent an image';
    else if (message.text.length > 20) messageText = `${message.text.substring(0, 20)}...`;
    else messageText = message.text;
    return `${userName}: ${messageText}`;
  }, []);

  const getSubtitle2 = useCallback((chat) => {
    const { lastUpdated } = chat.data();
    if (!lastUpdated) return '';
    const options = { year: '2-digit', month: 'numeric', day: 'numeric' };
    return new Date(lastUpdated).toLocaleDateString(undefined, options);
  }, []);

  return (
    <Pressable style={styles.container} onPress={deSelectItems}>
      {loading ? (
        <ActivityIndicator size="large" color={colors.teal} style={styles.loadingContainer} />
      ) : (
        <View style={styles.chatWrapper}>
          {/* Header row with title and delete button */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginHorizontal: 25,
              marginVertical: 15,
            }}
          >
            <Text
              style={{
                fontSize: 22,
                fontWeight: '800',
                color: '#0d0c0cff',
              }}
            >
              Recent Chats
            </Text>

            {selectedItems.length > 0 && (
              <TouchableOpacity
                onPress={handleDeleteChat}
                style={{
                  paddingRight: 5,
                  paddingVertical: 4,
                }}
              >
                <Ionicons name="trash" size={22} color="#ff4d4d" />
              </TouchableOpacity>
            )}
          </View>

          <ScrollView contentContainerStyle={{ paddingBottom: 80, paddingHorizontal: 23 }}>
            {chats.length === 0 ? (
              <View style={styles.blankContainer}>
                <Text style={styles.textContainer}>No conversations yet</Text>
              </View>
            ) : (
              chats.map((chat) => (
                <ContactRow
                  key={chat.id}
                  style={getSelected(chat) ? styles.selectedContactRow : undefined}
                  name={getChatName(chat)}
                  subtitle={getSubtitle(chat)}
                  subtitle2={getSubtitle2(chat)}
                  onPress={() => handleChatPress(chat)}
                  onLongPress={() => handleChatLongPress(chat)}
                  selected={getSelected(chat)}
                  showForwardIcon={false}
                  newMessageCount={newMessages[chat.id] || 0}
                />
              ))
            )}
            <View style={styles.blankContainer}>
              <Text style={{ fontSize: 12, margin: 15, color: '#888' }}>
                {' '}
                {'\n'}
                As this application is in development phase {'\n'} {'\n'}
                <Ionicons name="lock-open" size={12} style={{ color: '#565656' }} /> Your personal
                messages are not <Text style={{ color: colors.teal }}>end-to-end encrypted</Text>
              </Text>
            </View>
          </ScrollView>
        </View>
      )}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F0F0F', // background under rounded white area
  },
  chatWrapper: {
    flex: 1,
    backgroundColor: '#F7F6F3',
    borderTopLeftRadius: 38,
    borderTopRightRadius: 38,
    paddingTop: 10,
    paddingLeft: 3,
    paddingRight: 3,
  },
  blankContainer: {},
  fab: {
    bottom: 25,
    position: 'absolute',
    right: 25,
  },
  fabContainer: {
    alignItems: 'center',
    backgroundColor: '#ff9f1c',
    borderRadius: 28,
    height: 56,
    justifyContent: 'center',
    width: 56,
    shadowColor: '#ff9f1c',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 5,
  },
  itemCount: {
    color: colors.teal,
    fontSize: 18,
    fontWeight: '400',
    left: 100,
  },
  loadingContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  selectedContactRow: {
    backgroundColor: '#f1f1f1',
  },
  textContainer: {
    fontSize: 16,
    color: '#555',
  },
  trashBin: {
    color: colors.teal,
    right: 12,
  },
});

Chats.propTypes = {
  setUnreadCount: PropTypes.func,
};

export default Chats;
