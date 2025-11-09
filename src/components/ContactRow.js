import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import { Ionicons } from '@expo/vector-icons';
import { Text, View, StyleSheet, TouchableOpacity } from 'react-native';
import { colors } from '../config/constants';

// Generate a soft pastel color based on the name (so same name = same color)
const pastelColors = [
  'rgba(186, 230, 253, 0.8)', // light blue
  'rgba(209, 213, 255, 0.8)', // lavender
  'rgba(167, 243, 208, 0.8)', // mint/teal
  'rgba(254, 215, 170, 0.8)', // peach
  'rgba(252, 231, 243, 0.8)', // pink
  'rgba(221, 214, 254, 0.8)', // light purple
];

const getPastelColor = (str) => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % pastelColors.length;
  return pastelColors[index];
};

const ContactRow = ({
  name,
  subtitle,
  onPress,
  style,
  onLongPress,
  selected,
  showForwardIcon = true,
  subtitle2,
  newMessageCount,
}) => {
  const avatarColor = useMemo(() => getPastelColor(name), [name]);

  return (
    <TouchableOpacity style={[styles.row, style]} onPress={onPress} onLongPress={onLongPress}>
      <View style={[styles.avatar, { backgroundColor: avatarColor }]}>
        <Text style={styles.avatarLabel}>
          {name
            .trim()
            .split(' ')
            .reduce((prev, current) => `${prev}${current[0]}`, '')}
        </Text>
      </View>

      <View style={styles.textsContainer}>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>

      <View style={styles.rightContainer}>
        <Text style={styles.subtitle2}>{subtitle2}</Text>

        {newMessageCount > 0 && (
          <View style={styles.newMessageBadge}>
            <Text style={styles.newMessageText}>{newMessageCount}</Text>
          </View>
        )}

        {selected && (
          <View style={styles.overlay}>
            <Ionicons name="checkmark-outline" size={16} color="white" />
          </View>
        )}

        {showForwardIcon && <Ionicons name="chevron-forward-outline" size={20} />}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  avatar: {
    alignItems: 'center',
    borderRadius: 28,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  avatarLabel: {
    color: '#333',
    fontSize: 20,
    fontWeight: '600',
  },
  name: {
    fontSize: 16,
    fontWeight: '600',
  },
  newMessageBadge: {
    alignItems: 'center',
    backgroundColor: colors.teal,
    borderRadius: 12,
    justifyContent: 'center',
    marginBottom: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  newMessageText: {
    color: '#D9D9D9',
    fontSize: 12,
    fontWeight: 'bold',
  },
  overlay: {
    alignItems: 'center',
    backgroundColor: colors.teal,
    borderColor: 'black',
    borderRadius: 11,
    borderWidth: 1.5,
    height: 22,
    justifyContent: 'center',
    position: 'absolute',
    right: 0,
    top: 0,
    width: 22,
  },
  rightContainer: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  row: {
    alignItems: 'center',
    borderBottomWidth: 0.5,
    borderColor: '#e0e0e0',
    flexDirection: 'row',
    paddingVertical: 12,
  },
  subtitle: {
    color: '#8e8e8e',
    fontSize: 14,
    marginTop: 4,
    maxWidth: 200,
  },
  subtitle2: {
    color: '#8e8e8e',
    fontSize: 12,
    marginBottom: 4,
  },
  textsContainer: {
    flex: 1,
    marginStart: 16,
  },
});

ContactRow.propTypes = {
  name: PropTypes.string.isRequired,
  subtitle: PropTypes.string.isRequired,
  onPress: PropTypes.func.isRequired,
  style: PropTypes.object,
  onLongPress: PropTypes.func,
  selected: PropTypes.bool,
  showForwardIcon: PropTypes.bool,
  subtitle2: PropTypes.string,
  newMessageCount: PropTypes.number,
};

export default ContactRow;
