import PropTypes from 'prop-types';
import uuid from 'react-native-uuid';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import EmojiModal from 'react-native-emoji-modal';
import React, { useState, useEffect, useCallback, useRef } from 'react';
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
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors } from '../config/constants';
import { auth, database } from '../config/firebase';
import { supabase } from '../config/supabase';
import { classifyMessage, getCategoryDisplayName } from '../utils/nlp';
import {
  cacheProcessedMessage,
  isMessageProcessed,
  cacheClassifiedItem,
  isItemClassified,
  queueOperation,
  getPendingOperations,
} from '../utils/storage';

/* ----------------------
  Check if notification was already shown
   ---------------------- */
const hasNotificationBeenShown = async (messageId, category, chatId) => {
  try {
    const key = `notification_shown_${chatId}_${messageId}_${category}`;
    const value = await AsyncStorage.getItem(key);
    return value === 'true';
  } catch (err) {
    console.log('[NotificationCheck] Error:', err);
    return false;
  }
};

const markNotificationAsShown = async (messageId, category, chatId) => {
  try {
    const key = `notification_shown_${chatId}_${messageId}_${category}`;
    await AsyncStorage.setItem(key, 'true');
  } catch (err) {
    console.log('[NotificationMark] Error:', err);
  }
};

/* ----------------------
  Helper utilities
   ---------------------- */
const makeSupabasePath = (chatId, fileName) => `${chatId}/${uuid.v4()}_${fileName}`;

const uploadFileRN = async (uri, bucketPath, contentType) => {
  try {
    console.log('[uploadFileRN] Starting upload for:', bucketPath);
    const fileName = bucketPath.split('/').pop();
    const type = contentType || 'application/pdf';
    const formData = new FormData();
    formData.append('file', { uri, name: fileName, type });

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
  Download file to AsyncStorage for offline access
   ---------------------- */
const downloadFileToStorage = async (fileUrl, fileName, category, owner) => {
  try {
    const storageKey = `offline_${category}_${owner}_${fileName}`;

    // Check if already downloaded
    const existing = await AsyncStorage.getItem(storageKey);
    if (existing) {
      console.log('[Download] File already exists in offline storage');
      return JSON.parse(existing);
    }

    // Download file
    const fileUri = `${FileSystem.documentDirectory}${fileName}`;
    const downloadResult = await FileSystem.downloadAsync(fileUrl, fileUri);

    if (downloadResult.status === 200) {
      const fileData = {
        uri: downloadResult.uri,
        fileName,
        category,
        downloadedAt: Date.now(),
        originalUrl: fileUrl,
      };

      await AsyncStorage.setItem(storageKey, JSON.stringify(fileData));
      console.log('[Download] File saved to offline storage:', fileName);
      return fileData;
    }

    return null;
  } catch (err) {
    console.log('[Download] Error downloading file:', err);
    return null;
  }
};

/* ----------------------
  Check if item already exists in Firestore (prevent duplicates)
   ---------------------- */
const checkIfItemExistsInFirestore = async (category, owner, identifier) => {
  try {
    const collectionMap = {
      notes: 'notes',
      assignments: 'notes',
      events: 'events',
      promotions: 'promotions',
      notices: 'notices',
    };

    const collectionName = collectionMap[category];
    if (!collectionName) return false;

    const collectionRef = collection(database, collectionName);
    const q = query(collectionRef, where('owner', '==', owner), where('title', '==', identifier));

    const snap = await getDocs(q);
    return !snap.empty;
  } catch (err) {
    console.log('[CheckDuplicate] Error:', err);
    return false;
  }
};

/* ----------------------
  Save to categorized collections with offline storage and duplicate prevention
   ---------------------- */
const saveToCollection = async (category, message, chatId, owner) => {
  try {
    const identifier = message.fileUrl || message.text || message._id;

    // Check cache first (fastest)
    const alreadyCached = await isItemClassified(category, owner, identifier);
    if (alreadyCached) {
      console.log(`[SaveCollection] ${category} already cached for ${owner}, skipping.`);
      return false;
    }

    // Map categories to collection names - assignments go to notes
    const collectionMap = {
      notes: 'notes',
      assignments: 'notes',
      events: 'events',
      promotions: 'promotions',
      notices: 'notices',
    };

    const collectionName = collectionMap[category];
    if (!collectionName) return false;

    // Prepare title for duplicate checking
    const title = message.fileName
      ? message.fileName.replace(/\.pdf$/i, '').trim()
      : message.text || 'Untitled';

    // Check if already exists in Firestore
    const existsInFirestore = await checkIfItemExistsInFirestore(category, owner, title);
    if (existsInFirestore) {
      console.log(`[SaveCollection] ${category} already in database for ${owner}, skipping.`);
      await cacheClassifiedItem(category, owner, identifier);
      return false;
    }

    // Download file for offline storage (notes and assignments only)
    let offlineData = null;
    if ((category === 'notes' || category === 'assignments') && message.fileUrl) {
      offlineData = await downloadFileToStorage(
        message.fileUrl,
        message.fileName || 'document.pdf',
        category,
        owner
      );
    }

    // Prepare data
    const dataToSave = {
      owner,
      title,
      fileName: message.fileName || '',
      fileType: message.fileType || 'text',
      fileUrl: message.fileUrl || '',
      text: message.text || '',
      createdAt: serverTimestamp(),
      originalChatId: chatId,
      priority: message.priority || 'none',
      category: category,
      offlineUri: offlineData?.uri || null,
    };

    await addDoc(collection(database, collectionName), dataToSave);
    await cacheClassifiedItem(category, owner, identifier);

    console.log(
      `[SaveCollection] ✅ Saved to ${collectionName} for ${owner} (category: ${category})`
    );
    return true;
  } catch (err) {
    console.log(`[SaveCollection] Error saving to ${category}:`, err);
    return false;
  }
};

/* ----------------------
  Auto-process and save classified messages (no user interaction)
   ---------------------- */
const autoProcessClassification = async (message, chatId, currentUserEmail) => {
  try {
    // Classify message first
    const category = classifyMessage(message);

    // If not classified, don't hide - it's a normal message
    if (!category) {
      console.log('[AutoProcess] Not classified, showing as normal message');
      return { shouldHide: false, category: null, saved: false };
    }

    // Check if already processed
    const processed = await isMessageProcessed(chatId, message._id);
    if (processed) {
      console.log('[AutoProcess] Already processed:', message._id);
      // Check if it was saved to verify it should stay hidden
      const identifier = message.fileUrl || message.text || message._id;
      const wasSaved = await isItemClassified(category, currentUserEmail, identifier);
      return { shouldHide: wasSaved, category, saved: wasSaved };
    }

    console.log(`[AutoProcess] Classified as ${category}:`, message.text || message.fileName);

    // Save to collection for current user
    const saved = await saveToCollection(category, message, chatId, currentUserEmail);

    // Mark as processed
    await cacheProcessedMessage(chatId, message._id);

    // Only hide if successfully saved
    return { shouldHide: saved, category, saved };
  } catch (err) {
    console.log('[AutoProcess] Error:', err);
    return { shouldHide: false, category: null, saved: false };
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
  Custom bubble with PDF open button
   ---------------------- */
const RenderBubble = (props) => {
  const { currentMessage, onOpenPdf } = props;
  const isUser = currentMessage.user._id === auth?.currentUser?.email;

  const priorityColors = {
    high: '#EF4444',
    medium: '#3B82F6',
    low: '#FBBF24',
    custom: '#8B5CF6',
    none: 'transparent',
  };

  const renderMessageText = (message) => (
    <View style={{ flexDirection: 'column' }}>
      {message.text ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <Text style={[styles.messageText, { flexShrink: 1 }]}>{message.text}</Text>
          <Text style={styles.inlineTimeText}>
            {new Date(message.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </Text>
        </View>
      ) : null}
      {message.caption && (
        <Text style={[styles.captionText, { marginTop: 4 }]}>{message.caption}</Text>
      )}
    </View>
  );

  const priority = currentMessage.priority || 'none';
  const borderColor = priorityColors[priority];
  const isPdf = currentMessage.fileType === 'pdf' && currentMessage.fileName;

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
          renderTicks={() => null}
          renderTime={() => null}
          textStyle={{
            left: styles.messageText,
            right: styles.messageText,
          }}
        />

        {isPdf && (
          <View style={styles.pdfAttachmentContainer}>
            <TouchableOpacity
              onPress={() => onOpenPdf(currentMessage)}
              style={styles.pdfAttachment}
            >
              <Ionicons name="document-text-outline" size={18} color={borderColor || '#fff'} />
              <Text style={[styles.pdfText, { color: borderColor || '#fff' }]} numberOfLines={1}>
                {currentMessage.fileName}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onOpenPdf(currentMessage)}
              style={styles.openPdfButton}
            >
              <Ionicons name="open-outline" size={16} color="#fff" />
            </TouchableOpacity>
          </View>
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
  Auto-classification notification banner (no actions needed)
   ---------------------- */
const AutoClassificationBanner = ({ category }) => {
  const displayName = getCategoryDisplayName(category);
  const targetScreen = category === 'assignments' ? 'Notes' : displayName;

  return (
    <View style={styles.autoClassificationBanner}>
      <Ionicons name="checkmark-circle" size={20} color="#10B981" />
      <Text style={styles.autoClassificationText}>
        {displayName} detected! Auto-moved to {targetScreen}
      </Text>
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
  Main Chat component
   ---------------------- */
function Chat({ route }) {
  const [messages, setMessages] = useState([]);
  const [pinnedMessages, setPinnedMessages] = useState([]);
  const [modal, setModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedPriority, setSelectedPriority] = useState('none');
  const [customTime, setCustomTime] = useState('');
  const [autoClassifiedMessages, setAutoClassifiedMessages] = useState({});
  const [pdfCaption, setPdfCaption] = useState('');
  const [showCaptionInput, setShowCaptionInput] = useState(false);
  const pendingPdfRef = useRef(null);
  const processedMessagesRef = useRef(new Set());
  const notificationShownRef = useRef(new Set());

  useEffect(() => {
    const unsubscribe = onSnapshot(doc(database, 'chats', route.params.id), async (document) => {
      if (document.exists()) {
        const raw = document.data().messages || [];
        const currentUserEmail = auth.currentUser.email;

        const processed = [];
        const newAutoClassified = {};

        for (const message of raw) {
          let createdAt = message.createdAt;
          if (createdAt && createdAt.toDate) createdAt = createdAt.toDate();

          const messageKey = `${message._id}_${currentUserEmail}`;

          // Check if this message was already hidden (processed and classified)
          let shouldHide = false;

          if (processedMessagesRef.current.has(messageKey)) {
            // Already processed - check if it should stay hidden
            const wasProcessed = await isMessageProcessed(route.params.id, message._id);
            if (wasProcessed) {
              const category = classifyMessage(message);
              if (category) {
                const identifier = message.fileUrl || message.text || message._id;
                const wasSaved = await isItemClassified(category, currentUserEmail, identifier);
                shouldHide = wasSaved;
              }
            }
          } else {
            // New message - process classification
            const result = await autoProcessClassification(
              message,
              route.params.id,
              currentUserEmail
            );

            if (result.shouldHide && result.category) {
              // Mark as processed in this session ONLY if classified
              processedMessagesRef.current.add(messageKey);
              shouldHide = true;

              // Show brief notification if saved AND not shown before
              const notificationKey = `${message._id}_${result.category}`;
              const alreadyShown = await hasNotificationBeenShown(
                message._id,
                result.category,
                route.params.id
              );

              if (
                result.saved &&
                !notificationShownRef.current.has(notificationKey) &&
                !alreadyShown
              ) {
                notificationShownRef.current.add(notificationKey);
                await markNotificationAsShown(message._id, result.category, route.params.id);
                newAutoClassified[message._id] = result.category;

                // Remove notification after 3 seconds
                setTimeout(() => {
                  setAutoClassifiedMessages((prev) => {
                    const updated = { ...prev };
                    delete updated[message._id];
                    return updated;
                  });
                }, 3000);
              }

              console.log('[Chat] Hiding auto-classified message:', result.category);
            }
          }

          // Skip only if classified and saved
          if (shouldHide) {
            continue;
          }

          // Add to displayed messages
          processed.push({
            ...message,
            createdAt,
            image: message.image ?? '',
            priority: message.priority || 'none',
            caption: message.caption || '',
          });
        }

        setAutoClassifiedMessages((prev) => ({ ...prev, ...newAutoClassified }));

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

  /* Auto-delete with proper custom priority handling */
  const autoDeleteMessages = async () => {
    try {
      const chatDocRef = doc(database, 'chats', route.params.id);
      const chatDocSnap = await getDoc(chatDocRef);
      if (!chatDocSnap.exists()) return;
      const chatData = chatDocSnap.data();

      const now = Date.now();
      const filtered = (chatData.messages || []).filter((msg) => {
        if (!msg.createdAt) return true;

        const created = msg.createdAt.toDate
          ? msg.createdAt.toDate().getTime()
          : msg.createdAt.getTime();
        const elapsed = (now - created) / 1000;

        if (msg.priority === 'low' && elapsed >= 10) {
          console.log(`[AutoDelete] Deleting low priority message after ${elapsed}s`);
          return false;
        }

        if (msg.priority === 'medium' && elapsed >= 86400) {
          console.log(`[AutoDelete] Deleting medium priority message after ${elapsed}s`);
          return false;
        }

        if (msg.priority === 'custom' && msg.deleteAfter) {
          const customSeconds = parseInt(msg.deleteAfter);
          if (!isNaN(customSeconds) && elapsed >= customSeconds) {
            console.log(
              `[AutoDelete] Deleting custom priority message after ${elapsed}s (threshold: ${customSeconds}s)`
            );
            return false;
          }
        }

        return true;
      });

      if (filtered.length !== (chatData.messages || []).length) {
        console.log(
          `[AutoDelete] Deleting ${(chatData.messages || []).length - filtered.length} messages`
        );
        await updateDoc(chatDocRef, { messages: filtered });
      }
    } catch (err) {
      console.log('[AutoDelete] Error:', err);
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
          caption: base.caption || '',
        };

        console.log('[onSend] Sending message with priority:', selectedPriority);
        if (selectedPriority === 'custom') {
          console.log('[onSend] Custom delete time:', customTime, 'seconds');
        }

        // Send message to chat
        await sendMessageToChat(messageToSend);

        setSelectedPriority('none');
        setCustomTime('');
      } catch (err) {
        console.log('[onSend] Error:', err);
      }
    },
    [route.params.id, selectedPriority, customTime]
  );

  /* File pickers */
  const pickImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission required', 'Please allow access to your photo library.');
        return;
      }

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

      const { publicUrl, error } = await uploadFileRN(uri, bucketPath, mime);
      if (error || !publicUrl) {
        console.log('Image upload error:', error);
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
      };

      await onSend([messageObj]);
    } catch (err) {
      console.log('pickImage error:', err);
      Alert.alert('Error', 'Could not pick the image.');
    } finally {
      setUploading(false);
    }
  };

  const pickDocument = async () => {
    try {
      console.log('[pickDocument] Starting PDF picker');

      const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf' });
      console.log('[pickDocument] Result:', result);

      if (result.canceled || !result.assets || result.assets.length === 0) {
        console.log('[pickDocument] Canceled');
        return;
      }

      const file = result.assets[0];
      pendingPdfRef.current = file;

      setShowCaptionInput(true);
    } catch (err) {
      console.log('[pickDocument] Error:', err);
      Alert.alert('Error', 'Could not pick the document.');
    }
  };

  const handleSendPdf = async () => {
    try {
      if (!pendingPdfRef.current) return;

      const file = pendingPdfRef.current;
      setUploading(true);
      setShowCaptionInput(false);

      const bucketPath = makeSupabasePath(route.params.id, file.name);
      console.log('[handleSendPdf] Uploading:', bucketPath);

      const { publicUrl, error } = await uploadFileRN(file.uri, bucketPath, 'application/pdf');

      if (error || !publicUrl) {
        console.log('[handleSendPdf] Upload failed:', error);
        Alert.alert('Upload failed', 'Could not upload PDF.');
        setUploading(false);
        return;
      }

      const messageObj = {
        _id: uuid.v4(),
        text: pdfCaption || `[PDF] ${file.name}`,
        caption: pdfCaption,
        createdAt: new Date(),
        user: {
          _id: auth?.currentUser?.email,
          name: auth?.currentUser?.displayName,
          avatar: 'https://i.pravatar.cc/300',
        },
        fileType: 'pdf',
        fileName: file.name,
        fileUrl: publicUrl,
      };

      await onSend([messageObj]);
      setPdfCaption('');
      pendingPdfRef.current = null;
    } catch (err) {
      console.log('[handleSendPdf] Error:', err);
      Alert.alert('Error', 'Could not send PDF.');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenPdf = async (message) => {
    try {
      if (!message.fileUrl) {
        Alert.alert('No file available');
        return;
      }

      if (Platform.OS === 'web') {
        window.open(message.fileUrl, '_blank');
        return;
      }

      const ext = message.fileName?.split('.').pop() || 'pdf';
      const path = `${FileSystem.cacheDirectory}${message._id || uuid.v4()}.${ext}`;

      try {
        const info = await FileSystem.getInfoAsync(path);
        if (!info.exists) {
          await FileSystem.downloadAsync(message.fileUrl, path);
        }
      } catch (e) {
        await FileSystem.downloadAsync(message.fileUrl, path);
      }

      const can = await Sharing.isAvailableAsync();
      if (can) {
        await Sharing.shareAsync(path);
      } else {
        await Linking.openURL(message.fileUrl);
      }
    } catch (err) {
      console.log('Open PDF error:', err);
      Alert.alert('Error opening file');
    }
  };

  const handleAttachPress = () => {
    Alert.alert(
      '📎 Add Attachment',
      'Choose the type of file you want to attach',
      [
        {
          text: '🖼️ Image',
          onPress: pickImage,
        },
        {
          text: '📄 PDF Document',
          onPress: pickDocument,
        },
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => console.log('Attachment cancelled'),
        },
      ],
      { cancelable: true }
    );
  };

  const handleEmojiPanel = useCallback(() => {
    setModal((prev) => !prev);
    Keyboard.dismiss();
  }, []);

  const onLongPress = (context, message) => {
    Alert.alert(
      '🗑️ Delete Message',
      'Are you sure you want to delete this message? This action cannot be undone.',
      [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => console.log('Delete cancelled'),
        },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const chatDocRef = doc(database, 'chats', route.params.id);
              const chatDocSnap = await getDoc(chatDocRef);
              const chatData = chatDocSnap.data();
              const updatedMessages = (chatData.messages || []).filter(
                (m) => m._id !== message._id
              );
              await setDoc(chatDocRef, { messages: updatedMessages }, { merge: true });
              console.log('Message deleted successfully');
            } catch (err) {
              console.log('Error deleting message:', err);
              Alert.alert('Error', 'Could not delete message. Please try again.');
            }
          },
        },
      ],
      { cancelable: true }
    );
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
              if (Platform.OS === 'ios') {
                Alert.prompt(
                  '⏱️ Custom Priority',
                  'Set a custom auto-delete timer for this message',
                  [
                    {
                      text: 'Cancel',
                      style: 'cancel',
                      onPress: () => {
                        setSelectedPriority('none');
                        console.log('Custom priority cancelled');
                      },
                    },
                    {
                      text: 'Set Timer',
                      onPress: (val) => {
                        const seconds = parseInt(val);
                        if (isNaN(seconds) || seconds <= 0) {
                          Alert.alert(
                            '⚠️ Invalid Input',
                            'Please enter a valid number of seconds (e.g., 30, 60, 300)',
                            [{ text: 'OK' }]
                          );
                          setSelectedPriority('none');
                          return;
                        }
                        setCustomTime(val);
                        setSelectedPriority('custom');
                        console.log('[Priority] Custom time set:', val, 'seconds');
                      },
                    },
                  ],
                  'plain-text',
                  '',
                  'number-pad'
                );
              } else {
                Alert.alert(
                  '⏱️ Custom Priority Timer',
                  'Choose how long before this message auto-deletes',
                  [
                    {
                      text: 'Cancel',
                      style: 'cancel',
                      onPress: () => {
                        setSelectedPriority('none');
                        console.log('Custom priority cancelled');
                      },
                    },
                    {
                      text: '⚡ 30 seconds',
                      onPress: () => {
                        setCustomTime('30');
                        setSelectedPriority('custom');
                        console.log('[Priority] Custom: 30s');
                      },
                    },
                    {
                      text: '⏰ 1 minute',
                      onPress: () => {
                        setCustomTime('60');
                        setSelectedPriority('custom');
                        console.log('[Priority] Custom: 60s');
                      },
                    },
                    {
                      text: '🕐 5 minutes',
                      onPress: () => {
                        setCustomTime('300');
                        setSelectedPriority('custom');
                        console.log('[Priority] Custom: 300s');
                      },
                    },
                    {
                      text: '🕒 10 minutes',
                      onPress: () => {
                        setCustomTime('600');
                        setSelectedPriority('custom');
                        console.log('[Priority] Custom: 600s');
                      },
                    },
                  ],
                  { cancelable: true }
                );
              }
            } else {
              setSelectedPriority(p);
              console.log('[Priority] Selected:', p);
            }
          }}
        >
          <Text style={styles.priorityBtnText}>
            {p.toUpperCase()}
            {p === 'custom' && customTime ? ` (${customTime}s)` : ''}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#191919' }}>
      <View style={styles.screenContainer}>
        {uploading && RenderLoadingUpload()}

        {showCaptionInput && (
          <View style={styles.captionModal}>
            <View style={styles.captionModalContent}>
              <Text style={styles.captionModalTitle}>Add Caption (Optional)</Text>
              <TextInput
                style={styles.captionInput}
                placeholder="Enter caption for PDF..."
                placeholderTextColor="#999"
                value={pdfCaption}
                onChangeText={setPdfCaption}
                multiline
              />
              <View style={styles.captionModalButtons}>
                <TouchableOpacity
                  style={styles.captionCancelBtn}
                  onPress={() => {
                    setShowCaptionInput(false);
                    setPdfCaption('');
                    pendingPdfRef.current = null;
                  }}
                >
                  <Text style={styles.captionCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.captionSendBtn} onPress={handleSendPdf}>
                  <Text style={styles.captionSendText}>Send</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        <View style={styles.chatBox}>
          {renderPinnedBanner()}

          {/* Auto-classification notifications */}
          {Object.entries(autoClassifiedMessages).map(([messageId, category]) => (
            <AutoClassificationBanner key={messageId} category={category} />
          ))}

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
            renderBubble={(props) => <RenderBubble {...props} onOpenPdf={handleOpenPdf} />}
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
  leftMessage: { alignSelf: 'flex-start' },
  rightMessage: { alignSelf: 'flex-end' },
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
  captionText: {
    fontSize: 13,
    color: '#D0D0D0',
    fontStyle: 'italic',
    lineHeight: 16,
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
  priorityBtnText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#111',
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
  pdfAttachmentContainer: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pdfAttachment: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  pdfText: {
    marginLeft: 6,
    fontSize: 12,
    maxWidth: 150,
  },
  openPdfButton: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 12,
    padding: 6,
    marginLeft: 8,
  },
  autoClassificationBanner: {
    backgroundColor: '#D1FAE5',
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginHorizontal: 12,
    marginVertical: 4,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderLeftWidth: 4,
    borderLeftColor: '#10B981',
  },
  autoClassificationText: {
    marginLeft: 8,
    fontSize: 13,
    color: '#065F46',
    fontWeight: '600',
    flex: 1,
  },
  captionModal: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  captionModalContent: {
    backgroundColor: '#2F2F2F',
    borderRadius: 16,
    padding: 20,
    width: '85%',
    maxWidth: 400,
  },
  captionModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 12,
  },
  captionInput: {
    backgroundColor: '#191919',
    borderRadius: 12,
    padding: 12,
    color: '#fff',
    fontSize: 15,
    minHeight: 80,
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  captionModalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  captionCancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    marginRight: 12,
  },
  captionCancelText: {
    color: '#999',
    fontSize: 15,
    fontWeight: '600',
  },
  captionSendBtn: {
    backgroundColor: colors.teal,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  captionSendText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  emojiModal: {},
  emojiContainerModal: {},
  emojiBackgroundModal: {},
});
