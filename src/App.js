import { registerRootComponent } from 'expo';
import React, { useState, useEffect, useContext } from 'react';
import { View, ActivityIndicator, TouchableOpacity, Text, StatusBar } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { onAuthStateChanged } from 'firebase/auth';
import { MenuProvider } from 'react-native-popup-menu';
import { NavigationContainer, useNavigation, DefaultTheme } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

import Chat from './screens/Chat';
import Help from './screens/Help';
import Todo from './screens/todo'; // make sure the path is correct

import Chats from './screens/Chats';
import Login from './screens/Login';
import Users from './screens/Users';
import About from './screens/About';
import Group from './screens/Group';
import SignUp from './screens/SignUp';
import Profile from './screens/Profile';
import Account from './screens/Account';
import Settings from './screens/Settings';
import ChatInfo from './screens/ChatInfo';
import Notices from './screens/Notices';
import event from './screens/event';
import Notes from './screens/Notes';
import { auth } from './config/firebase';
import { colors } from './config/constants';
import ChatMenu from './components/ChatMenu';
import ChatHeader from './components/ChatHeader';
import { UnreadMessagesContext, UnreadMessagesProvider } from './contexts/UnreadMessagesContext';
import {
  AuthenticatedUserContext,
  AuthenticatedUserProvider,
} from './contexts/AuthenticatedUserContext';

const Stack = createStackNavigator();
const Tab = createBottomTabNavigator();

const CustomHeader = ({ username }) => {
  const navigation = useNavigation(); // ✅ Add this line
  return (
    <View
      style={{
        backgroundColor: '#0F0F0F',
        paddingTop: 60, // extra spacing for camera notch
        paddingHorizontal: 20,
        paddingBottom: 25,
        borderBottomLeftRadius: 30,
        borderBottomRightRadius: 30,
      }}
    >
      <Text style={{ color: '#D9D9D9', fontSize: 14, fontWeight: '300' }}>
        Welcome {username ? username : 'User'} 👋
      </Text>
      <Text style={{ color: '#fff', fontSize: 28, marginTop: 4, fontWeight: '600' }}>
        Clariflow
      </Text>
      <TouchableOpacity
        onPress={() => navigation.navigate('Todo')} // 👈 'Todo' must match your route name
        style={{
          position: 'absolute',
          right: 20,
          top: 70,
          backgroundColor: '#1c1c1e',
          borderRadius: 20,
          padding: 8,
        }}
      >
        <Ionicons name="notifications-outline" size={22} color="#fff" />
      </TouchableOpacity>
    </View>
  );
};

const FloatingAddButton = () => {
  const navigation = useNavigation();

  return (
    <TouchableOpacity
      onPress={() => navigation.navigate('Users')}
      style={{
        position: 'absolute',
        bottom: 105,
        right: 20,
        backgroundColor: '#CDB4DB',
        width: 50,
        height: 50,
        borderRadius: 50,
        justifyContent: 'center',
        alignItems: 'center',
        shadowColor: '#E6E6FA',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.4,
        shadowRadius: 4,
        elevation: 4,
        zIndex: 11,
      }}
    >
      <MaterialCommunityIcons name="plus" color="#fff" size={34} />
    </TouchableOpacity>
  );
};

const TabNavigator = ({ username }) => {
  const { unreadCount, setUnreadCount } = useContext(UnreadMessagesContext);

  return (
    <View style={{ flex: 1, backgroundColor: '#0F0F0F' }}>
      <StatusBar translucent backgroundColor="transparent" barStyle="light-content" />
      <CustomHeader username={username} />

      <Tab.Navigator
        screenOptions={({ route }) => ({
          tabBarStyle: {
            position: 'absolute',
            bottom: 20, // moves the bar up → makes it float
            left: 20,
            right: 20,
            backgroundColor: '#0f0f0f',
            borderTopLeftRadius: 35,
            borderTopRightRadius: 35,
            borderRadius: 35, // ensures corners are rounded even if floated
            height: 57,
            elevation: 8, // adds shadow on Android
            shadowColor: '#000',
            shadowOpacity: 0.25,
            shadowOffset: { width: 0, height: 5 },
            shadowRadius: 10,
            paddingBottom: 10,
            paddingTop: 10,
          },

          tabBarIcon: ({ focused }) => {
            let iconName;
            let iconColor = focused ? '#CDB4DB' : '#999';

            if (route.name === 'Chats') {
              iconName = focused ? 'chatbubbles' : 'chatbubbles-outline';
            } else if (route.name === 'Settings') {
              iconName = focused ? 'settings' : 'settings-outline';
            } else if (route.name === 'Notices') {
              iconName = focused ? 'notifications' : 'notifications-outline';
            } else if (route.name === 'Notes') {
              iconName = focused ? 'book' : 'book-outline';
            }

            return <Ionicons name={iconName} size={24} color={iconColor} />;
          },
          tabBarActiveTintColor: '#fff',
          tabBarInactiveTintColor: '#aaa',
          headerShown: false,
        })}
      >
        <Tab.Screen name="Chats" options={{ tabBarBadge: unreadCount > 0 ? unreadCount : null }}>
          {() => <Chats setUnreadCount={setUnreadCount} />}
        </Tab.Screen>

        <Tab.Screen name="Notices" component={Notices} options={{ title: 'Notices' }} />
        <Tab.Screen name="Notes" component={Notes} options={{ title: 'Notes' }} />
        <Tab.Screen name="Settings" component={Settings} options={{ title: 'Settings' }} />
      </Tab.Navigator>

      <FloatingAddButton />
    </View>
  );
};

const MainStack = ({ username }) => (
  <Stack.Navigator
    screenOptions={{
      headerTintColor: '#fff', // White text/icons globally
      contentStyle: { backgroundColor: '#191919' }, // Default black screen background
    }}
  >
    {/* 🏠 Home Screen with TabNavigator */}
    <Stack.Screen name="Home" options={{ headerShown: false }}>
      {() => <TabNavigator username={username} />}
    </Stack.Screen>

    {/* 💬 Chat Screen */}
    <Stack.Screen
      name="Chat"
      component={Chat}
      options={({ navigation, route }) => ({
        headerStyle: {
          backgroundColor: '#191919',
          height: 80,
          shadowColor: 'transparent',
          elevation: 0,
          borderBottomWidth: 0,
        },
        headerTintColor: '#fff',
        contentStyle: { backgroundColor: '#191919' },

        headerBackVisible: false,
        headerLeft: () => null,

        headerTitle: () => <ChatHeader chatName={route.params.chatName} chatId={route.params.id} />,

        headerRight: () => (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              marginRight: 10,
              paddingTop: 10,
              paddingLeft: 20,
            }}
          >
            <ChatMenu chatName={route.params.chatName} chatId={route.params.id} />
          </View>
        ),
      })}
    />
    <Stack.Screen name="Todo" component={Todo} options={{ title: 'To-Do' }} />

    <Stack.Screen name="Users" component={Users} options={{ title: 'Select User' }} />
    <Stack.Screen name="Profile" component={Profile} />
    <Stack.Screen name="About" component={About} />
    <Stack.Screen name="Help" component={Help} />
    <Stack.Screen name="Account" component={Account} />
    <Stack.Screen name="Group" component={Group} options={{ title: 'New Group' }} />
    <Stack.Screen name="ChatInfo" component={ChatInfo} options={{ title: 'Chat Information' }} />
  </Stack.Navigator>
);

const AuthStack = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="Login" component={Login} />
    <Stack.Screen name="SignUp" component={SignUp} />
  </Stack.Navigator>
);

const RootNavigator = () => {
  const { user, setUser } = useContext(AuthenticatedUserContext);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (authenticatedUser) => {
      setUser(authenticatedUser || null);
      setIsLoading(false);
    });

    return unsubscribeAuth;
  }, [setUser]);

  if (isLoading) {
    return (
      <View
        style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#000' }}
      >
        <ActivityIndicator size="large" color="#ff9f1c" />
      </View>
    );
  }

  return (
    <NavigationContainer
      theme={{
        ...DefaultTheme,
        colors: {
          ...DefaultTheme.colors,
          background: '#191919',
          card: '#191919',
          text: '#fff',
          border: '#111',
        },
      }}
    >
      {user ? <MainStack username={user.displayName || user.email} /> : <AuthStack />}
    </NavigationContainer>
  );
};

const App = () => (
  <MenuProvider>
    <AuthenticatedUserProvider>
      <UnreadMessagesProvider>
        <RootNavigator />
      </UnreadMessagesProvider>
    </AuthenticatedUserProvider>
  </MenuProvider>
);

export default registerRootComponent(App);
