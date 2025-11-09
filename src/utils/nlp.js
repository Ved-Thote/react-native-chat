// utils/nlp.js
// Message classification for automatic categorization

const CLASSIFICATION_PATTERNS = {
  notes: {
    keywords: ['unit', 'chapter', 'lecture', 'study', 'syllabus', 'curriculum'],
    filePatterns: /unit|chapter|lecture|syllabus/i,
    priority: 1,
  },
  assignments: {
    keywords: ['assignment', 'homework', 'task', 'submit', 'deadline', 'due'],
    filePatterns: /assignment|homework|task|submit/i,
    priority: 2,
  },
  events: {
    keywords: [
      'event',
      'seminar',
      'workshop',
      'conference',
      'meeting',
      'webinar',
      'session',
      'fest',
      'competition',
    ],
    filePatterns: /event|seminar|workshop|conference|meeting|fest/i,
    priority: 3,
  },
  promotions: {
    keywords: [
      'offer',
      'discount',
      'sale',
      'promo',
      'deal',
      'coupon',
      'limited',
      'special',
      'announcement',
    ],
    filePatterns: /offer|discount|sale|promo|deal/i,
    priority: 4,
  },
  notices: {
    keywords: [
      'notice',
      'announcement',
      'alert',
      'important',
      'urgent',
      'attention',
      'circular',
      'notification',
    ],
    filePatterns: /notice|announcement|alert|circular|notification/i,
    priority: 5,
  },
};

/**
 * Normalize text for classification
 */
const normalizeText = (text = '') => {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ');
};

/**
 * Calculate classification score based on keywords
 */
const calculateScore = (text, keywords) => {
  const normalized = normalizeText(text);
  let score = 0;

  keywords.forEach((keyword) => {
    const regex = new RegExp(`\\b${keyword}\\b`, 'gi');
    const matches = normalized.match(regex);
    if (matches) {
      score += matches.length;
    }
  });

  return score;
};

/**
 * Classify message based on text content
 */
const classifyByText = (text) => {
  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    return null;
  }

  const scores = {};
  let maxScore = 0;
  let classification = null;

  Object.entries(CLASSIFICATION_PATTERNS).forEach(([category, pattern]) => {
    const score = calculateScore(text, pattern.keywords);
    scores[category] = score;

    if (score > maxScore) {
      maxScore = score;
      classification = category;
    }
  });

  // Require at least one keyword match
  return maxScore > 0 ? classification : null;
};

/**
 * Classify based on filename (for PDFs and attachments)
 */
const classifyByFilename = (fileName) => {
  if (!fileName || typeof fileName !== 'string') {
    return null;
  }

  const normalized = normalizeText(fileName);

  // Check file patterns with priority
  const matches = [];

  Object.entries(CLASSIFICATION_PATTERNS).forEach(([category, pattern]) => {
    if (pattern.filePatterns.test(normalized)) {
      matches.push({
        category,
        priority: pattern.priority,
      });
    }
  });

  // Return highest priority match
  if (matches.length > 0) {
    matches.sort((a, b) => a.priority - b.priority);
    return matches[0].category;
  }

  return null;
};

/**
 * Main classification function
 * @param {Object} message - Message object
 * @param {string} message.text - Message text content
 * @param {string} message.fileName - Attachment filename
 * @param {string} message.fileType - Type of file (pdf, image, etc)
 * @returns {string|null} - Classification category or null
 */
export const classifyMessage = (message) => {
  if (!message) return null;

  let classification = null;

  // First, try to classify by filename (higher confidence for files)
  if (message.fileName) {
    classification = classifyByFilename(message.fileName);
    if (classification) {
      console.log(`[NLP] Classified by filename: ${message.fileName} -> ${classification}`);
      return classification;
    }
  }

  // Then try by text content
  if (message.text) {
    classification = classifyByText(message.text);
    if (classification) {
      console.log(`[NLP] Classified by text: ${message.text} -> ${classification}`);
      return classification;
    }
  }

  console.log('[NLP] No classification found');
  return null;
};

/**
 * Check if message matches specific category
 */
export const isCategory = (message, category) => {
  const classification = classifyMessage(message);
  return classification === category;
};

/**
 * Get all available categories
 */
export const getCategories = () => {
  return Object.keys(CLASSIFICATION_PATTERNS);
};

/**
 * Get category display name
 */
export const getCategoryDisplayName = (category) => {
  const displayNames = {
    notes: 'Notes',
    assignments: 'Assignments',
    events: 'Events',
    promotions: 'Promotions',
    notices: 'Notices',
  };
  return displayNames[category] || category;
};

export default {
  classifyMessage,
  isCategory,
  getCategories,
  getCategoryDisplayName,
};
