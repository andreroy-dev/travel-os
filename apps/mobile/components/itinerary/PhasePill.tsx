/**
 * The trip phase pill and its menu (board 12.9). The phase comes from the trip dates; the menu only peeks
 * at another view. A peek is never saved: the next visit opens in the phase the dates give.
 */
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { createStyles, useScheme } from '@/components/theme';
import { radius, text } from '@/components/tokens';
import { theme } from '@/components/ui';
import { prettyDay } from '@/lib/dates';
import { select, tap } from '@/lib/haptics';
import type { PhaseName, PhaseState } from '@/lib/tripPhase';

export const PHASE_LABEL: Record<PhaseName, string> = { before: 'Planning', during: 'On the trip', after: 'Trip complete' };
export const PHASE_ICON: Record<PhaseName, SFSymbol> = { before: 'clock', during: 'mappin.and.ellipse', after: 'checkmark' };

const VIEW: Record<PhaseName, { label: string; icon: SFSymbol }> = {
  before: { label: 'Planning', icon: 'clock' },
  during: { label: 'On the trip', icon: 'mappin.and.ellipse' },
  after: { label: 'Memories', icon: 'camera' },
};

/** What each view is for, next to when it is live. */
function hintFor(name: PhaseName, state: PhaseState) {
  if (name === 'before') return 'Bookings, money, packing';
  if (name === 'during') {
    if (state.name === 'during') return state.days ? `Now · Day ${state.day} of ${state.days}` : `Now · Day ${state.day}`;
    return state.startsOn ? `${state.name === 'before' ? 'From' : 'Started'} ${prettyDay(state.startsOn)}` : 'Starts once the trip has dates';
  }
  return state.name === 'after' ? 'Now · photos and diary' : state.endsOn ? `After ${prettyDay(state.endsOn)}` : 'Once the trip has an end date';
}

export function PhasePill({
  state,
  view,
  onView,
  onPhoto,
  archived,
}: {
  state: PhaseState;
  /** The view on screen, which may be a peek at another phase. */
  view: PhaseName;
  onView: (view: PhaseName) => void;
  /** Dark pill over the recap's cover photo. */
  onPhoto?: boolean;
  archived?: boolean;
}) {
  useScheme();
  const [open, setOpen] = useState(false);
  const solid = view === 'during' && !onPhoto;
  const ink = onPhoto ? theme.viewerText : solid ? theme.mintInk : theme.mint;
  const label = archived ? 'Archived' : view === 'after' && state.name !== 'after' ? 'Memories' : PHASE_LABEL[view];
  return (
    <>
      <PressableScale
        onPress={() => {
          tap();
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Trip view: ${label}. Change view`}
        hitSlop={10}
        style={[styles.pill, solid && { backgroundColor: theme.mint }, onPhoto && styles.onPhoto]}>
        <SymbolView name={archived ? 'archivebox' : PHASE_ICON[view]} size={13} tintColor={ink} fallback={<View />} />
        <Text style={[styles.label, { color: ink }]}>{label}</Text>
        <SymbolView name="chevron.down" size={10} tintColor={ink} fallback={<Text style={[styles.label, { color: ink }]}>⌄</Text>} />
      </PressableScale>

      <Sheet visible={open} title="Trip view" size="medium" onClose={() => setOpen(false)}>
        <View style={{ gap: 4 }} accessibilityRole="radiogroup">
          {(['before', 'during', 'after'] as const).map((name) => (
            <PressableScale
              key={name}
              onPress={() => {
                select();
                setOpen(false);
                onView(name);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: view === name }}
              accessibilityLabel={`${VIEW[name].label}. ${hintFor(name, state)}`}
              style={[styles.row, view === name && { backgroundColor: theme.mossFill }]}>
              <SymbolView name={VIEW[name].icon} size={20} tintColor={view === name ? theme.mint : theme.ink} fallback={<View style={{ width: 20 }} />} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.rowTitle}>{VIEW[name].label}</Text>
                <Text style={styles.rowHint}>{hintFor(name, state)}</Text>
              </View>
              {view === name ? <SymbolView name="checkmark" size={16} tintColor={theme.mint} fallback={<Text style={{ color: theme.mint }}>✓</Text>} /> : null}
            </PressableScale>
          ))}
          <Text style={styles.foot}>Peeking only. The view returns to {VIEW[state.name].label} next time.</Text>
        </View>
      </Sheet>
    </>
  );
}

/** Five shortcuts under the header. Which five depends on the phase. */
export type Shortcut = { label: string; icon: SFSymbol; onPress: () => void; accent?: 'mint' | 'coral' };

export function Shortcuts({ items }: { items: Shortcut[] }) {
  useScheme();
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {items.map((item) => (
        <PressableScale key={item.label} onPress={item.onPress} accessibilityRole="button" accessibilityLabel={item.label} style={styles.shortcut}>
          <SymbolView name={item.icon} size={22} tintColor={item.accent === 'coral' ? theme.clay : theme.mint} fallback={<View style={{ height: 22 }} />} />
          <Text style={styles.shortcutText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {item.label}
          </Text>
        </PressableScale>
      ))}
    </View>
  );
}

const styles = createStyles(() => ({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: theme.mossFill, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  onPhoto: { alignSelf: 'flex-start', backgroundColor: 'rgba(17,23,22,0.72)' },
  label: { ...text.label },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: radius.row, paddingHorizontal: 12, paddingVertical: 12 },
  rowTitle: { ...text.row, color: theme.ink },
  rowHint: { ...text.detail, color: theme.muted },
  foot: { ...text.detail, color: theme.muted, paddingHorizontal: 12, paddingTop: 10 },
  shortcut: { flex: 1, backgroundColor: theme.card, borderRadius: radius.row, paddingVertical: 14, paddingHorizontal: 2, alignItems: 'center', gap: 8 },
  shortcutText: { ...text.label, color: theme.ink },
}));
