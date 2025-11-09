import React from 'react';
import PropTypes from 'prop-types';
import { useNavigation } from '@react-navigation/native';
import { Text, View, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons'; // you forgot this import
import { colors } from '../config/constants';

const ChatHeader = ({ chatName, chatId }) => {
  const navigation = useNavigation();

  return (
    <View style={styles.headerContainer}>
      {/* Back button */}
      <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginRight: 10 }}>
        <Ionicons name="arrow-back" size={24} color="#fff" />
      </TouchableOpacity>

      {/* Avatar + Chat name (navigates to ChatInfo) */}
      <TouchableOpacity
        style={styles.container}
        onPress={() => navigation.navigate('ChatInfo', { chatId, chatName })}
      >
        <View style={styles.avatar}>
          <Text style={styles.avatarLabel}>
            {chatName
              .split(' ')
              .map((word) => word[0])
              .join('')
              .toUpperCase()}
          </Text>
        </View>

        <Text style={styles.chatName}>{chatName}</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  headerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 28,
    paddingLeft: 20,
    gap: 12,
  },
  container: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    marginRight: 10,
    width: 40,
  },
  avatarLabel: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
  },
  chatName: {
    color: 'white',
    fontSize: 18,
    fontWeight: '500',
  },
});

ChatHeader.propTypes = {
  chatName: PropTypes.string.isRequired,
  chatId: PropTypes.string.isRequired,
};

export default ChatHeader;
