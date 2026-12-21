import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { SymbolView, type SFSymbol } from "expo-symbols";
import { Text, View } from "react-native";

import { WalletToday } from "@/components/itinerary/WalletToday";
import { PressableScale } from "@/components/motion";

import { ChoicePicker } from "@/components/Pickers";
import { Sheet } from "@/components/Sheet";
import { DateField, isoDate } from "@/components/DateField";
import {
  Button,
  ErrorNote,
  Field,
  Muted,
  Screen,
  theme,
} from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { loadCached } from "@/lib/cache";
import { unlockDocuments } from "@/lib/documentLock";
import { success } from "@/lib/haptics";
import { useSession } from "@/lib/session";
import {
  documentKinds,
  uploadWalletFile,
  type WalletDocument,
} from "@/lib/walletFiles";
import { createStyles, useScheme } from "@/components/theme";

type Document = WalletDocument;
type Contact = {
  id: string;
  name: string;
  phone: string;
  relationship: string | null;
};
type VisaLog = {
  id: string;
  label: string;
  count: { used_days: number; remaining_days: number; disclaimer: string };
};

const kinds = documentKinds;

const labels = Object.fromEntries(kinds);
const featured = [
  "passport",
  "visa",
  "insurance",
  "international_driving_permit",
  "driving_licence",
  "boarding_pass",
];

const kindIcon: Record<string, SFSymbol> = {
  passport: "person.text.rectangle",
  visa: "doc.text",
  insurance: "shield",
  boarding_pass: "airplane",
  driving_licence: "car",
  international_driving_permit: "car",
};

function daysUntil(value: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round(
    (new Date(`${value}T00:00:00`).getTime() - today.getTime()) / 86400000,
  );
}

export default function WalletScreen() {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  // Opened from a trip: today's tickets come first.
  const { space } = useLocalSearchParams<{ space?: string }>();
  const [documents, setDocuments] = useState<Document[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [visas, setVisas] = useState<VisaLog[]>([]);
  const [kind, setKind] = useState<(typeof kinds)[number][0]>("passport");
  const [title, setTitle] = useState("");
  const [reference, setReference] = useState("");
  const [expires, setExpires] = useState<Date | null>(null);
  const [addingContact, setAddingContact] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retention, setRetention] = useState<number | null>(null);
  const [left, setLeft] = useState(0); // seconds until the wallet locks again; 0 = locked

  const unlocked = left > 0;
  useEffect(() => {
    if (!unlocked) return;
    const timer = setInterval(
      () => setLeft((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => clearInterval(timer);
  }, [unlocked]);

  async function unlock() {
    if (await unlockDocuments("Unlock your Travel Wallet")) setLeft(60);
  }

  const load = useCallback(async () => {
    if (!token) return;
    const [docs, people, logs] = await loadCached(`wallet:${token}`, () =>
      Promise.all([
        api<Document[]>("/wallet/documents", { token }),
        api<Contact[]>("/wallet/contacts", { token }),
        api<VisaLog[]>("/living/visa-logs", { token }),
      ]),
    );
    setDocuments(docs);
    setContacts(people);
    setVisas(logs);
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      api<{ days: number | null }>("/wallet/retention", { token })
        .then((r) => setRetention(r.days))
        .catch(() => undefined);
    }, [token]),
  );

  useFocusEffect(
    useCallback(() => {
      load().catch((err) =>
        setError(
          err instanceof ApiError ? err.message : "Could not load your wallet.",
        ),
      );
    }, [load]),
  );

  /** Pick a file from the camera, photos or Files, then upload it with the chosen type. */
  async function upload(source: "camera" | "photos" | "files") {
    if (!token) return;
    setError(null);
    let file: { uri: string; name: string; type: string } | null = null;
    try {
      if (source === "files") {
        const picked = await DocumentPicker.getDocumentAsync({
          type: ["application/pdf", "image/*"],
          copyToCacheDirectory: true,
        });
        if (picked.canceled || !picked.assets[0]) return;
        const asset = picked.assets[0];
        file = {
          uri: asset.uri,
          name: asset.name,
          type: asset.mimeType ?? "application/pdf",
        };
      } else {
        if (source === "camera") {
          const permission = await ImagePicker.requestCameraPermissionsAsync();
          if (!permission.granted) {
            setError("Allow camera access in Settings to scan a document.");
            return;
          }
        }
        const options: ImagePicker.ImagePickerOptions = {
          mediaTypes: ["images"],
          quality: 0.85,
        };
        const picked =
          source === "camera"
            ? await ImagePicker.launchCameraAsync(options)
            : await ImagePicker.launchImageLibraryAsync(options);
        if (picked.canceled || !picked.assets[0]) return;
        const asset = picked.assets[0];
        file = {
          uri: asset.uri,
          name: asset.fileName ?? `${kind}.jpg`,
          type: asset.mimeType ?? "image/jpeg",
        };
      }
    } catch {
      setError("Could not open that file. Try again or pick a different one.");
      return;
    }
    setBusy(true);
    try {
      const saved = await uploadWalletFile(token, file, {
        kind,
        title: title || undefined,
        expires_on: expires ? isoDate(expires) : null,
      });
      success();
      setTitle("");
      setReference("");
      setExpires(null);
      setAdding(false);
      await load();
      router.push({ pathname: "/document/[id]", params: { id: saved.id } });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not upload that file.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function addDocument() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await api("/wallet/documents", {
        token,
        body: {
          kind,
          title,
          reference: reference || null,
          expires_on: expires ? isoDate(expires) : null,
        },
      });
      setTitle("");
      setReference("");
      setExpires(null);
      setAdding(false);
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not save that document.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function addContact() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await api("/wallet/contacts", { token, body: { name, phone } });
      setName("");
      setPhone("");
      setAddingContact(false);
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not save that contact.",
      );
    } finally {
      setBusy(false);
    }
  }

  const cards = featured
    .map((value) => documents.find((document) => document.kind === value))
    .filter((document): document is Document => Boolean(document));
  const soon = documents.filter(
    (document) => document.expires_on && daysUntil(document.expires_on) <= 30,
  );
  const stay = visas[0];

  return (
    <Screen onRefresh={load} refreshing={busy}>
      <View style={styles.row}>
        <View>
          <Text style={styles.heading}>Travel Wallet</Text>
          <Text style={styles.meta}>Offline ready</Text>
        </View>
        <View style={styles.badge}>
          <SymbolView name="checkmark" tintColor={theme.moss} size={12} />
          <Text style={styles.badgeText}>{documents.length} saved</Text>
        </View>
      </View>
      <ErrorNote message={error} />
      {space ? (
        <WalletToday
          spaceId={space}
          token={token}
          documents={documents}
          unlocked={unlocked}
          onUnlock={() => void unlock()}
        />
      ) : null}
      {!unlocked ? (
        <View style={styles.locked}>
          <SymbolView name="lock.fill" tintColor={theme.moss} size={34} />
          <Text style={styles.title}>Locked</Text>
          <Muted>
            Your {documents.length} saved documents stay hidden until you
            confirm it is you.
          </Muted>
          <Button label="Unlock with Face ID" onPress={() => void unlock()} />
          <Button
            label="Use passcode"
            tone="quiet"
            onPress={() => void unlock()}
          />
        </View>
      ) : (
        <>
          <View style={styles.unlockedPill}>
            <SymbolView name="lock.open" tintColor={theme.moss} size={12} />
            <Text style={styles.badgeText}>
              Unlocked · locks again in {left} s
            </Text>
          </View>
          <View style={styles.grid}>
            {(cards.length ? cards : documents.slice(0, 4)).map((document) => {
              const left = document.expires_on
                ? daysUntil(document.expires_on)
                : null;
              const warn = left !== null && left <= 30;
              return (
                <PressableScale
                  key={document.id}
                  onPress={() =>
                    router.push({
                      pathname: "/document/[id]",
                      params: { id: document.id },
                    })
                  }
                  style={[
                    styles.tile,
                    document.kind === "passport" && styles.tileOn,
                  ]}
                >
                  <SymbolView
                    name={kindIcon[document.kind] ?? "doc"}
                    tintColor={
                      document.kind === "passport" ? theme.onAccent : theme.moss
                    }
                    size={26}
                  />
                  <Text
                    style={[
                      styles.tileTitle,
                      document.kind === "passport" && styles.onDark,
                    ]}
                  >
                    {document.title}
                  </Text>
                  <Text
                    style={[
                      styles.meta,
                      warn && styles.warn,
                      document.kind === "passport" && styles.onDark,
                    ]}
                  >
                    {document.expires_on
                      ? left !== null && left >= 0
                        ? `Dated ${document.expires_on} · ${left} days`
                        : `Dated ${document.expires_on}`
                      : document.has_file
                        ? "Tap to show"
                        : (document.reference_masked ?? "Saved by you")}
                  </Text>
                </PressableScale>
              );
            })}
          </View>
          {documents.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.title}>Keep your documents with you</Text>
              <Muted>
                Scan or upload your passport, visas, insurance and driving
                permits. They open here, even offline, when you need to show
                them.
              </Muted>
            </View>
          ) : null}
          {stay ? (
            <View style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.title}>{stay.label}</Text>
                <Text style={styles.moss}>
                  {stay.count.remaining_days} days left in the log
                </Text>
              </View>
              <View style={styles.track}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${Math.min(100, (stay.count.used_days / Math.max(stay.count.used_days + stay.count.remaining_days, 1)) * 100)}%`,
                    },
                  ]}
                />
              </View>
              <Muted>
                {stay.count.used_days} days counted. {stay.count.disclaimer}
              </Muted>
            </View>
          ) : null}
          {soon.map((document) => (
            <View key={`soon-${document.id}`} style={styles.alert}>
              <Text style={styles.title}>
                {document.title} is dated {document.expires_on} in the record
                you saved.
              </Text>
            </View>
          ))}
          <Text style={styles.section}>All documents</Text>
          {documents.map((document) => (
            <PressableScale
              key={`list-${document.id}`}
              onPress={() =>
                router.push({
                  pathname: "/document/[id]",
                  params: { id: document.id },
                })
              }
              style={styles.line}
            >
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{document.title}</Text>
                  <Text style={styles.meta}>
                    {[
                      labels[document.kind] ?? document.kind,
                      document.has_file
                        ? document.content_type === "application/pdf"
                          ? "PDF"
                          : "Photo"
                        : "Details only",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                <Text style={styles.moss}>Show ›</Text>
              </View>
            </PressableScale>
          ))}
          <Button label="Add a document" onPress={() => setAdding(true)} />
          <Sheet
            visible={adding}
            title="Add a document"
            onClose={() => setAdding(false)}
          >
            <ChoicePicker
              label="Type"
              value={kind}
              options={kinds.map(([value, label]) => ({ value, label }))}
              onChange={(value) => setKind(value as (typeof kinds)[number][0])}
            />
            <View style={styles.sources}>
              {(
                [
                  ["camera", "Scan with camera"],
                  ["photos", "Choose a photo"],
                  ["files", "Choose a PDF or file"],
                ] as const
              ).map(([source, label]) => (
                <PressableScale
                  key={source}
                  onPress={() => void upload(source)}
                  disabled={busy}
                  style={styles.source}
                >
                  <Text style={styles.sourceText}>{label}</Text>
                </PressableScale>
              ))}
            </View>
            <Muted>
              Optional details, used for reminders before it expires:
            </Muted>
            <Field
              label="Name"
              value={title}
              onChangeText={setTitle}
              placeholder={labels[kind] ?? "Document"}
            />
            <DateField
              label="Valid until"
              value={expires}
              onChange={setExpires}
              placeholder="Choose a date"
            />
            <Field
              label="Number"
              value={reference}
              onChangeText={setReference}
              placeholder="Only if you want it searchable"
            />
            <Button
              label="Save details without a file"
              tone="quiet"
              onPress={addDocument}
              busy={busy}
            />
          </Sheet>
          <PressableScale
            onPress={() => router.push("/privacy/retention" as never)}
            style={styles.line}
          >
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>Delete documents after</Text>
                <Text style={styles.meta}>
                  {retention ? `${retention} days` : "Keep until I delete them"}
                </Text>
              </View>
              <Text style={styles.moss}>Change ›</Text>
            </View>
          </PressableScale>
          <Text style={styles.section}>Emergency contacts</Text>
          {contacts.map((contact) => (
            <View key={contact.id} style={styles.line}>
              <Text style={styles.title}>{contact.name}</Text>
              <Muted>{contact.phone}</Muted>
            </View>
          ))}
          <Button
            label="Add contact"
            tone="quiet"
            onPress={() => setAddingContact(true)}
          />
        </>
      )}
      <Sheet
        visible={addingContact}
        title="Emergency contact"
        onClose={() => setAddingContact(false)}
      >
        <Field label="Name" value={name} onChangeText={setName} />
        <Field
          label="Phone"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
        />
        <Button label="Save contact" onPress={addContact} busy={busy} />
      </Sheet>
    </Screen>
  );
}

const styles = createStyles(() => ({
  locked: {
    backgroundColor: theme.card,
    borderRadius: 24,
    padding: 22,
    gap: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.line,
  },
  unlockedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: theme.mossSoft,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignSelf: "flex-start",
  },
  empty: {
    backgroundColor: theme.mossSoft,
    borderRadius: 18,
    padding: 16,
    gap: 6,
  },
  sources: { gap: 8 },
  source: {
    backgroundColor: theme.moss,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  sourceText: { color: theme.onAccent, fontWeight: "700", fontSize: 16 },
  heading: { fontSize: 30, fontWeight: "800", color: theme.ink },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: theme.card,
    borderRadius: 24,
    padding: 16,
    gap: 8,
    minHeight: 124,
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: theme.line,
  },
  tileOn: { backgroundColor: theme.mossDeep, borderColor: theme.mossDeep },
  tileTitle: { color: theme.ink, fontSize: 17, fontWeight: "800" },
  kicker: { color: theme.moss, fontWeight: "700", fontSize: 12 },
  meta: { color: theme.muted, fontSize: 13 },
  warn: { color: theme.clayDeep, fontWeight: "700" },
  onDark: { color: theme.mossSoft },
  card: {
    backgroundColor: theme.card,
    borderRadius: 24,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: theme.line,
  },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  title: { color: theme.ink, fontSize: 16, fontWeight: "700" },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: theme.mossSoft,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignSelf: "flex-start",
  },
  badgeText: { color: theme.moss, fontWeight: "700", fontSize: 13 },
  moss: { color: theme.moss, fontWeight: "700" },
  track: {
    height: 8,
    borderRadius: 99,
    backgroundColor: theme.line,
    overflow: "hidden",
  },
  fill: { height: 8, backgroundColor: theme.moss },
  alert: { backgroundColor: theme.coralSoft, borderRadius: 16, padding: 14 },
  section: { fontSize: 18, fontWeight: "800", color: theme.ink, marginTop: 8 },
  line: {
    backgroundColor: theme.card,
    borderRadius: 18,
    padding: 14,
    gap: 2,
    borderWidth: 1,
    borderColor: theme.line,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    backgroundColor: theme.card,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: theme.line,
  },
  chipOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  off: { color: theme.ink, fontWeight: "600" },
  on: { color: theme.onAccent, fontWeight: "600" },
}));
