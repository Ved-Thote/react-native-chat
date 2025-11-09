// utils/storage.js
// Background processing and caching for chat operations

import AsyncStorage from '@react-native-async-storage/async-storage';

const CACHE_KEYS = {
  PROCESSED_MESSAGES: 'processed_messages_',
  CLASSIFIED_ITEMS: 'classified_items_',
  PENDING_OPERATIONS: 'pending_operations_',
};

/**
 * Cache processed message IDs to avoid re-processing
 */
export const cacheProcessedMessage = async (chatId, messageId) => {
  try {
    const key = `${CACHE_KEYS.PROCESSED_MESSAGES}${chatId}`;
    const existing = await AsyncStorage.getItem(key);
    const processed = existing ? JSON.parse(existing) : [];

    if (!processed.includes(messageId)) {
      processed.push(messageId);
      await AsyncStorage.setItem(key, JSON.stringify(processed));
    }
  } catch (error) {
    console.log('[Storage] Cache processed message error:', error);
  }
};

/**
 * Check if message has been processed
 */
export const isMessageProcessed = async (chatId, messageId) => {
  try {
    const key = `${CACHE_KEYS.PROCESSED_MESSAGES}${chatId}`;
    const existing = await AsyncStorage.getItem(key);
    const processed = existing ? JSON.parse(existing) : [];
    return processed.includes(messageId);
  } catch (error) {
    console.log('[Storage] Check processed message error:', error);
    return false;
  }
};

/**
 * Cache classified item to avoid duplicates
 */
export const cacheClassifiedItem = async (category, owner, identifier) => {
  try {
    const key = `${CACHE_KEYS.CLASSIFIED_ITEMS}${category}_${owner}`;
    const existing = await AsyncStorage.getItem(key);
    const items = existing ? JSON.parse(existing) : [];

    if (!items.includes(identifier)) {
      items.push(identifier);
      await AsyncStorage.setItem(key, JSON.stringify(items));
    }
  } catch (error) {
    console.log('[Storage] Cache classified item error:', error);
  }
};

/**
 * Check if item has been classified and saved
 */
export const isItemClassified = async (category, owner, identifier) => {
  try {
    const key = `${CACHE_KEYS.CLASSIFIED_ITEMS}${category}_${owner}`;
    const existing = await AsyncStorage.getItem(key);
    const items = existing ? JSON.parse(existing) : [];
    return items.includes(identifier);
  } catch (error) {
    console.log('[Storage] Check classified item error:', error);
    return false;
  }
};

/**
 * Queue operation for background processing
 */
export const queueOperation = async (operation) => {
  try {
    const key = CACHE_KEYS.PENDING_OPERATIONS;
    const existing = await AsyncStorage.getItem(key);
    const operations = existing ? JSON.parse(existing) : [];

    operations.push({
      ...operation,
      timestamp: Date.now(),
    });

    await AsyncStorage.setItem(key, JSON.stringify(operations));
  } catch (error) {
    console.log('[Storage] Queue operation error:', error);
  }
};

/**
 * Get and clear pending operations
 */
export const getPendingOperations = async () => {
  try {
    const key = CACHE_KEYS.PENDING_OPERATIONS;
    const existing = await AsyncStorage.getItem(key);
    const operations = existing ? JSON.parse(existing) : [];

    if (operations.length > 0) {
      await AsyncStorage.removeItem(key);
    }

    return operations;
  } catch (error) {
    console.log('[Storage] Get pending operations error:', error);
    return [];
  }
};

/**
 * Clear all cache for a specific chat
 */
export const clearChatCache = async (chatId) => {
  try {
    const key = `${CACHE_KEYS.PROCESSED_MESSAGES}${chatId}`;
    await AsyncStorage.removeItem(key);
  } catch (error) {
    console.log('[Storage] Clear cache error:', error);
  }
};

/**
 * Clear all storage (for debugging)
 */
export const clearAllStorage = async () => {
  try {
    await AsyncStorage.clear();
    console.log('[Storage] All storage cleared');
  } catch (error) {
    console.log('[Storage] Clear all storage error:', error);
  }
};

export default {
  cacheProcessedMessage,
  isMessageProcessed,
  cacheClassifiedItem,
  isItemClassified,
  queueOperation,
  getPendingOperations,
  clearChatCache,
  clearAllStorage,
};
