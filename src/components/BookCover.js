import React, { useState } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { formatLabel } from '../parsers';

// Приглушённые цвета для «самодельных» обложек — выбираются по названию книги
const TINTS = ['#8C4B3A', '#3E6259', '#4B5A86', '#7A5C2E', '#6B4A7A', '#2F5E7A', '#7A3E52', '#4F6B3A'];

function tintFor(title) {
  let h = 0;
  for (let i = 0; i < (title || '').length; i++) h = (h * 31 + title.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

function initials(title) {
  const words = (title || '?').replace(/[«»"'“”(),.!?:;—–-]/g, ' ').trim().split(/\s+/);
  return (words[0]?.[0] || '?').toUpperCase() + (words[1]?.[0] || '').toUpperCase();
}

/** Обложка книги: картинка из EPUB/FB2 или цветная плашка с инициалами. */
export default function BookCover({ book, width = 46 }) {
  const [failed, setFailed] = useState(false);
  const height = Math.round(width * 1.45);
  const style = { width, height, borderRadius: 6 };

  if (book.cover && !failed) {
    return (
      <Image
        source={{ uri: book.cover }}
        style={[style, styles.image]}
        resizeMode="cover"
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <View style={[style, styles.tile, { backgroundColor: tintFor(book.title) }]}>
      <Text style={[styles.initials, { fontSize: width * 0.38 }]} numberOfLines={1}>
        {initials(book.title)}
      </Text>
      <Text style={styles.format}>{formatLabel(book.format)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  image: { backgroundColor: '#00000022' },
  tile: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initials: { color: '#FFFFFFE6', fontWeight: '700' },
  format: { position: 'absolute', bottom: 4, fontSize: 8, fontWeight: '700', color: '#FFFFFFB3', letterSpacing: 0.5 },
});
