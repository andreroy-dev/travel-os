import { Image } from 'expo-image';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';

import { Button, Card, Chip, ChipRow, ErrorNote, Field, ListRow, Muted, RowGroup, Screen, Title, theme } from '@/components/ui';
import { createStyles, useScheme } from '@/components/theme';
import { type FreePhoto, websitePreviewImage, wikimediaPhotosNear } from '@/lib/free-place-photos';
import {
  type ApplePlace,
  applePlaceCardAvailable,
  presentApplePlaceCard,
  presentLookAround,
  searchApplePlaces,
} from '@/modules/apple-place-card';

const SAMPLES = ['Restaurants in Ubud', 'Gyms in Canggu', 'Coworking in Lisbon', 'Cafes in Shibuya', 'Temples in Ubud'];

type PhotoState = { loading: boolean; photos: FreePhoto[]; notes: string[] };

/** The route exists in every build, so a store build sends anyone who reaches it home. */
export default function PlaceCardLab() {
  if (!__DEV__) return <Redirect href="/(tabs)" />;
  return <Lab />;
}

/**
 * Prototype: Apple Maps search plus free place imagery (Apple Look Around, Wikimedia Commons,
 * the business's own website image) and Apple's place card. No key, no billing.
 */
function Lab() {
  useScheme();
  const available = applePlaceCardAvailable();
  const [query, setQuery] = useState(SAMPLES[0]);
  const [results, setResults] = useState<ApplePlace[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ApplePlace | null>(null);
  const [photos, setPhotos] = useState<PhotoState>({ loading: false, photos: [], notes: [] });

  async function run(text: string) {
    setQuery(text);
    setBusy(true);
    setError(null);
    setSelected(null);
    try {
      setResults(await searchApplePlaces(text));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Search failed.');
    } finally {
      setBusy(false);
    }
  }

  async function select(place: ApplePlace) {
    setSelected(place);
    setError(null);
    setPhotos({ loading: true, photos: [], notes: [] });
    const [commons, website] = await Promise.all([
      wikimediaPhotosNear(place.latitude, place.longitude).catch(() => null),
      place.website ? websitePreviewImage(place.website) : Promise.resolve(null),
    ]);
    const notes = [
      commons === null ? 'Wikimedia: request failed' : `Wikimedia: ${commons.length} within 150 m`,
      place.website ? `Website image: ${website ? 'found' : 'none'}` : 'Website image: no website listed',
    ];
    setPhotos({ loading: false, photos: [...(website ? [website] : []), ...(commons ?? [])], notes });
  }

  async function lookAround(place: ApplePlace) {
    setError(null);
    try {
      if (!(await presentLookAround(place.id))) setError('Apple has no Look Around imagery here.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not open Look Around.');
    }
  }

  async function card(place: ApplePlace) {
    setError(null);
    try {
      await presentApplePlaceCard(place.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not open the place card.');
    }
  }

  return (
    <Screen safeTop>
      <Title>Free place photos</Title>
      {available ? (
        <Muted>Search Apple Maps, then pick a place to see the free imagery for it. No key, no billing.</Muted>
      ) : (
        <Muted>Needs a development or store build on iOS 18 or later. Expo Go and Android don&apos;t include it.</Muted>
      )}
      <Field label="Search" value={query} onChangeText={setQuery} placeholder="Restaurants in Ubud" />
      <ChipRow>
        {SAMPLES.map((sample) => (
          <Chip key={sample} label={sample} selected={sample === query} onPress={() => void run(sample)} />
        ))}
      </ChipRow>
      <Button label="Search" busy={busy} busyLabel="Searching…" disabled={!available || !query.trim()} onPress={() => void run(query.trim())} />
      <ErrorNote message={error} />
      {selected ? (
        <Card>
          <Text style={styles.name}>{selected.name}</Text>
          <Muted>{photos.loading ? 'Looking for photos…' : photos.notes.join(' · ')}</Muted>
          {photos.photos.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
              {photos.photos.map((photo) => (
                <Pressable key={photo.url} onPress={() => void Linking.openURL(photo.link)} style={styles.tile}>
                  <Image source={{ uri: photo.url }} style={styles.photo} contentFit="cover" transition={150} />
                  <Text style={styles.credit} numberOfLines={2}>
                    {photo.credit}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <View />
          )}
          <View style={styles.actions}>
            <View style={styles.action}>
              <Button label="Look Around" size="sm" width="full" onPress={() => void lookAround(selected)} />
            </View>
            <View style={styles.action}>
              <Button label="Apple card" size="sm" width="full" tone="quiet" onPress={() => void card(selected)} />
            </View>
          </View>
        </Card>
      ) : (
        <View />
      )}
      {results.length > 0 ? (
        <RowGroup title={`${results.length} places`}>
          {results.map((place) => (
            <ListRow
              key={place.id}
              title={place.name}
              subtitle={[place.category?.replace('MKPOICategory', ''), place.address].filter(Boolean).join(' · ')}
              icon="mappin.and.ellipse"
              onPress={() => void select(place)}
            />
          ))}
        </RowGroup>
      ) : (
        <View />
      )}
    </Screen>
  );
}

const styles = createStyles(() => ({
  name: { color: theme.ink, fontSize: 19, fontWeight: '700' },
  strip: { gap: 10, paddingVertical: 6 },
  tile: { width: 220, gap: 4 },
  photo: { width: 220, height: 150, borderRadius: 14, backgroundColor: theme.surfaceMuted },
  credit: { color: theme.faint, fontSize: 11, lineHeight: 14 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  action: { flex: 1 },
}));
