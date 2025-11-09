import PropTypes from 'prop-types';
import uuid from 'react-native-uuid';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import EmojiModal from 'react-native-emoji-modal';
import React, { useState, useEffect, useCallback } from 'react';
import {
  doc,
  setDoc,
  getDoc,
  onSnapshot,
  updateDoc,
  collection,
  addDoc,
  serverTimestamp,
  query,
  where,
  getDocs,
} from 'firebase/firestore';
import { Send, Bubble, GiftedChat, InputToolbar } from 'react-native-gifted-chat';
import {
  View,
  Text,
  Keyboard,
  StyleSheet,
  BackHandler,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../config/constants';
import { auth, database } from '../config/firebase';
import { supabase } from '../config/supabase'; // <- new

/* ----------------------
  Small helper utilities
   ---------------------- */
const makeSupabasePath = (chatId, fileName) => `${chatId}/${uuid.v4()}_${fileName}`;
const contentType = 'application/pdf';

const normalizeFilename = (name = '') => name.toString();
const containsUNIT = (name = '') => normalizeFilename(name).toUpperCase().includes('UNIT');
const containsAssignment = (name = '') =>
  normalizeFilename(name).toLowerCase().includes('assignment');

const extractTitleWithoutPdf = (fileName = '') => {
  return fileName.replace(/\.pdf$/i, '').trim();
};

const saveAssignmentTodo = async (fileName, fileUrl, chatId) => {
  try {
    const todoTitle = extractTitleWithoutPdf(fileName);
    const owner = auth?.currentUser?.email;

    if (!owner) return;

    // Check if todo already exists (avoid duplicates)
    const todosQ = query(
      collection(database, 'todos'),
      where('owner', '==', owner),
      where('title', '==', todoTitle)
    );
    const snap = await getDocs(todosQ);
    if (!snap.empty) {
      console.log(`[Todo] "${todoTitle}" already exists, skipping.`);
      return;
    }

    await addDoc(collection(database, 'todos'), {
      owner,
      title: todoTitle,
      fileUrl: fileUrl || '',
      fromChatId: chatId,
      completed: false,
      createdAt: serverTimestamp(),
    });

    console.log(`[Todo] Added new assignment todo: ${todoTitle}`);
  } catch (err) {
    console.log('[saveAssignmentTodo] Error:', err);
  }
};

const uploadFileRN = async (uri, bucketPath, contentType) => {
  try {
    console.log('[uploadFileRN] Starting upload for:', bucketPath);

    const fileName = bucketPath.split('/').pop();
    const type = contentType || 'application/pdf';

    // Prepare FormData
    const formData = new FormData();
    formData.append('file', {
      uri,
      name: fileName,
      type,
    });

    // Use Supabase client
    const { data, error } = await supabase.storage
      .from('chat-files')
      .upload(bucketPath, formData, { contentType, upsert: true });

    if (error) {
      console.log('[uploadFileRN] Supabase upload error:', error);
      return { error };
    }

    const { data: publicData } = supabase.storage.from('chat-files').getPublicUrl(bucketPath);
    console.log('[uploadFileRN] Upload success! Public URL:', publicData.publicUrl);

    return { publicUrl: publicData.publicUrl };
  } catch (err) {
    console.log('[uploadFileRN] Catch error:', err);
    return { error: err };
  }
};

/* ----------------------
  Loading components
   ---------------------- */
const RenderLoadingUpload = () => (
  <View style={styles.loadingContainerUpload}>
    <ActivityIndicator size="large" color={colors.teal} />
  </View>
);

const RenderLoading = () => (
  <View style={styles.loadingContainer}>
    <ActivityIndicator size="large" color={colors.teal} />
  </View>
);

/* ----------------------
  Custom bubble (keeps your UI)
   ---------------------- */
const RenderBubble = (props) => {
  const { currentMessage } = props;
  const isUser = currentMessage.user._id === auth?.currentUser?.email;

  const priorityColors = {
    high: '#EF4444',
    medium: '#3B82F6',
    low: '#FBBF24',
    custom: '#8B5CF6',
    none: 'transparent',
  };

  const renderMessageText = (message) => (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', flexWrap: 'wrap' }}>
      <Text style={[styles.messageText, { flexShrink: 1 }]}>{message.text}</Text>
      <Text style={styles.inlineTimeText}>
        {new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </Text>
    </View>
  );

  const priority = currentMessage.priority || 'none';
  const borderColor = priorityColors[priority];

  const isPdf = currentMessage.fileType === 'pdf' && currentMessage.fileName;

  const handleOpenAttachment = async (message) => {
    try {
      if (!message.fileUrl) {
        Alert.alert('No file available');
        return;
      }

      // For web, open URL in new tab
      if (Platform.OS === 'web') {
        window.open(message.fileUrl, '_blank');
        return;
      }

      // Mobile: download to cache then share/open
      const ext =
        message.fileName?.split('.').pop() || (message.fileType === 'pdf' ? 'pdf' : 'bin');
      const path = `${FileSystem.cacheDirectory}${message._id || uuid.v4()}.${ext}`;

      // Download only if not already present
      try {
        const info = await FileSystem.getInfoAsync(path);
        if (!info.exists) {
          await FileSystem.downloadAsync(message.fileUrl, path);
        }
      } catch (e) {
        // try download anyway
        await FileSystem.downloadAsync(message.fileUrl, path);
      }

      const can = await Sharing.isAvailableAsync();
      if (can) {
        await Sharing.shareAsync(path);
      } else {
        await Linking.openURL(message.fileUrl);
      }
    } catch (err) {
      console.log('open attachment err', err);
      Alert.alert('Error opening file');
    }
  };

  return (
    <View style={[styles.messageRow, isUser ? styles.rightMessage : styles.leftMessage]}>
      <View
        style={[
          styles.bubble,
          isUser ? styles.userBubble : styles.otherBubble,
          priority !== 'none' && { borderLeftColor: borderColor, borderLeftWidth: 3 },
        ]}
      >
        {priority === 'high' && (
          <View style={styles.pinRow}>
            <Ionicons name="pin" size={11} color={borderColor} />
            <Text style={[styles.pinLabel, { color: borderColor }]}>PINNED</Text>
          </View>
        )}

        <Bubble
          {...props}
          wrapperStyle={{
            left: { backgroundColor: 'transparent' },
            right: { backgroundColor: 'transparent' },
          }}
          renderMessageText={() => renderMessageText(currentMessage)}
          renderTicks={() => null} // removes the ✓ sent/received ticks
          renderTime={() => null}
          textStyle={{
            left: styles.messageText,
            right: styles.messageText,
          }}
        />

        {isPdf && (
          <TouchableOpacity
            onPress={() => handleOpenAttachment(currentMessage)}
            style={styles.pdfAttachment}
          >
            <Ionicons name="document-text-outline" size={18} color={borderColor || '#111'} />
            <Text style={[styles.pdfText, { color: borderColor || '#111' }]} numberOfLines={1}>
              {currentMessage.fileName}
            </Text>
          </TouchableOpacity>
        )}

        {priority !== 'none' && priority !== 'high' && (
          <Text style={[styles.priorityText, { color: borderColor }]}>
            {priority.toUpperCase()}
          </Text>
        )}
      </View>
    </View>
  );
};

/* ----------------------
  Attach / Actions UI
   ---------------------- */
const RenderAttach = (props) => (
  <TouchableOpacity {...props} style={styles.addImageIcon}>
    <Ionicons name="attach-outline" size={28} color={colors.teal} />
  </TouchableOpacity>
);

const RenderActions = (handleEmojiPanel) => (
  <TouchableOpacity style={styles.emojiIcon} onPress={handleEmojiPanel}>
    <Ionicons name="happy-outline" size={28} color={colors.teal} />
  </TouchableOpacity>
);

const RenderInputToolbar = (props, handleEmojiPanel) => (
  <View style={styles.inputWrapper}>
    <InputToolbar
      {...props}
      renderActions={() => RenderActions(handleEmojiPanel)}
      containerStyle={styles.inputToolbar}
    />
    <Send {...props}>
      <View style={styles.sendIconContainer}>
        <Ionicons name="send" size={20} color="white" />
      </View>
    </Send>
  </View>
);

/* ----------------------
  Chat component
   ---------------------- */
function Chat({ route }) {
  const [messages, setMessages] = useState([]);
  const [pinnedMessages, setPinnedMessages] = useState([]);
  const [modal, setModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedPriority, setSelectedPriority] = useState('none');
  const [customTime, setCustomTime] = useState('');

  useEffect(() => {
    const unsubscribe = onSnapshot(doc(database, 'chats', route.params.id), async (document) => {
      if (document.exists()) {
        const raw = document.data().messages || [];

        // Normalize timestamps and handle UNIT-pdfs: for current user, move them to notes and don't show in chat
        const processed = [];
        for (const message of raw) {
          let createdAt = message.createdAt;
          if (createdAt && createdAt.toDate) createdAt = createdAt.toDate();

          const isUnitPdf =
            message.fileType === 'pdf' &&
            message.fileName &&
            message.fileName.toUpperCase().includes('UNIT');
          const ownerEmail = auth.currentUser.email;

          // Save assignments to todos for both sender and receiver
          if (message.fileType === 'pdf' && containsAssignment(message.fileName)) {
            await saveAssignmentTodo(message.fileName, message.fileUrl, route.params.id);
          }

          // Hide UNIT PDFs for sender
          if (isUnitPdf && message.user._id === ownerEmail) {
            // Save to Notes if not already present (optional safety)
            try {
              const notesQ = query(
                collection(database, 'notes'),
                where('owner', '==', ownerEmail),
                where('fileUrl', '==', message.fileUrl || '')
              );
              const snap = await getDocs(notesQ);
              if (snap.empty) {
                await addDoc(collection(database, 'notes'), {
                  owner: ownerEmail,
                  fileName: message.fileName,
                  fileType: 'pdf',
                  fileUrl: message.fileUrl || '',
                  createdAt: serverTimestamp(),
                  originalChatId: route.params.id,
                  priority: message.priority || 'none',
                });
              }
            } catch (err) {
              console.log('Error saving UNIT PDF to sender notes:', err);
            }
            // Do NOT push to `processed` => hides it in sender chat
            continue;
          }

          processed.push({
            ...message,
            createdAt,
            image: message.image ?? '',
            priority: message.priority || 'none',
          });
        }

        const currentUser = auth.currentUser.email;
        for (const message of processed) {
          const isUnitPdf =
            message.fileType === 'pdf' &&
            message.fileName &&
            message.fileName.toUpperCase().includes('UNIT');
          const isReceived = message.user._id !== currentUser;

          if (isUnitPdf && isReceived && !message.received) {
            try {
              // Add to Notes
              const notesQ = query(
                collection(database, 'notes'),
                where('owner', '==', currentUser),
                where('fileUrl', '==', message.fileUrl)
              );
              const snap = await getDocs(notesQ);
              if (snap.empty) {
                await addDoc(collection(database, 'notes'), {
                  owner: currentUser,
                  fileName: message.fileName,
                  fileType: 'pdf',
                  fileUrl: message.fileUrl || '',
                  createdAt: serverTimestamp(),
                  originalChatId: route.params.id,
                  priority: message.priority || 'none',
                });
                console.log('[Chat snapshot] UNIT PDF saved to receiver notes:', message.fileName);
              }

              // Mark message as read for receiver
              const chatDocRef = doc(database, 'chats', route.params.id);
              const chatSnap = await getDoc(chatDocRef);
              const chatData = chatSnap.data() || {};
              const updatedMessages = (chatData.messages || []).map((m) =>
                m._id === message._id ? { ...m, received: true } : m
              );
              await updateDoc(chatDocRef, { messages: updatedMessages });
            } catch (err) {
              console.log('Error saving UNIT PDF to receiver notes:', err);
            }
          }
        }

        const pinned = processed.filter((m) => m.priority === 'high' && m.pinned);
        const normal = processed.filter((m) => m.priority !== 'high' || !m.pinned);

        setPinnedMessages(pinned);
        setMessages(normal);
      }
    });

    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      Keyboard.dismiss();
      if (modal) {
        setModal(false);
        return true;
      }
      return false;
    });

    const keyboardDidShowListener = Keyboard.addListener('keyboardDidShow', () => {
      if (modal) setModal(false);
    });

    const interval = setInterval(() => autoDeleteMessages(), 5000);

    return () => {
      unsubscribe();
      backHandler.remove();
      keyboardDidShowListener.remove();
      clearInterval(interval);
    };
  }, [route.params.id, modal]);

  /* Auto-delete same as original */
  const autoDeleteMessages = async () => {
    try {
      const chatDocRef = doc(database, 'chats', route.params.id);
      const chatDocSnap = await getDoc(chatDocRef);
      if (!chatDocSnap.exists()) return;
      const chatData = chatDocSnap.data();

      const filtered = (chatData.messages || []).filter((msg) => {
        if (!msg.createdAt) return true;
        const created = msg.createdAt.toDate
          ? msg.createdAt.toDate().getTime()
          : msg.createdAt.getTime();
        const elapsed = (Date.now() - created) / 1000;
        if (msg.priority === 'low' && elapsed >= 10) return false;
        if (msg.priority === 'medium' && elapsed >= 86400) return false;
        if (msg.priority === 'custom' && msg.deleteAfter && elapsed >= msg.deleteAfter)
          return false;
        return true;
      });

      if (filtered.length !== (chatData.messages || []).length) {
        await updateDoc(chatDocRef, { messages: filtered });
      }
    } catch (err) {
      console.log('autoDelete err', err);
    }
  };

  const sendMessageToChat = async (messageObj) => {
    const chatDocRef = doc(database, 'chats', route.params.id);
    const chatDocSnap = await getDoc(chatDocRef);
    const chatData = chatDocSnap.exists() ? chatDocSnap.data() : {};
    const data =
      (chatData?.messages || []).map((message) => {
        if (message.createdAt && message.createdAt.toDate) {
          return { ...message, createdAt: message.createdAt.toDate() };
        }
        return message;
      }) || [];

    const updatedMessages = GiftedChat.append(data, [messageObj]);
    await setDoc(
      chatDocRef,
      {
        messages: updatedMessages,
        lastUpdated: Date.now(),
      },
      { merge: true }
    );
  };

  /* onSend: text or prepared message object
     Note: We only call sendMessageToChat when we want the message visible for all.
  */
  const onSend = useCallback(
    async (m = []) => {
      try {
        const base = m[0];
        const messageToSend = {
          ...base,
          _id: base._id || uuid.v4(),
          sent: true,
          received: false,
          priority: selectedPriority,
          deleteAfter: selectedPriority === 'custom' ? parseInt(customTime) || null : null,
          createdAt: new Date(),
          pinned: selectedPriority === 'high',
        };

        const fname = messageToSend.fileName || '';
        const isUnitPdf = messageToSend.fileType === 'pdf' && fname.toUpperCase().includes('UNIT');

        // **If sender sends UNIT PDF, save to Notes**
        if (isUnitPdf) {
          await addDoc(collection(database, 'notes'), {
            owner: auth.currentUser.email,
            fileName: fname,
            fileType: 'pdf',
            fileUrl: messageToSend.fileUrl || '',
            createdAt: serverTimestamp(),
            originalChatId: route.params.id,
            priority: selectedPriority,
          });
          console.log('[onSend] UNIT PDF saved to sender notes:', fname);
        }

        // **Send message to chat normally** for both users
        await sendMessageToChat(messageToSend);

        setSelectedPriority('none');
        setCustomTime('');
      } catch (err) {
        console.log('onSend err', err);
      }
    },
    [route.params.id, selectedPriority, customTime]
  );

  /* ------------- File pickers: upload to Supabase then build message ------------- */

  const pickImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission required', 'Please allow access to your photo library.');
        return;
      }

      // ✅ old syntax that still works
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.7,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) return;

      setUploading(true);
      const asset = result.assets[0];
      const uri = asset.uri;
      const name = asset.fileName || `image_${Date.now()}.jpg`;
      const mime = asset.type ? `${asset.type}/jpeg` : 'image/jpeg';
      const bucketPath = makeSupabasePath(route.params.id, name);

      const { publicUrl, error } = await uploadFileRN(uri, bucketPath, name, mime);
      if (error || !publicUrl) {
        console.log('supabase image upload error', error);
        Alert.alert('Upload failed', 'Could not upload image.');
        setUploading(false);
        return;
      }

      const messageObj = {
        _id: uuid.v4(),
        text: '',
        createdAt: new Date(),
        user: {
          _id: auth?.currentUser?.email,
          name: auth?.currentUser?.displayName,
          avatar: 'https://i.pravatar.cc/300',
        },
        image: publicUrl,
        fileType: 'image',
        fileName: name,
        fileUrl: publicUrl,
        priority: selectedPriority,
        deleteAfter: selectedPriority === 'custom' ? parseInt(customTime) || null : null,
        pinned: selectedPriority === 'high',
      };

      await onSend([messageObj]);
    } catch (err) {
      console.log('pickImage err', err);
      Alert.alert('Error', 'Could not pick the image.');
    } finally {
      setUploading(false);
    }
  };

  const pickDocument = async () => {
    try {
      console.log('[pickDocument] Triggered PDF picker');

      const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf' });
      console.log('[pickDocument] Picker result:', result);

      if (result.canceled || !result.assets || result.assets.length === 0) {
        console.log('[pickDocument] Picker canceled or failed');
        return;
      }

      const file = result.assets[0];
      console.log('[pickDocument] Selected file:', file);

      setUploading(true);

      const bucketPath = makeSupabasePath(route.params.id, file.name);
      console.log('[pickDocument] Uploading PDF to path:', bucketPath);

      const { publicUrl, error } = await uploadFileRN(file.uri, bucketPath, 'application/pdf');

      if (error || !publicUrl) {
        console.log('[pickDocument] Upload failed:', error);
        Alert.alert('Upload failed', 'Could not upload PDF.');
        setUploading(false);
        return;
      }

      console.log('[pickDocument] PDF uploaded successfully:', publicUrl);

      // Build message object
      const messageObj = {
        _id: uuid.v4(),
        text: `[PDF] ${file.name}`,
        createdAt: new Date(),
        user: {
          _id: auth?.currentUser?.email,
          name: auth?.currentUser?.displayName,
          avatar: 'https://i.pravatar.cc/300',
        },
        fileType: 'pdf',
        fileName: file.name,
        fileUrl: publicUrl,
        priority: selectedPriority,
        deleteAfter: selectedPriority === 'custom' ? parseInt(customTime) || null : null,
        pinned: selectedPriority === 'high',
      };

      console.log('[pickDocument] Sending PDF message to chat:', messageObj);

      await onSend([messageObj]);
      console.log('[pickDocument] Message sent!');
    } catch (err) {
      console.log('[pickDocument] Catch error:', err);
      Alert.alert('Error', 'Could not pick the document.');
    } finally {
      setUploading(false);
    }
  };

  const handleAttachPress = () => {
    Alert.alert('Attach', 'Choose attachment type', [
      { text: 'Image', onPress: pickImage },
      { text: 'PDF', onPress: pickDocument },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleEmojiPanel = useCallback(() => {
    setModal((prev) => !prev);
    Keyboard.dismiss();
  }, []);

  const onLongPress = (context, message) => {
    Alert.alert('Delete Message', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const chatDocRef = doc(database, 'chats', route.params.id);
          const chatDocSnap = await getDoc(chatDocRef);
          const chatData = chatDocSnap.data();
          const updatedMessages = (chatData.messages || []).filter((m) => m._id !== message._id);
          await setDoc(chatDocRef, { messages: updatedMessages }, { merge: true });
        },
      },
    ]);
  };

  const unpinMessage = async (msgId) => {
    const chatDocRef = doc(database, 'chats', route.params.id);
    const chatDocSnap = await getDoc(chatDocRef);
    const chatData = chatDocSnap.data();

    const updatedMessages = (chatData.messages || []).map((m) =>
      m._id === msgId ? { ...m, pinned: false, priority: 'none' } : m
    );
    await updateDoc(chatDocRef, { messages: updatedMessages });
  };

  const renderPinnedBanner = () =>
    pinnedMessages.length > 0 && (
      <View style={styles.pinnedContainer}>
        <Text style={styles.pinnedTitle}>📌 Pinned Messages</Text>
        {pinnedMessages.map((m) => (
          <View key={m._id} style={styles.pinnedMessage}>
            <Text style={styles.pinnedText}>{m.text || m.fileName || '[Attachment]'}</Text>
            <TouchableOpacity onPress={() => unpinMessage(m._id)}>
              <Ionicons name="close-circle" size={18} color="#fff" />
            </TouchableOpacity>
          </View>
        ))}
      </View>
    );

  const renderPriorityButtons = () => (
    <View style={styles.priorityRow}>
      {['high', 'medium', 'low', 'custom'].map((p) => (
        <TouchableOpacity
          key={p}
          style={[styles.priorityBtn, selectedPriority === p && { backgroundColor: '#3B82F6' }]}
          onPress={() => {
            if (p === 'custom') {
              Alert.prompt(
                'Custom Priority',
                'Enter delete time in seconds:',
                [
                  {
                    text: 'Cancel',
                    style: 'cancel',
                    onPress: () => setSelectedPriority('none'),
                  },
                  {
                    text: 'OK',
                    onPress: (val) => {
                      setCustomTime(val);
                      setSelectedPriority('custom');
                    },
                  },
                ],
                'plain-text'
              );
            } else {
              setSelectedPriority(p);
            }
          }}
        >
          <Text style={styles.priorityText}>{p.toUpperCase()}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#191919' }}>
      <View style={styles.screenContainer}>
        {uploading && RenderLoadingUpload()}
        <View style={styles.chatBox}>
          {renderPinnedBanner()}

          <GiftedChat
            messages={messages}
            showAvatarForEveryMessage={false}
            onSend={(m) => onSend(m)}
            imageStyle={{ borderRadius: 14, margin: 4 }}
            textInputStyle={styles.textInput}
            user={{
              _id: auth?.currentUser?.email,
              name: auth?.currentUser?.displayName,
              avatar: 'https://i.pravatar.cc/300',
            }}
            renderBubble={(props) => <RenderBubble {...props} />}
            renderSend={(props) => RenderAttach({ ...props, onPress: handleAttachPress })}
            renderInputToolbar={(props) => (
              <View>
                {renderPriorityButtons()}
                {RenderInputToolbar(props, handleEmojiPanel)}
              </View>
            )}
            minInputToolbarHeight={100}
            scrollToBottom
            onPressActionButton={handleEmojiPanel}
            renderLoading={RenderLoading}
            onLongPress={onLongPress}
          />
        </View>
        {modal && (
          <EmojiModal
            onPressOutside={handleEmojiPanel}
            modalStyle={styles.emojiModal}
            containerStyle={styles.emojiContainerModal}
            backgroundStyle={styles.emojiBackgroundModal}
            columns={5}
            emojiSize={66}
            activeShortcutColor={colors.primary}
            onEmojiSelected={(emoji) => {
              onSend([
                {
                  _id: uuid.v4(),
                  createdAt: new Date(),
                  text: emoji,
                  user: {
                    _id: auth?.currentUser?.email,
                    name: auth?.currentUser?.displayName,
                    avatar: 'https://i.pravatar.cc/300',
                  },
                },
              ]);
            }}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

Chat.propTypes = {
  route: PropTypes.object.isRequired,
};

export default Chat;

const styles = StyleSheet.create({
  screenContainer: { flex: 1, backgroundColor: '#191919' },
  chatBox: {
    flex: 1,
    backgroundColor: '#191919',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 0,
  },
  messageRow: {
    flexShrink: 1,
    marginVertical: 3,
    paddingHorizontal: 8,
    maxWidth: '85%',
  },
  leftMessage: {
    alignSelf: 'flex-start',
  },
  rightMessage: {
    alignSelf: 'flex-end',
  },
  bubble: {
    borderRadius: 18,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#191919',
    maxWidth: '100%',
    elevation: 1,
  },
  userBubble: {
    backgroundColor: '#734F96',
    borderBottomRightRadius: 4,
  },
  otherBubble: {
    backgroundColor: '#2F2F2F',
    borderBottomLeftRadius: 4,
  },
  messageText: {
    fontSize: 15,
    color: '#F5F5F5',
    lineHeight: 18,
  },
  timestampText: {
    fontSize: 10,
    color: '#A0A0A0',
    marginTop: 2,
    alignSelf: 'flex-end',
    marginHorizontal: 12,
  },
  priorityText: {
    fontSize: 10,
    fontWeight: 'bold',
    marginTop: 4,
  },
  pinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  pinLabel: {
    fontSize: 10,
    fontWeight: 'bold',
    marginLeft: 4,
  },
  inlineTimeText: {
    fontSize: 10,
    color: '#a0a0a0',
    marginLeft: 6,
    alignSelf: 'flex-end',
    marginBottom: 2,
  },

  timeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 2,
  },
  timeText: {
    fontSize: 10,
    color: '#9A9A9A',
  },
  priorityLabel: {
    fontSize: 10,
    marginTop: 4,
    fontWeight: '600',
  },

  timeTickRow: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 2 },
  timeTickInner: { flexDirection: 'row', alignItems: 'center' },
  timeText: { fontSize: 10, color: '#9a9a9a' },
  inputWrapper: { flexDirection: 'row', alignItems: 'center' },
  inputToolbar: {
    backgroundColor: '#222831',
    borderRadius: 22,
    flex: 1,
    margin: 12,
    paddingBottom: 3,
  },
  textInput: { backgroundColor: '#222831', borderRadius: 20, paddingHorizontal: 12 },
  sendIconContainer: {
    backgroundColor: colors.teal,
    borderRadius: 22,
    height: 44,
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  emojiIcon: { height: 32, width: 32, marginLeft: 4 },
  addImageIcon: { height: 32, width: 32, marginRight: 4 },
  loadingContainer: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  loadingContainerUpload: {
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 999,
  },
  priorityOverlay: {
    position: 'absolute',
    bottom: 70,
    left: 0,
    right: 0,
    zIndex: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  priorityRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '85%',
    marginLeft: 12,
    backgroundColor: '#F3F4F6',
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  priorityBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#E5E7EB',
  },

  pinnedContainer: { backgroundColor: '#EF4444', paddingVertical: 6, paddingHorizontal: 10 },
  pinnedTitle: { color: '#fff', fontWeight: 'bold', marginBottom: 4 },
  pinnedMessage: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  pinnedText: { color: '#fff', flex: 1, marginRight: 8 },

  pdfAttachment: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  pdfText: {
    marginLeft: 6,
    fontSize: 12,
    maxWidth: 180,
  },
});
