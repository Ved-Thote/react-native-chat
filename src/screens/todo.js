import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { collection, query, where, onSnapshot, updateDoc, doc } from 'firebase/firestore';
import { auth, database } from '../config/firebase';

export default function Todo() {
  const [todos, setTodos] = useState([]);

  useEffect(() => {
    const q = query(collection(database, 'todos'), where('owner', '==', auth.currentUser.email));
    const unsub = onSnapshot(q, (snapshot) => {
      setTodos(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, []);

  const toggleTodo = async (todo) => {
    await updateDoc(doc(database, 'todos', todo.id), {
      completed: !todo.completed,
    });
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>📋 Assignment To-Dos</Text>
      <FlatList
        data={todos}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[styles.todoItem, item.completed && styles.completed]}
            onPress={() => toggleTodo(item)}
          >
            <Text style={styles.todoText}>{item.title}</Text>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: '#000' },
  title: { fontSize: 22, fontWeight: 'bold', color: '#fff', marginBottom: 12 },
  todoItem: {
    padding: 12,
    backgroundColor: '#1f2937',
    borderRadius: 10,
    marginBottom: 8,
  },
  completed: {
    backgroundColor: '#065f46',
  },
  todoText: { color: '#fff', fontSize: 16 },
});
